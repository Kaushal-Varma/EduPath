"""Shared Semester-1 feature engineering, categorical prep, and formatting helpers for Edupath."""

from __future__ import annotations

from typing import Any
import numpy as np
import pandas as pd

COURSE_NAMES: dict[int, str] = {
    33: "Biofuel Production Technologies",
    171: "Animation and Multimedia Design",
    8014: "Social Service (Evening)",
    9003: "Agronomy",
    9070: "Communication Design",
    9085: "Veterinary Nursing",
    9119: "Informatics Engineering",
    9130: "Equinculture",
    9147: "Management",
    9238: "Social Service",
    9254: "Tourism",
    9500: "Nursing",
    9556: "Oral Hygiene",
    9670: "Advertising and Marketing Management",
    9773: "Journalism and Communication",
    9853: "Basic Education",
    9991: "Management (Evening)",
}

SENSITIVE_MACRO_DROPPED: list[str] = [
    "Nacionality",
    "Marital Status",
    "Mother's qualification",
    "Father's qualification",
    "Mother's occupation",
    "Father's occupation",
    "International",
    "Unemployment rate",
    "Inflation rate",
    "GDP",
]

SEM2_DROPPED: list[str] = [
    "Curricular units 2nd sem (credited)",
    "Curricular units 2nd sem (enrolled)",
    "Curricular units 2nd sem (evaluations)",
    "Curricular units 2nd sem (approved)",
    "Curricular units 2nd sem (grade)",
    "Curricular units 2nd sem (without evaluations)",
]

REMOVED_COLUMNS: list[str] = [*SENSITIVE_MACRO_DROPPED, *SEM2_DROPPED]

CAT_COLS: list[str] = [
    "Course",
    "Application mode",
    "Application order",
    "Previous qualification",
]

ENGINEERED_FEATURES: list[str] = [
    "pass_rate_sem1",
    "eval_skip_rate",
    "evaluation_rate",
    "failed_units_sem1",
    "zero_enrollment_sem1",
]

MODEL_TO_DB_COLUMN: dict[str, str] = {
    "Application mode": "application_mode",
    "Application order": "application_order",
    "Course": "course",
    "Daytime/evening attendance": "daytime_evening_attendance",
    "Previous qualification": "previous_qualification",
    "Previous qualification (grade)": "previous_qualification_grade",
    "Admission grade": "admission_grade",
    "Displaced": "displaced",
    "Educational special needs": "educational_special_needs",
    "Debtor": "debtor",
    "Tuition fees up to date": "tuition_fees_up_to_date",
    "Gender": "gender",
    "Scholarship holder": "scholarship_holder",
    "Age at enrollment": "age_at_enrollment",
    "Curricular units 1st sem (credited)": "sem1_credited",
    "Curricular units 1st sem (enrolled)": "sem1_enrolled",
    "Curricular units 1st sem (evaluations)": "sem1_evaluations",
    "Curricular units 1st sem (approved)": "sem1_approved",
    "Curricular units 1st sem (grade)": "sem1_grade",
    "Curricular units 1st sem (without evaluations)": "sem1_without_eval",
    "pass_rate_sem1": "pass_rate_sem1",
    "eval_skip_rate": "eval_skip_rate",
    "evaluation_rate": "evaluation_rate",
    "failed_units_sem1": "failed_units_sem1",
    "zero_enrollment_sem1": "zero_enrollment_sem1",
}

DB_TO_MODEL_COLUMN: dict[str, str] = {v: k for k, v in MODEL_TO_DB_COLUMN.items()}

INT_DB_COLUMNS: set[str] = {
    "application_mode",
    "application_order",
    "course",
    "daytime_evening_attendance",
    "previous_qualification",
    "displaced",
    "educational_special_needs",
    "debtor",
    "tuition_fees_up_to_date",
    "gender",
    "scholarship_holder",
    "age_at_enrollment",
    "sem1_credited",
    "sem1_enrolled",
    "sem1_evaluations",
    "sem1_approved",
    "sem1_without_eval",
    "failed_units_sem1",
    "zero_enrollment_sem1",
}

