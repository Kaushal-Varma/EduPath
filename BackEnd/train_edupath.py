"""Edupath After-Semester-1 Early-Warning ML Training Pipeline (Random Forest)."""

from __future__ import annotations

import importlib
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

REQUIRED_PACKAGES = [
    ("pandas", "pandas"),
    ("numpy", "numpy"),
    ("joblib", "joblib"),
    ("sklearn", "scikit-learn"),
    ("shap", "shap"),
]


def ensure_dependencies() -> None:
    """Install any missing ML packages before training."""
    missing = []
    for import_name, pip_name in REQUIRED_PACKAGES:
        try:
            importlib.import_module(import_name)
        except ImportError:
            missing.append(pip_name)
    if missing:
        print(f"Installing missing packages: {', '.join(missing)}")
        subprocess.check_call([sys.executable, "-m", "pip", "install", *missing])


ensure_dependencies()

import joblib
import numpy as np
import pandas as pd
import shap
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    fbeta_score,
    make_scorer,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import RandomizedSearchCV, StratifiedKFold, train_test_split

from features import (
    COURSE_NAMES,
    ENGINEERED_FEATURES,
    FEATURE_LABELS,
    REMOVED_COLUMNS,
    compute_engineered_features,
    format_driver_summary,
)

BACKEND_DIR = Path(__file__).resolve().parent


def compute_shap_matrix(model: RandomForestClassifier, X_data: pd.DataFrame) -> np.ndarray:
    """Compute SHAP matrix for binary Random Forest classifier."""
    explainer = shap.TreeExplainer(model)
    sv = explainer.shap_values(X_data)
    if isinstance(sv, list):
        return np.asarray(sv[1])
    arr = np.asarray(sv)
    if arr.ndim == 3:
        return arr[:, :, 1]
    return arr


