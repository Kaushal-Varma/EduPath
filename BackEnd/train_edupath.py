"""Edupath After-Semester-1 Early-Warning ML Training Pipeline (RF vs. XGBoost vs. CatBoost)."""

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
    ("xgboost", "xgboost"),
    ("catboost", "catboost"),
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
from catboost import CatBoostClassifier, Pool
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
from xgboost import XGBClassifier

from features import (
    CAT_COLS,
    COURSE_NAMES,
    ENGINEERED_FEATURES,
    FEATURE_LABELS,
    REMOVED_COLUMNS,
    compute_engineered_features,
    format_driver_summary,
    prepare_catboost_data,
)

BACKEND_DIR = Path(__file__).resolve().parent


def compute_shap_matrix(model, model_name: str, X_data: pd.DataFrame) -> np.ndarray:
    """Compute SHAP matrix robustly for Random Forest, XGBoost, or CatBoost."""
    if model_name == "CatBoost":
        pool = Pool(X_data, cat_features=CAT_COLS)
        # CatBoost returns (n_samples, n_features + 1) where last column is base value
        raw_shap = np.asarray(model.get_feature_importance(pool, type="ShapValues"))
        return raw_shap[:, :-1]

    explainer = shap.TreeExplainer(model)
    sv = explainer.shap_values(X_data)
    if isinstance(sv, list):
        # RandomForest binary TreeExplainer returns [neg_class, pos_class]
        return np.asarray(sv[1])
    arr = np.asarray(sv)
    if arr.ndim == 3:
        # Newer SHAP versions return (n_samples, n_features, 2) for RandomForest
        return arr[:, :, 1]
    return arr