FEATURE_LABELS: dict[str, str] = {
    "Application mode": "Application mode",
    "Application order": "Application order",
    "Course": "Course",
    "Daytime/evening attendance": "Attendance mode",
    "Previous qualification": "Previous qualification",
    "Previous qualification (grade)": "Prior qualification grade",
    "Admission grade": "Admission grade",
    "Displaced": "Displaced student",
    "Educational special needs": "Special educational needs",
    "Debtor": "Tuition debtor status",
    "Tuition fees up to date": "Tuition fees up to date",
    "Gender": "Gender",
    "Scholarship holder": "Scholarship holder",
    "Age at enrollment": "Age at enrollment",
    "Curricular units 1st sem (credited)": "1st sem units credited",
    "Curricular units 1st sem (enrolled)": "1st sem units enrolled",
    "Curricular units 1st sem (evaluations)": "1st sem evaluations",
    "Curricular units 1st sem (approved)": "1st sem units approved",
    "Curricular units 1st sem (grade)": "1st sem avg grade",
    "Curricular units 1st sem (without evaluations)": "1st sem units skipped",
    "pass_rate_sem1": "pass_rate_sem1",
    "eval_skip_rate": "eval_skip_rate",
    "evaluation_rate": "evaluation_rate",
    "failed_units_sem1": "failed_units_sem1",
    "zero_enrollment_sem1": "zero_enrollment_sem1",
}


def compute_engineered_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute the 5 Semester-1 engineered retention features row-wise."""
    out = df.copy()
    s1_enrolled_raw = pd.to_numeric(out["Curricular units 1st sem (enrolled)"], errors="coerce").fillna(0.0)
    s1_approved = pd.to_numeric(out["Curricular units 1st sem (approved)"], errors="coerce").fillna(0.0)
    s1_evals = pd.to_numeric(out["Curricular units 1st sem (evaluations)"], errors="coerce").fillna(0.0)
    s1_wo = pd.to_numeric(out["Curricular units 1st sem (without evaluations)"], errors="coerce").fillna(0.0)

    s1_enrolled_safe = s1_enrolled_raw.replace(0, np.nan)
    out["pass_rate_sem1"] = (s1_approved / s1_enrolled_safe).fillna(0.0)
    out["eval_skip_rate"] = (s1_wo / s1_enrolled_safe).fillna(0.0)
    out["evaluation_rate"] = (s1_evals / s1_enrolled_safe).fillna(0.0)
    out["failed_units_sem1"] = (s1_enrolled_raw - s1_approved).clip(lower=0)
    out["zero_enrollment_sem1"] = (s1_enrolled_raw == 0).astype(int)
    return out


def prepare_catboost_data(data: pd.DataFrame, cat_cols: list[str] | None = None) -> pd.DataFrame:
    """Format categorical columns as strings for CatBoost."""
    cols = cat_cols if cat_cols is not None else CAT_COLS
    result = data.copy()
    for col in cols:
        if col in result.columns:
            result[col] = result[col].fillna(-1).astype(int).astype(str) if pd.api.types.is_numeric_dtype(result[col]) else result[col].fillna("-1").astype(str)
    return result


def classify_risk_level(risk_pct: float) -> str:
    """Classify dropout risk percentage into Low (<=40), Medium (40-70], or High (>70)."""
    if risk_pct > 70.0:
        return "High"
    if risk_pct > 40.0:
        return "Medium"
    return "Low"


def format_feature_value(feature_name: str, raw_value: Any) -> str:
    """Return a concise, human-readable representation of a feature and its value."""
    if feature_name in CAT_COLS and isinstance(raw_value, str):
        try:
            raw_num = int(float(raw_value))
        except ValueError:
            return str(raw_value)
    else:
        raw_num = float(raw_value)

    val = float(raw_num)
    if feature_name in ("pass_rate_sem1", "eval_skip_rate", "evaluation_rate"):
        return f"{val * 100:.1f}%"
    if feature_name == "failed_units_sem1":
        return f"{int(round(val))} units"
    if feature_name == "Course":
        return COURSE_NAMES.get(int(round(val)), f"Course {int(round(val))}")
    if feature_name in (
        "Tuition fees up to date",
        "Scholarship holder",
        "Debtor",
        "Displaced",
        "Educational special needs",
        "zero_enrollment_sem1",
    ):
        return "Yes" if int(round(val)) == 1 else "No"
    if feature_name == "Daytime/evening attendance":
        return "Daytime" if int(round(val)) == 1 else "Evening"
    if feature_name == "Gender":
        return "Male" if int(round(val)) == 1 else "Female"
    if feature_name.endswith("(grade)") or "grade" in feature_name.lower():
        return f"{val:.1f}"
    return str(int(round(val)))


def format_driver_summary(feature_name: str, raw_value: Any) -> str:
    """Format a compact top-driver string for triage table display."""
    label = FEATURE_LABELS.get(feature_name, feature_name)
    formatted = format_feature_value(feature_name, raw_value)
    return f"{label} ({formatted})"


def row_dict_to_feature_df(student_row: dict[str, Any], feature_names: list[str]) -> pd.DataFrame:
    """Convert a SQLite student record dictionary into a 1-row DataFrame ordered by feature_names."""
    record: dict[str, float] = {}
    for feat in feature_names:
        db_col = MODEL_TO_DB_COLUMN[feat]
        record[feat] = float(student_row[db_col])
    return pd.DataFrame([record], columns=feature_names)