def train_pipeline() -> dict:
    """Run F2-optimized Random Forest tuning on Graduate/Dropout and score Enrolled learners."""
    # 1. Load dataset and define target
    dataset_path = BACKEND_DIR / "Dataset.csv"
    df = pd.read_csv(dataset_path)
    df["AtRisk"] = (df["target"] == "Dropout").astype(int)

    # 2. Remove unnecessary and second-semester features
    df_clean = df.drop(columns=[c for c in REMOVED_COLUMNS if c in df.columns]).copy()

    # 3. Perform Semester-1 feature engineering
    df_clean = compute_engineered_features(df_clean)

    # 4. Separate known-outcome and currently enrolled students
    train_df = df_clean[df_clean["target"].isin(["Graduate", "Dropout"])].copy()
    enrolled_df = df_clean[df_clean["target"] == "Enrolled"].copy()

    X = train_df.drop(columns=["target", "AtRisk"])
    y = train_df["AtRisk"]

    # 5. Split data into training and testing sets
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=42,
        stratify=y,
    )

    # 6. Define Random Forest hyperparameter search space
    rf_params = {
        "n_estimators": [100, 200, 300, 500],
        "max_depth": [5, 10, 15, 20],
        "min_samples_split": [2, 5, 10],
        "min_samples_leaf": [1, 2, 4],
        "max_features": ["sqrt", "log2"],
        "class_weight": ["balanced", None],
    }

    # 7. Define cross-validation and evaluation metrics
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    scoring = {
        "F2": make_scorer(fbeta_score, beta=2, zero_division=0),
        "F1": "f1",
        "Recall": "recall",
        "Precision": "precision",
        "ROC-AUC": "roc_auc",
        "Accuracy": "accuracy",
    }

    # 8. Tune Random Forest optimizing F2-score
    rf_search = RandomizedSearchCV(
        estimator=RandomForestClassifier(random_state=42, n_jobs=1),
        param_distributions=rf_params,
        n_iter=20,
        scoring=scoring,
        refit="F2",
        cv=cv,
        random_state=42,
        n_jobs=-1,
        error_score="raise",
    )

    print("\nTuning Random Forest...")
    rf_search.fit(X_train, y_train)

    model_name = "Random Forest"
    final_model = rf_search.best_estimator_
    best_params = rf_search.best_params_
    best_idx = rf_search.best_index_

    cv_row = {"Model": model_name}
    for metric in scoring:
        cv_row[metric] = float(rf_search.cv_results_[f"mean_test_{metric}"][best_idx])

    print("\n========== RANDOM FOREST ==========")
    print("Best Parameters:")
    print(best_params)
    print(f"Best CV F2: {rf_search.best_score_:.4f}")
    print("\n========== CROSS-VALIDATION METRICS ==========")
    print(pd.DataFrame([cv_row]).to_string(index=False, float_format=lambda x: f"{x:.4f}"))

    # 9. Evaluate tuned Random Forest on the unseen test set
    y_prob = final_model.predict_proba(X_test)[:, 1]
    y_pred = (y_prob >= 0.5).astype(int)
    test_row = {
        "Model": model_name,
        "Accuracy": float(accuracy_score(y_test, y_pred)),
        "ROC-AUC": float(roc_auc_score(y_test, y_prob)),
        "Recall": float(recall_score(y_test, y_pred)),
        "Precision": float(precision_score(y_test, y_pred, zero_division=0)),
        "F1": float(f1_score(y_test, y_pred, zero_division=0)),
        "F2": float(fbeta_score(y_test, y_pred, beta=2, zero_division=0)),
    }

    print("\n========== FINAL TEST SET METRICS ==========")
    print(pd.DataFrame([test_row]).to_string(index=False, float_format=lambda x: f"{x:.4f}"))

    # 10. Retrain Random Forest on all known-outcome records
    final_model.fit(X.copy(), y)

    feature_names = list(X.columns)
    raw_kept_features = [c for c in feature_names if c not in ENGINEERED_FEATURES]

    # 11. Compute Global SHAP on unseen test set
    test_shap = compute_shap_matrix(final_model, X_test)
    mean_abs_shap = np.abs(test_shap).mean(axis=0)
    global_shap = [
        {
            "feature": feat,
            "label": FEATURE_LABELS.get(feat, feat),
            "mean_abs_shap": round(float(val), 4),
        }
        for feat, val in sorted(zip(feature_names, mean_abs_shap), key=lambda item: item[1], reverse=True)
    ]

    def to_pct_row(row: dict) -> dict:
        return {
            "model_name": row["Model"],
            "accuracy": round(row["Accuracy"] * 100, 2),
            "roc_auc": round(row["ROC-AUC"] * 100, 2),
            "recall": round(row["Recall"] * 100, 2),
            "precision": round(row["Precision"] * 100, 2),
            "f1_score": round(row["F1"] * 100, 2),
            "f2_score": round(row["F2"] * 100, 2),
        }

    cv_pct = to_pct_row(cv_row)
    test_pct = to_pct_row(test_row)

    trained_at = datetime.now(timezone.utc).isoformat()
    metrics_payload = {
        "dataset": dataset_path.name,
        "prediction_stage": "After first semester",
        "total_dataset_records": int(len(df)),
        "train_records_known_outcomes": int(len(train_df)),
        "train_size": int(len(y_train)),
        "test_size": int(len(y_test)),
        "enrolled_scored_records": int(len(enrolled_df)),
        "base_rate_pct": round(float(y.mean()) * 100, 2),
        "selected_model": model_name,
        "best_cv_f2": round(float(rf_search.best_score_) * 100, 2),
        "winner_test": {**test_pct, "test_size": int(len(y_test))},
        "test_comparison": [test_pct],
        "cv_comparison": [cv_pct],
        "trained_at": trained_at,
    }

    # 12. Save Random Forest model, features, and exact metrics
    model_path = BACKEND_DIR / "edupath_final_model.pkl"
    joblib.dump(
        {
            "model": final_model,
            "features": feature_names,
            "raw_kept_features": raw_kept_features,
            "engineered_features": ENGINEERED_FEATURES,
            "removed_columns": REMOVED_COLUMNS,
            "raw_total_columns": int(len(df.columns) - 1),
            "course_names": COURSE_NAMES,
            "model_name": model_name,
            "best_params": best_params,
            "prediction_stage": "After first semester",
            "metrics": metrics_payload,
            "global_shap": global_shap,
            "trained_at": trained_at,
        },
        model_path,
    )

    # 13. Generate predictions for currently enrolled students
    X_enrolled = enrolled_df[X.columns].copy()
    enrolled_probs = final_model.predict_proba(X_enrolled)[:, 1]
    enrolled_shap = compute_shap_matrix(final_model, X_enrolled)
    top_idx = np.argmax(np.abs(enrolled_shap), axis=1)

    top_drivers = []
    top_driver_values = []
    for row_i, feat_i in enumerate(top_idx):
        feat_name = feature_names[int(feat_i)]
        raw_val = X_enrolled.iloc[row_i, int(feat_i)]
        top_drivers.append(format_driver_summary(feat_name, raw_val))
        top_driver_values.append(round(float(enrolled_shap[row_i, int(feat_i)]), 4))

    export_df = enrolled_df.copy().reset_index(drop=True)
    export_df.insert(0, "student_id", [f"EDU-{i + 1:04d}" for i in range(len(export_df))])
    export_df.insert(
        1,
        "course_name",
        [COURSE_NAMES.get(int(c), f"Course {int(c)}") for c in export_df["Course"]],
    )
    export_df["risk_probability_pct"] = (enrolled_probs * 100).round(1)

    # 14. Categorize predicted risk levels
    export_df["risk_level"] = pd.cut(
        export_df["risk_probability_pct"],
        bins=[-1, 40, 70, 100],
        labels=["Low", "Medium", "High"],
        include_lowest=True,
    ).astype(str)
    export_df["top_shap_driver"] = top_drivers
    export_df["top_shap_value"] = top_driver_values

    csv_path = BACKEND_DIR / "students_with_risk_scores.csv"
    export_df.to_csv(csv_path, index=False)

    print("\n========== SAVED FILES ==========")
    print(f"Model: {model_path}")
    print(f"Dashboard: {csv_path} ({len(export_df)} enrolled learners)")
    print("Model:", model_name)
    print("Risk Level Counts:", export_df["risk_level"].value_counts().to_dict())
    return metrics_payload


if __name__ == "__main__":
    train_pipeline()