def train_pipeline() -> dict:
    """Run 3-model F2-optimized tuning on Graduate/Dropout and score Enrolled learners."""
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

    # 5. Prepare categorical features for CatBoost
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=42,
        stratify=y,
    )

    X_train_cat = prepare_catboost_data(X_train, CAT_COLS)
    X_test_cat = prepare_catboost_data(X_test, CAT_COLS)

    # 7. Define hyperparameter search spaces
    rf_params = {
        "n_estimators": [100, 200, 300, 500],
        "max_depth": [5, 10, 15, 20],
        "min_samples_split": [2, 5, 10],
        "min_samples_leaf": [1, 2, 4],
        "max_features": ["sqrt", "log2"],
        "class_weight": ["balanced", None],
    }

    xgb_params = {
        "n_estimators": [100, 200, 300, 500],
        "max_depth": [3, 4, 5, 7],
        "learning_rate": [0.01, 0.05, 0.1],
        "subsample": [0.7, 0.8, 0.9],
        "colsample_bytree": [0.6, 0.8, 1.0],
        "min_child_weight": [1, 3, 5],
        "gamma": [0, 0.1, 1],
    }

    cat_params = {
        "iterations": [200, 300, 500],
        "depth": [4, 5, 6, 7],
        "learning_rate": [0.01, 0.03, 0.05, 0.1],
        "l2_leaf_reg": [1, 3, 5, 7],
        "random_strength": [0.5, 1, 2],
    }

    # 8. Define cross-validation and evaluation metrics
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    scoring = {
        "F2": make_scorer(fbeta_score, beta=2, zero_division=0),
        "F1": "f1",
        "Recall": "recall",
        "Precision": "precision",
        "ROC-AUC": "roc_auc",
        "Accuracy": "accuracy",
    }

    # 9. Create hyperparameter searches for all three models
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

    xgb_search = RandomizedSearchCV(
        estimator=XGBClassifier(random_state=42, eval_metric="logloss", n_jobs=1),
        param_distributions=xgb_params,
        n_iter=20,
        scoring=scoring,
        refit="F2",
        cv=cv,
        random_state=42,
        n_jobs=-1,
        error_score="raise",
    )

    cat_search = RandomizedSearchCV(
        estimator=CatBoostClassifier(
            loss_function="Logloss",
            random_seed=42,
            verbose=False,
            thread_count=1,
            allow_writing_files=False,
        ),
        param_distributions=cat_params,
        n_iter=20,
        scoring=scoring,
        refit="F2",
        cv=cv,
        random_state=42,
        n_jobs=-1,
        error_score="raise",
    )

    # 10. Tune all three models
    print("\nTuning Random Forest...")
    rf_search.fit(X_train, y_train)

    print("\nTuning XGBoost...")
    xgb_search.fit(X_train, y_train)

    print("\nTuning CatBoost...")
    cat_search.fit(X_train_cat, y_train, cat_features=CAT_COLS)

    # 11. Retrieve and display the best hyperparameters
    searches = {
        "Random Forest": rf_search,
        "XGBoost": xgb_search,
        "CatBoost": cat_search,
    }

    for name, search in searches.items():
        print(f"\n========== {name.upper()} ==========")
        print("Best Parameters:")
        print(search.best_params_)
        print(f"Best CV F2: {search.best_score_:.4f}")

    # 12. Compare cross-validation scores
    cv_results = []
    for name, search in searches.items():
        index = search.best_index_
        row = {"Model": name}
        for metric in scoring:
            row[metric] = float(search.cv_results_[f"mean_test_{metric}"][index])
        cv_results.append(row)

    cv_comparison = pd.DataFrame(cv_results)
    print("\n========== CROSS-VALIDATION COMPARISON ==========")
    print(cv_comparison.to_string(index=False, float_format=lambda x: f"{x:.4f}"))

    # 13. Select model with highest cross-validation F2-score
    selected_name = max(searches, key=lambda name: searches[name].best_score_)
    best_search = searches[selected_name]
    final_model = best_search.best_estimator_
    best_params = best_search.best_params_

    print("\n========== SELECTED MODEL ==========")
    print("Model:", selected_name)
    print("Best Parameters:", best_params)
    print(f"Best CV F2: {best_search.best_score_:.4f}")

    # 14. Evaluate all three models on the unseen test set
    def evaluate_model(model, model_name, X_input):
        y_prob = model.predict_proba(X_input)[:, 1]
        y_pred = (y_prob >= 0.5).astype(int)
        return {
            "Model": model_name,
            "Accuracy": float(accuracy_score(y_test, y_pred)),
            "ROC-AUC": float(roc_auc_score(y_test, y_prob)),
            "Recall": float(recall_score(y_test, y_pred)),
            "Precision": float(precision_score(y_test, y_pred, zero_division=0)),
            "F1": float(f1_score(y_test, y_pred, zero_division=0)),
            "F2": float(fbeta_score(y_test, y_pred, beta=2, zero_division=0)),
        }

    results = [
        evaluate_model(rf_search.best_estimator_, "Random Forest", X_test),
        evaluate_model(xgb_search.best_estimator_, "XGBoost", X_test),
        evaluate_model(cat_search.best_estimator_, "CatBoost", X_test_cat),
    ]
    comparison_df = pd.DataFrame(results)

    print("\n========== FINAL TEST SET COMPARISON ==========")
    print(comparison_df.to_string(index=False, float_format=lambda x: f"{x:.4f}"))

    # Compute Global SHAP on unseen test set BEFORE full-data refit (or from refitted model on X_test)
    # 15. Retrain selected model using all known-outcome records
    if selected_name == "CatBoost":
        X_final = prepare_catboost_data(X, CAT_COLS)
        final_model.fit(X_final, y, cat_features=CAT_COLS)
        X_test_for_shap = X_test_cat
    else:
        X_final = X.copy()
        final_model.fit(X_final, y)
        X_test_for_shap = X_test

    feature_names = list(X.columns)
    raw_kept_features = [c for c in feature_names if c not in ENGINEERED_FEATURES]

    test_shap = compute_shap_matrix(final_model, selected_name, X_test_for_shap)
    mean_abs_shap = np.abs(test_shap).mean(axis=0)
    global_shap = [
        {
            "feature": feat,
            "label": FEATURE_LABELS.get(feat, feat),
            "mean_abs_shap": round(float(val), 4),
        }
        for feat, val in sorted(zip(feature_names, mean_abs_shap), key=lambda item: item[1], reverse=True)
    ]

    # Build percentage-formatted metrics dictionary for API + dashboard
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

    test_comparison_pct = [to_pct_row(r) for r in results]
    cv_comparison_pct = [to_pct_row(r) for r in cv_results]
    winner_test_pct = next(r for r in test_comparison_pct if r["model_name"] == selected_name)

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
        "selected_model": selected_name,
        "best_cv_f2": round(float(best_search.best_score_) * 100, 2),
        "winner_test": {**winner_test_pct, "test_size": int(len(y_test))},
        "test_comparison": test_comparison_pct,
        "cv_comparison": cv_comparison_pct,
        "trained_at": trained_at,
    }

    # 16. Save selected model, preprocessing info, and exact metrics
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
            "model_name": selected_name,
            "best_params": best_params,
            "categorical_features": CAT_COLS if selected_name == "CatBoost" else [],
            "prediction_stage": "After first semester",
            "metrics": metrics_payload,
            "global_shap": global_shap,
            "trained_at": trained_at,
        },
        model_path,
    )

    # 17. Generate predictions for enrolled students
    X_enrolled = enrolled_df[X.columns].copy()
    X_enrolled_input = prepare_catboost_data(X_enrolled, CAT_COLS) if selected_name == "CatBoost" else X_enrolled

    enrolled_probs = final_model.predict_proba(X_enrolled_input)[:, 1]
    enrolled_shap = compute_shap_matrix(final_model, selected_name, X_enrolled_input)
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

    # 18. Categorize predicted risk levels
    export_df["risk_level"] = pd.cut(
        export_df["risk_probability_pct"],
        bins=[-1, 40, 70, 100],
        labels=["Low", "Medium", "High"],
        include_lowest=True,
    ).astype(str)
    export_df["top_shap_driver"] = top_drivers
    export_df["top_shap_value"] = top_driver_values

    # 19. Export dashboard dataset
    csv_path = BACKEND_DIR / "students_with_risk_scores.csv"
    export_df.to_csv(csv_path, index=False)

    print("\n========== SAVED FILES ==========")
    print(f"Model: {model_path}")
    print(f"Dashboard: {csv_path} ({len(export_df)} enrolled learners)")
    print("Selected Model:", selected_name)
    print("Risk Level Counts:", export_df["risk_level"].value_counts().to_dict())
    return metrics_payload


if __name__ == "__main__":
    train_pipeline()
