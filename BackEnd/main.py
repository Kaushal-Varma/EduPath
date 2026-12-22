"""FastAPI backend for Edupath Early-Warning Dropout Analytics (After-Semester-1 Model)."""

from __future__ import annotations

import html
import json
import math
import os
import smtplib
import sqlite3
import urllib.error
import urllib.request
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Literal, Optional

import joblib
import numpy as np
import pandas as pd
import shap
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from features import (
    FEATURE_LABELS,
    classify_risk_level,
    compute_engineered_features,
    format_feature_value,
    row_dict_to_feature_df,
)

BACKEND_DIR = Path(__file__).resolve().parent
DB_PATH = BACKEND_DIR / "edupath.db"
MODEL_PATH = BACKEND_DIR / "edupath_final_model.pkl"

load_dotenv(BACKEND_DIR / ".env")


def get_db_connection() -> sqlite3.Connection:
    """Open a SQLite connection configured with row factory and foreign keys."""
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def ensure_email_column_and_seeds() -> None:
    """Ensure students.email exists and test student emails are populated."""
    conn = get_db_connection()
    try:
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(students);").fetchall()}
        if "email" not in cols:
            conn.execute("ALTER TABLE students ADD COLUMN email TEXT DEFAULT NULL;")
        for sid, email in (
            ("EDU-0001", "mskvarma5@gmail.com"),
            ("EDU-0002", "chakradharbtk@gmail.com"),
        ):
            conn.execute(
                "UPDATE students SET email = ? WHERE student_id = ? AND (email IS NULL OR email = '');",
                (email, sid),
            )
        conn.commit()
    finally:
        conn.close()


@asynccontextmanager
async def lifespan(application: FastAPI):
    """Load trained Semester-1 model bundle and initialize SHAP explainer on startup."""
    if not DB_PATH.exists():
        raise RuntimeError(f"SQLite database not found at {DB_PATH}. Run setup_db.py first.")
    if not MODEL_PATH.exists():
        raise RuntimeError(f"Model artifact not found at {MODEL_PATH}. Run train_edupath.py first.")

    ensure_email_column_and_seeds()
    bundle = joblib.load(MODEL_PATH)
    application.state.model_bundle = bundle
    application.state.model = bundle["model"]
    application.state.model_name = bundle["model_name"]
    application.state.features = bundle["features"]
    application.state.prediction_stage = bundle.get("prediction_stage", "After first semester")
    application.state.explainer = shap.TreeExplainer(bundle["model"])
    yield


app = FastAPI(
    title="Edupath Early-Warning Analytics API",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------


class InterventionCreate(BaseModel):
    student_id: str = Field(..., min_length=1)
    action: str = Field(..., min_length=1)
    teacher_note: str = Field(default="")
    teacher_name: str = Field(default="Prof. Advisor")


class SimulationRequest(BaseModel):
    student_id: str = Field(..., min_length=1)
    sem1_approved: int = Field(..., ge=0, le=30)
    sem1_evaluations: int = Field(..., ge=0, le=60)
    units_skipped: int = Field(..., ge=0, le=30)
    tuition_up_to_date: bool


class OutcomeCreate(BaseModel):
    student_id: str = Field(..., min_length=1)
    outcome: Literal["Retained", "Dropped Out"]


class AlertTriggerRequest(BaseModel):
    student_id: str = Field(..., min_length=1)
    recipient_email: Optional[str] = Field(default=None)
    channel: str = Field(default="Email")


# ---------------------------------------------------------------------------
# Helper Functions
# ---------------------------------------------------------------------------


def compute_single_row_shap(X_one_raw: pd.DataFrame) -> tuple[np.ndarray, float]:
    """Compute SHAP values and base logit for the Random Forest classifier."""
    explainer = app.state.explainer
    sv = explainer.shap_values(X_one_raw)
    expected = np.atleast_1d(explainer.expected_value)
    if isinstance(sv, list):
        base_val = float(expected[1] if len(expected) > 1 else expected[0])
        return np.asarray(sv[1])[0], base_val
    arr = np.asarray(sv)
    if arr.ndim == 3:
        base_val = float(expected[1] if len(expected) > 1 else expected[0])
        return arr[0, :, 1], base_val
    return arr[0], float(expected[0])


def serialize_student_summary(row: sqlite3.Row) -> dict:
    """Convert a SQLite student row into an API-ready dictionary."""
    data = dict(row)
    data["tuition_status"] = "Up to Date" if data["tuition_fees_up_to_date"] == 1 else "Overdue"
    data["scholarship_status"] = "Yes" if data["scholarship_holder"] == 1 else "No"
    data["pass_rate_sem1_pct"] = round(float(data["pass_rate_sem1"]) * 100.0, 1)
    data["eval_skip_rate_pct"] = round(float(data["eval_skip_rate"]) * 100.0, 1)
    data["evaluation_rate_pct"] = round(float(data["evaluation_rate"]) * 100.0, 1)
    if "intervention_count" in data:
        data["intervention_status"] = (
            "Reviewed" if int(data["intervention_count"] or 0) > 0 else "Pending Action"
        )
    return data


def build_tailored_recommendations(student: dict, shap_items: list[dict]) -> list[dict]:
    """Generate tailored Semester-1 intervention suggestions based on live SHAP drivers."""
    top_risk_features = {item["feature"] for item in shap_items[:6] if item["shap_value"] > 0}
    recommendations: list[dict] = []

    if (
        "pass_rate_sem1" in top_risk_features
        or "failed_units_sem1" in top_risk_features
        or "Curricular units 1st sem (approved)" in top_risk_features
        or student["pass_rate_sem1"] < 0.6
    ):
        recommendations.append(
            {
                "icon": "menu_book",
                "title": "Foundational Sem-1 Peer Tutoring",
                "description": (
                    f"Enroll in 2x/week {student['course_name']} tutoring to recover from "
                    f"{student['failed_units_sem1']} failed unit(s) ({student['sem1_approved']}/{student['sem1_enrolled']} approved, "
                    f"{student['pass_rate_sem1'] * 100:.1f}% pass rate)."
                ),
            }
        )

    if (
        student["tuition_fees_up_to_date"] == 0
        or student["debtor"] == 1
        or "Tuition fees up to date" in top_risk_features
        or "Debtor" in top_risk_features
    ):
        recommendations.append(
            {
                "icon": "account_balance",
                "title": "Financial-Aid Bursar Check-In",
                "description": (
                    "Schedule installment-plan & emergency bursary review to resolve overdue tuition/debtor status "
                    "before Semester 2 registration."
                ),
            }
        )

    if (
        student["eval_skip_rate"] > 0.15
        or "eval_skip_rate" in top_risk_features
        or "evaluation_rate" in top_risk_features
    ):
        recommendations.append(
            {
                "icon": "event_available",
                "title": "Assessment Participation Outreach",
                "description": (
                    f"Address {student['sem1_without_eval']} of {student['sem1_enrolled']} missed Sem-1 evaluations "
                    f"({student['eval_skip_rate'] * 100:.1f}% skip rate) with advisor exam-prep check-ins."
                ),
            }
        )

    if student["zero_enrollment_sem1"] == 1 or "zero_enrollment_sem1" in top_risk_features:
        recommendations.append(
            {
                "icon": "assignment_turned_in",
                "title": "Course Load & Re-Enrollment Advising",
                "description": (
                    "Contact learner to resolve zero-unit Semester-1 enrollment and establish a structured study plan."
                ),
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "icon": "verified_user",
                "title": "Preventive Milestone Check-In",
                "description": (
                    f"Maintain strong Semester-1 progress ({student['pass_rate_sem1'] * 100:.1f}% pass rate) "
                    "with an optional mid-term advising check-in."
                ),
            }
        )

    return recommendations[:4]


def build_competency_breakdown(conn: sqlite3.Connection) -> list[dict]:
    """Compute learner counts, average pass rates, and high-risk counts across Sem-1 competency bands."""
    specs = [
        (
            "Foundational Progress (Sem 1 Pass Rate)",
            "pass_rate_sem1",
            [
                ("<50%", "pass_rate_sem1 < 0.50"),
                ("50–75%", "pass_rate_sem1 >= 0.50 AND pass_rate_sem1 <= 0.75"),
                (">75%", "pass_rate_sem1 > 0.75"),
            ],
        ),
        (
            "Evaluation Completion (Sem 1 Eval Rate)",
            "evaluation_rate",
            [
                ("<75%", "evaluation_rate < 0.75"),
                ("75–100%", "evaluation_rate >= 0.75 AND evaluation_rate <= 1.00"),
                (">100% (Retakes)", "evaluation_rate > 1.00"),
            ],
        ),
        (
            "Engagement / Evaluation Attendance",
            "pass_rate_sem1",
            [
                ("Low (eval_skip_rate > 25%)", "eval_skip_rate > 0.25"),
                ("Normal (eval_skip_rate <= 25%)", "eval_skip_rate <= 0.25"),
            ],
        ),
    ]
    rows_out: list[dict] = []
    for competency, metric_col, bands in specs:
        for band_label, condition in bands:
            row = conn.execute(
                f"""
                SELECT
                    COUNT(*) AS student_count,
                    ROUND(COALESCE(AVG({metric_col}) * 100.0, 0.0), 1) AS avg_pass_rate_pct,
                    ROUND(COALESCE(AVG(risk_probability_pct), 0.0), 1) AS avg_risk_pct,
                    COALESCE(SUM(CASE WHEN risk_level = 'High' THEN 1 ELSE 0 END), 0) AS high_risk_count
                FROM students
                WHERE {condition};
                """
            ).fetchone()
            rows_out.append(
                {
                    "competency": competency,
                    "band": band_label,
                    "student_count": int(row["student_count"]),
                    "avg_pass_rate_pct": float(row["avg_pass_rate_pct"]),
                    "avg_risk_pct": float(row["avg_risk_pct"]),
                    "high_risk_count": int(row["high_risk_count"]),
                }
            )
    return rows_out


def compute_psi(expected: np.ndarray, actual: np.ndarray, bins: int = 10) -> float:
    """Compute Population Stability Index between two numeric arrays."""
    if len(expected) == 0 or len(actual) == 0:
        return 0.0
    quantiles = np.linspace(0, 100, bins + 1)
    edges = np.unique(np.percentile(expected, quantiles))
    if len(edges) < 2:
        return 0.0
    edges[0] = -np.inf
    edges[-1] = np.inf
    exp_counts, _ = np.histogram(expected, bins=edges)
    act_counts, _ = np.histogram(actual, bins=edges)
    exp_pct = np.clip(exp_counts / max(len(expected), 1), 1e-4, None)
    act_pct = np.clip(act_counts / max(len(actual), 1), 1e-4, None)
    psi = float(np.sum((act_pct - exp_pct) * np.log(act_pct / exp_pct)))
    return round(max(0.0, psi), 4)


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health_check():
    """Return service health, winning model metadata, and DB record count."""
    conn = get_db_connection()
    try:
        total_students = conn.execute("SELECT COUNT(*) FROM students;").fetchone()[0]
    finally:
        conn.close()

    bundle = app.state.model_bundle
    return {
        "status": "ok",
        "model_name": bundle["model_name"],
        "prediction_stage": app.state.prediction_stage,
        "feature_count": len(bundle["features"]),
        "total_students": int(total_students),
        "trained_at": bundle["trained_at"],
    }


@app.get("/api/overview")
def get_overview():
    """Return cohort KPIs, Random Forest metrics, competencies, and SHAP metadata."""
    bundle = app.state.model_bundle
    conn = get_db_connection()
    try:
        total_students = int(conn.execute("SELECT COUNT(*) FROM students;").fetchone()[0])

        bucket_rows = conn.execute(
            "SELECT risk_level, COUNT(*) AS cnt FROM students GROUP BY risk_level;"
        ).fetchall()
        counts_map = {r["risk_level"]: int(r["cnt"]) for r in bucket_rows}
        risk_buckets = {}
        for level in ("High", "Medium", "Low"):
            cnt = counts_map.get(level, 0)
            pct = round((cnt / total_students) * 100.0, 1) if total_students else 0.0
            risk_buckets[level] = {"count": cnt, "pct": pct}

        course_rows = conn.execute(
            """
            SELECT
                course,
                course_name,
                COUNT(*) AS student_count,
                ROUND(AVG(risk_probability_pct), 1) AS avg_risk_pct,
                SUM(CASE WHEN risk_level = 'High' THEN 1 ELSE 0 END) AS high_risk_count,
                SUM(CASE WHEN risk_level = 'Medium' THEN 1 ELSE 0 END) AS medium_risk_count,
                SUM(CASE WHEN risk_level = 'Low' THEN 1 ELSE 0 END) AS low_risk_count
            FROM students
            GROUP BY course, course_name
            ORDER BY avg_risk_pct DESC, high_risk_count DESC;
            """
        ).fetchall()
        course_averages = [dict(r) for r in course_rows]
        competency_breakdown = build_competency_breakdown(conn)

        recent_runs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM model_runs WHERE model_name LIKE 'Random Forest%' ORDER BY id DESC LIMIT 6;"
            ).fetchall()
        ]
        recent_outcomes = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM outcomes ORDER BY id DESC LIMIT 10;"
            ).fetchall()
        ]
        interventions_count = int(conn.execute("SELECT COUNT(*) FROM interventions;").fetchone()[0])
        outcomes_count = int(conn.execute("SELECT COUNT(*) FROM outcomes;").fetchone()[0])
        retained_count = int(
            conn.execute("SELECT COUNT(*) FROM outcomes WHERE outcome = 'Retained';").fetchone()[0]
        )
        dropped_out_count = int(
            conn.execute("SELECT COUNT(*) FROM outcomes WHERE outcome = 'Dropped Out';").fetchone()[0]
        )
    finally:
        conn.close()

    metrics = bundle["metrics"]
    rf_test = [
        m for m in metrics.get("test_comparison", [])
        if m.get("model_name") == "Random Forest"
    ]
    if not rf_test and metrics.get("winner_test"):
        rf_test = [metrics["winner_test"]]
    rf_cv = [
        m for m in metrics.get("cv_comparison", [])
        if m.get("model_name") == "Random Forest"
    ]

    return {
        "total_students": total_students,
        "total_courses": len(course_averages),
        "high_risk_count": risk_buckets["High"]["count"],
        "high_risk_pct": risk_buckets["High"]["pct"],
        "risk_buckets": risk_buckets,
        "course_averages": course_averages,
        "competency_breakdown": competency_breakdown,
        "model_comparison": rf_test,
        "cv_comparison": rf_cv,
        "model_metrics": {
            "prediction_stage": metrics["prediction_stage"],
            "selected_model": metrics["selected_model"],
            "best_cv_f2": metrics["best_cv_f2"],
            "total_dataset_records": metrics["total_dataset_records"],
            "train_records_known_outcomes": metrics["train_records_known_outcomes"],
            "train_size": metrics["train_size"],
            "test_size": metrics["test_size"],
            "base_rate_pct": metrics["base_rate_pct"],
            "trained_at": metrics["trained_at"],
            "winner": metrics["winner_test"],
        },
        "thresholds": {
            "high_pct": 70.0,
            "medium_pct": 40.0,
        },
        "global_shap_top8": bundle["global_shap"][:8],
        "data_minimization": {
            "raw_total_columns": bundle["raw_total_columns"],
            "kept_raw_features": len(bundle["raw_kept_features"]),
            "engineered_features": len(bundle["engineered_features"]),
            "kept_total": len(bundle["features"]),
            "removed_count": len(bundle["removed_columns"]),
            "removed_columns": bundle["removed_columns"],
            "engineered_feature_names": bundle["engineered_features"],
        },
        "feedback_summary": {
            "interventions_count": interventions_count,
            "outcomes_count": outcomes_count,
            "retained_count": retained_count,
            "dropped_out_count": dropped_out_count,
            "recent_outcomes": recent_outcomes,
            "recent_runs": recent_runs,
        },
    }


@app.get("/api/impact")
def get_impact():
    """Return intervention funnel and post-intervention retention improvement metrics from SQLite."""
    conn = get_db_connection()
    try:
        total_flagged = int(
            conn.execute("SELECT COUNT(*) FROM students WHERE risk_level = 'High';").fetchone()[0]
        )
        interventions_approved = int(
            conn.execute("SELECT COUNT(*) FROM interventions WHERE action = 'Approved';").fetchone()[0]
        )
        followups_flagged = int(
            conn.execute("SELECT COUNT(*) FROM interventions WHERE action = 'Follow-Up';").fetchone()[0]
        )
        outcomes_retained = int(
            conn.execute("SELECT COUNT(*) FROM outcomes WHERE outcome = 'Retained';").fetchone()[0]
        )
        outcomes_dropped = int(
            conn.execute("SELECT COUNT(*) FROM outcomes WHERE outcome = 'Dropped Out';").fetchone()[0]
        )
    finally:
        conn.close()

    total_outcomes = outcomes_retained + outcomes_dropped
    retention_rate_pct = (
        round((outcomes_retained / total_outcomes) * 100.0, 1) if total_outcomes > 0 else 0.0
    )

    return {
        "total_flagged": total_flagged,
        "interventions_approved": interventions_approved,
        "followups_flagged": followups_flagged,
        "outcomes_retained": outcomes_retained,
        "outcomes_dropped": outcomes_dropped,
        "retention_rate_pct": retention_rate_pct,
    }


@app.get("/api/students")
def list_students(
    risk_level: Optional[str] = Query(default=None),
    course: Optional[str] = Query(default=None),
    tuition: Optional[str] = Query(default=None),
    scholarship: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    sort_by: str = Query(default="risk_probability_pct"),
    sort_dir: str = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=25, ge=1, le=500),
):
    """Filter, sort, and paginate currently enrolled student risk records from SQLite."""
    where_clauses: list[str] = []
    params: list[object] = []

    if risk_level is not None:
        levels = [v.strip() for v in risk_level.split(",") if v.strip()]
        if not levels:
            where_clauses.append("1 = 0")
        else:
            placeholders = ", ".join(["?"] * len(levels))
            where_clauses.append(f"s.risk_level IN ({placeholders})")
            params.extend(levels)

    if course is not None:
        courses = [v.strip() for v in course.split(",") if v.strip()]
        if not courses:
            where_clauses.append("1 = 0")
        else:
            code_vals = [int(c) for c in courses if c.isdigit()]
            name_vals = [c for c in courses if not c.isdigit()]
            sub_parts = []
            if code_vals:
                ph = ", ".join(["?"] * len(code_vals))
                sub_parts.append(f"s.course IN ({ph})")
                params.extend(code_vals)
            if name_vals:
                ph = ", ".join(["?"] * len(name_vals))
                sub_parts.append(f"s.course_name IN ({ph})")
                params.extend(name_vals)
            where_clauses.append("(" + " OR ".join(sub_parts) + ")")

    if tuition is not None:
        t_vals = [v.strip().lower() for v in tuition.split(",") if v.strip()]
        if not t_vals:
            where_clauses.append("1 = 0")
        else:
            mapped = []
            for v in t_vals:
                if v in ("1", "true", "up to date", "up_to_date"):
                    mapped.append(1)
                elif v in ("0", "false", "overdue", "no"):
                    mapped.append(0)
            if not mapped:
                where_clauses.append("1 = 0")
            else:
                ph = ", ".join(["?"] * len(mapped))
                where_clauses.append(f"s.tuition_fees_up_to_date IN ({ph})")
                params.extend(mapped)

    if scholarship is not None:
        s_vals = [v.strip().lower() for v in scholarship.split(",") if v.strip()]
        if not s_vals:
            where_clauses.append("1 = 0")
        else:
            mapped = []
            for v in s_vals:
                if v in ("1", "true", "yes", "holder"):
                    mapped.append(1)
                elif v in ("0", "false", "no", "non-holder"):
                    mapped.append(0)
            if not mapped:
                where_clauses.append("1 = 0")
            else:
                ph = ", ".join(["?"] * len(mapped))
                where_clauses.append(f"s.scholarship_holder IN ({ph})")
                params.extend(mapped)

    if search is not None and search.strip():
        q = f"%{search.strip()}%"
        where_clauses.append(
            "(UPPER(s.student_id) LIKE UPPER(?) OR LOWER(s.course_name) LIKE LOWER(?) OR LOWER(s.top_shap_driver) LIKE LOWER(?))"
        )
        params.extend([q, q, q])

    where_sql = ("WHERE " + " AND ".join(where_clauses)) if where_clauses else ""

    allowed_sort = {
        "risk_probability_pct": "s.risk_probability_pct",
        "student_id": "s.student_id",
        "course_name": "s.course_name",
        "pass_rate_sem1": "s.pass_rate_sem1",
        "failed_units_sem1": "s.failed_units_sem1",
        "evaluation_rate": "s.evaluation_rate",
        "eval_skip_rate": "s.eval_skip_rate",
        "age_at_enrollment": "s.age_at_enrollment",
    }
    sort_col = allowed_sort.get(sort_by, "s.risk_probability_pct")
    direction = "ASC" if sort_dir.lower() == "asc" else "DESC"
    offset = (page - 1) * limit

    conn = get_db_connection()
    try:
        total = int(
            conn.execute(f"SELECT COUNT(*) FROM students s {where_sql};", params).fetchone()[0]
        )

        rows = conn.execute(
            f"""
            SELECT
                s.*,
                (SELECT COUNT(*) FROM interventions i WHERE i.student_id = s.student_id) AS intervention_count
            FROM students s
            {where_sql}
            ORDER BY {sort_col} {direction}, s.student_id ASC
            LIMIT ? OFFSET ?;
            """,
            [*params, limit, offset],
        ).fetchall()

        course_list_rows = conn.execute(
            """
            SELECT course, course_name, COUNT(*) AS student_count
            FROM students
            GROUP BY course, course_name
            ORDER BY course_name ASC;
            """
        ).fetchall()
    finally:
        conn.close()

    total_pages = max(1, math.ceil(total / limit)) if total else 1
    return {
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
        "thresholds": {
            "high_pct": 70.0,
            "medium_pct": 40.0,
        },
        "courses": [dict(r) for r in course_list_rows],
        "students": [serialize_student_summary(r) for r in rows],
    }


@app.get("/api/students/high-risk")
def get_high_risk_students():
    """Return all >70% risk students joined with interventions status, sorted highest risk first."""
    conn = get_db_connection()
    try:
        rows = conn.execute(
            """
            SELECT
                s.*,
                COUNT(i.id) AS intervention_count
            FROM students s
            LEFT JOIN interventions i ON i.student_id = s.student_id
            WHERE s.risk_probability_pct > 70
            GROUP BY s.student_id
            ORDER BY s.risk_probability_pct DESC, s.student_id ASC;
            """
        ).fetchall()
    finally:
        conn.close()

    students = []
    reviewed_count = 0
    for row in rows:
        item = serialize_student_summary(row)
        is_reviewed = int(item.get("intervention_count", 0)) > 0
        item["intervention_status"] = "Reviewed" if is_reviewed else "Pending Action"
        if is_reviewed:
            reviewed_count += 1
        students.append(item)

    total_high_risk = len(students)
    pending_count = total_high_risk - reviewed_count
    return {
        "total_high_risk": total_high_risk,
        "pending_count": pending_count,
        "reviewed_count": reviewed_count,
        "students": students,
    }


def get_resend_api_key() -> str:
    """Return trimmed RESEND_API_KEY from environment if configured."""
    load_dotenv(BACKEND_DIR / ".env", override=False)
    return (os.getenv("RESEND_API_KEY") or "").strip()


def get_smtp_credentials() -> tuple[str, str]:
    """Load and validate Gmail SMTP credentials from /BackEnd/.env."""
    load_dotenv(BACKEND_DIR / ".env", override=True)
    smtp_email = (os.getenv("SMTP_EMAIL") or "").strip()
    smtp_password = (os.getenv("SMTP_APP_PASSWORD") or "").replace(" ", "").strip()
    if not smtp_email or not smtp_password:
        raise HTTPException(
            status_code=500,
            detail="SMTP_EMAIL or SMTP_APP_PASSWORD is missing in /BackEnd/.env.",
        )
    return smtp_email, smtp_password


def send_alert_email(
    to_email: str,
    student_id: str,
    course: str,
    risk_pct: float,
    top_driver: str,
    channel: str = "Email",
    failed_units: int = 0,
    tuition_ok: bool = True,
) -> str:
    """Send an HTML + plain-text early-warning alert email via Resend HTTP API (or Gmail SMTP fallback)."""
    steps = ["Schedule a supportive 1-on-1 academic advisor check-in this week"]
    if failed_units > 0:
        steps.append(
            f"Join peer-led {html.escape(course)} tutoring to address {failed_units} Sem-1 unit(s)"
        )
    if not tuition_ok:
        steps.append("Connect with the Bursar / Financial Aid office for installment or bursary options")

    recommended_html = "".join(f"<li>{s}</li>" for s in steps)
    subject = f"[EduPath Alert] Priority Academic Check-In: {student_id} ({risk_pct:.1f}% Risk)"

    plain_text = (
        f"EduPath Early-Warning Academic Check-In ({channel})\n\n"
        f"Student ID: {student_id}\n"
        f"Program: {course}\n"
        f"Predicted Dropout Risk: {risk_pct:.1f}%\n"
        f"Top SHAP Learning Gap: {top_driver}\n\n"
        "Recommended Next Steps:\n"
        + "\n".join(f"- {s}" for s in steps)
    )

    email_html = f"""
    <div style="font-family: 'Source Sans 3', Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1F1F1F; border: 1px solid #E1E4E8; border-radius: 8px; overflow: hidden;">
      <div style="background: #0056D2; color: #FFFFFF; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 20px;">EduPath Early-Warning Academic Check-In</h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.9;">Proactive Semester-1 Student Support Notice ({html.escape(channel)})</p>
      </div>
      <div style="padding: 24px;">
        <p style="margin-top: 0;">Hello,</p>
        <p>Our early-warning analytics system identified <strong>{html.escape(student_id)}</strong> in <strong>{html.escape(course)}</strong> for a supportive academic check-in.</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #F5F7F8; border-radius: 6px;">
          <tr>
            <td style="padding: 10px 14px; font-weight: 600; border-bottom: 1px solid #E1E4E8;">Student ID</td>
            <td style="padding: 10px 14px; border-bottom: 1px solid #E1E4E8;">{html.escape(student_id)}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; font-weight: 600; border-bottom: 1px solid #E1E4E8;">Program</td>
            <td style="padding: 10px 14px; border-bottom: 1px solid #E1E4E8;">{html.escape(course)}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; font-weight: 600; border-bottom: 1px solid #E1E4E8;">Predicted Dropout Risk</td>
            <td style="padding: 10px 14px; border-bottom: 1px solid #E1E4E8; color: #D93025; font-weight: 700;">{risk_pct:.1f}%</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; font-weight: 600;">Top SHAP Learning Gap</td>
            <td style="padding: 10px 14px;">{html.escape(top_driver)}</td>
          </tr>
        </table>
        <p style="font-weight: 600; margin-bottom: 8px;">Recommended Next Steps:</p>
        <ul style="margin-top: 0; padding-left: 20px; line-height: 1.6;">
          {recommended_html}
        </ul>
        <p style="font-size: 12px; color: #636363; margin-top: 20px; margin-bottom: 0;">Sent by EduPath Early-Warning System · Gmail SMTP advising alert.</p>
      </div>
    </div>
    """

    resend_key = get_resend_api_key()
    if resend_key:
        payload_bytes = json.dumps(
            {
                "from": "EduPath <onboarding@resend.dev>",
                "to": [to_email],
                "subject": subject,
                "html": email_html,
                "text": plain_text,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=payload_bytes,
            headers={
                "Authorization": f"Bearer {resend_key}",
                "Content-Type": "application/json",
                "User-Agent": "EduPath-Backend/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                resp.read()
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            raise HTTPException(
                status_code=502,
                detail=f"Resend API error ({exc.code}) while sending email to {to_email}: {err_body}",
            ) from exc
        except (urllib.error.URLError, OSError) as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Resend network error while sending email to {to_email}: {exc}",
            ) from exc
        return "onboarding@resend.dev"

    smtp_email, smtp_password = get_smtp_credentials()

    msg = EmailMessage()
    msg["From"] = f"EduPath Alerts <{smtp_email}>"
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(plain_text)
    msg.add_alternative(email_html, subtype="html")

    try:
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=20) as server:
            server.login(smtp_email, smtp_password)
            server.send_message(msg)
    except (smtplib.SMTPException, OSError) as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gmail SMTP error while sending email to {to_email}: {exc}",
        ) from exc

    return smtp_email


@app.post("/api/alerts/trigger", status_code=201)
def trigger_high_risk_alert(payload: AlertTriggerRequest):
    """Send a real advisor alert email via Gmail SMTP and log it in SQLite interventions."""
    sid = payload.student_id.strip().upper()
    channel = (payload.channel or "Email").strip() or "Email"

    conn = get_db_connection()
    try:
        row = conn.execute("SELECT * FROM students WHERE student_id = ?;", (sid,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=f"Student {sid} not found")

        student = dict(row)
        target_email = (payload.recipient_email or "").strip() or (student.get("email") or "").strip()
        if not target_email or "@" not in target_email:
            raise HTTPException(
                status_code=400,
                detail=f"No valid recipient email provided or stored in edupath.db for {sid}.",
            )

        risk_pct = float(student["risk_probability_pct"])
        course_name = str(student["course_name"])
        top_driver = str(student["top_shap_driver"])
        tuition_ok = int(student.get("tuition_fees_up_to_date", 1)) == 1
        failed_units = int(student.get("failed_units_sem1", 0))

        sender_email = send_alert_email(
            to_email=target_email,
            student_id=sid,
            course=course_name,
            risk_pct=risk_pct,
            top_driver=top_driver,
            channel=channel,
            failed_units=failed_units,
            tuition_ok=tuition_ok,
        )

        created_at = datetime.now(timezone.utc).isoformat()
        teacher_note = f"Email sent to {target_email} via {channel} (Gmail SMTP: {sender_email})"
        cur = conn.execute(
            """
            INSERT INTO interventions (student_id, teacher_name, action, teacher_note, created_at)
            VALUES (?, ?, ?, ?, ?);
            """,
            (sid, "Edupath Alert System", "Email Alert Sent", teacher_note, created_at),
        )
        conn.commit()
        saved = dict(conn.execute("SELECT * FROM interventions WHERE id = ?;", (cur.lastrowid,)).fetchone())
    finally:
        conn.close()

    return {**saved, "recipient_email": target_email, "smtp_sender": sender_email}


@app.post("/api/alerts/trigger-bulk-high-risk", status_code=201)
def trigger_bulk_high_risk_alerts():
    """Send real Gmail SMTP alert emails to all >70% risk students with a linked email in edupath.db."""
    # Validate email delivery configuration upfront before querying/looping
    if not get_resend_api_key():
        get_smtp_credentials()

    conn = get_db_connection()
    try:
        total_high_risk = int(
            conn.execute("SELECT COUNT(*) FROM students WHERE risk_probability_pct > 70;").fetchone()[0]
        )
        linked_rows = conn.execute(
            """
            SELECT * FROM students
            WHERE risk_probability_pct > 70
              AND email IS NOT NULL
              AND TRIM(email) != ''
            ORDER BY risk_probability_pct DESC, student_id ASC;
            """
        ).fetchall()

        emails_found = len(linked_rows)
        skipped_no_email = max(0, total_high_risk - emails_found)
        results = []
        sent_count = 0

        for row in linked_rows:
            student = dict(row)
            sid = str(student["student_id"])
            target_email = str(student["email"]).strip()
            risk_pct = float(student["risk_probability_pct"])
            course_name = str(student["course_name"])
            top_driver = str(student["top_shap_driver"])
            tuition_ok = int(student.get("tuition_fees_up_to_date", 1)) == 1
            failed_units = int(student.get("failed_units_sem1", 0))

            sender_email = send_alert_email(
                to_email=target_email,
                student_id=sid,
                course=course_name,
                risk_pct=risk_pct,
                top_driver=top_driver,
                channel="Auto High-Risk (>70%)",
                failed_units=failed_units,
                tuition_ok=tuition_ok,
            )

            created_at = datetime.now(timezone.utc).isoformat()
            teacher_note = f"Auto high-risk (>70%) email sent to {target_email} via Gmail SMTP ({sender_email})"
            cur = conn.execute(
                """
                INSERT INTO interventions (student_id, teacher_name, action, teacher_note, created_at)
                VALUES (?, ?, ?, ?, ?);
                """,
                (
                    sid,
                    "Edupath Alert System",
                    "Auto High-Risk (>70%) Email Sent",
                    teacher_note,
                    created_at,
                ),
            )
            sent_count += 1
            results.append(
                {
                    "student_id": sid,
                    "email": target_email,
                    "risk_probability_pct": risk_pct,
                    "intervention_id": cur.lastrowid,
                    "status": "sent",
                }
            )

        conn.commit()
    finally:
        conn.close()

    return {
        "total_high_risk": total_high_risk,
        "emails_found": emails_found,
        "sent_count": sent_count,
        "skipped_no_email": skipped_no_email,
        "results": results,
    }


@app.get("/api/students/{student_id}")
def get_student_detail(student_id: str):
    """Return full student record, live per-student SHAP contributions, tailored advice, and interventions."""
    sid = student_id.strip().upper()
    conn = get_db_connection()
    try:
        row = conn.execute("SELECT * FROM students WHERE student_id = ?;", (sid,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=f"Student {sid} not found")

        interventions = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM interventions WHERE student_id = ? ORDER BY id DESC;", (sid,)
            ).fetchall()
        ]
        outcomes = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM outcomes WHERE student_id = ? ORDER BY id DESC;", (sid,)
            ).fetchall()
        ]
    finally:
        conn.close()

    student = serialize_student_summary(row)
    features = app.state.features
    bundle = app.state.model_bundle

    X_one_raw = row_dict_to_feature_df(dict(row), features)
    shap_values, base_value_logit = compute_single_row_shap(X_one_raw)

    shap_items = []
    for feat, sv in zip(features, shap_values):
        raw_val = float(X_one_raw.iloc[0][feat])
        label = FEATURE_LABELS.get(feat, feat)
        formatted_val = format_feature_value(feat, raw_val)
        sv_float = round(float(sv), 4)
        shap_items.append(
            {
                "feature": feat,
                "label": label,
                "raw_value": raw_val,
                "formatted_value": formatted_val,
                "display": f"{label} = {formatted_val}",
                "shap_value": sv_float,
                "abs_shap": abs(sv_float),
                "direction": "risk_up" if sv_float >= 0 else "protective",
            }
        )

    shap_items.sort(key=lambda item: item["abs_shap"], reverse=True)
    recommendations = build_tailored_recommendations(student, shap_items)

    return {
        "student": student,
        "prediction_stage": app.state.prediction_stage,
        "base_rate_pct": bundle["metrics"]["base_rate_pct"],
        "base_value_logit": round(base_value_logit, 4),
        "thresholds": {
            "high_pct": 70.0,
            "medium_pct": 40.0,
        },
        "shap_values": shap_items,
        "recommendations": recommendations,
        "interventions": interventions,
        "outcomes": outcomes,
    }


@app.post("/api/interventions", status_code=201)
def create_intervention(payload: InterventionCreate):
    """Save an advisor intervention approval or follow-up flag to SQLite."""
    sid = payload.student_id.strip().upper()
    action_raw = payload.action.strip()
    if action_raw.lower() in ("approved", "approve"):
        action = "Approved"
    elif action_raw.lower() in ("follow-up", "followup", "flagged for follow-up", "follow up"):
        action = "Follow-Up"
    else:
        raise HTTPException(
            status_code=422,
            detail="action must be 'Approved' or 'Follow-Up'",
        )

    note = payload.teacher_note.strip()
    if not note:
        note = (
            "Approved tailored Semester-1 academic and financial intervention plan."
            if action == "Approved"
            else "Flagged for advisor follow-up within 48 hours."
        )
    teacher_name = payload.teacher_name.strip() or "Prof. Advisor"
    created_at = datetime.now(timezone.utc).isoformat()

    conn = get_db_connection()
    try:
        exists = conn.execute("SELECT 1 FROM students WHERE student_id = ?;", (sid,)).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail=f"Student {sid} not found")

        cur = conn.execute(
            """
            INSERT INTO interventions (student_id, teacher_name, action, teacher_note, created_at)
            VALUES (?, ?, ?, ?, ?);
            """,
            (sid, teacher_name, action, note, created_at),
        )
        conn.commit()
        new_id = cur.lastrowid
        saved = conn.execute("SELECT * FROM interventions WHERE id = ?;", (new_id,)).fetchone()
    finally:
        conn.close()

    return dict(saved)


@app.post("/api/simulate")
def simulate_what_if(payload: SimulationRequest):
    """Recompute all 5 Semester-1 engineered features and return counterfactual dropout risk."""
    sid = payload.student_id.strip().upper()
    conn = get_db_connection()
    try:
        row = conn.execute("SELECT * FROM students WHERE student_id = ?;", (sid,)).fetchone()
    finally:
        conn.close()

    if row is None:
        raise HTTPException(status_code=404, detail=f"Student {sid} not found")

    student = dict(row)
    features = app.state.features
    model = app.state.model

    # Baseline prediction
    X_curr_raw = row_dict_to_feature_df(student, features)
    current_risk_pct = round(float(model.predict_proba(X_curr_raw)[0, 1]) * 100.0, 1)

    # Apply Semester-1 counterfactual overrides and recompute all 5 engineered signals
    sim_row = X_curr_raw.iloc[0].to_dict()
    orig_sem1_enrolled = int(student["sem1_enrolled"])
    if orig_sem1_enrolled == 0 and (
        payload.sem1_approved > 0 or payload.sem1_evaluations > 0 or payload.units_skipped > 0
    ):
        sim_row["Curricular units 1st sem (enrolled)"] = float(
            max(payload.sem1_approved, payload.units_skipped, 1)
        )
    sim_row["Curricular units 1st sem (approved)"] = float(payload.sem1_approved)
    sim_row["Curricular units 1st sem (evaluations)"] = float(payload.sem1_evaluations)
    sim_row["Curricular units 1st sem (without evaluations)"] = float(payload.units_skipped)
    sim_row["Tuition fees up to date"] = 1.0 if payload.tuition_up_to_date else 0.0

    sim_df_raw = compute_engineered_features(pd.DataFrame([sim_row]))[features]
    simulated_risk_pct = round(float(model.predict_proba(sim_df_raw)[0, 1]) * 100.0, 1)
    delta_pct = round(simulated_risk_pct - current_risk_pct, 1)

    current_tier = classify_risk_level(current_risk_pct)
    simulated_tier = classify_risk_level(simulated_risk_pct)

    if delta_pct <= -10.0 and simulated_tier != current_tier:
        insight = (
            f"Simulating {payload.sem1_approved} Sem-1 approved units and {payload.sem1_evaluations} evaluations "
            f"shifts {sid} from {current_tier} Risk ({current_risk_pct:.1f}%) to {simulated_tier} Risk ({simulated_risk_pct:.1f}%)."
        )
    elif delta_pct < 0:
        insight = (
            f"Counterfactual Semester-1 recovery lowers {sid}'s dropout risk by {abs(delta_pct):.1f} percentage points "
            f"to {simulated_risk_pct:.1f}% ({simulated_tier} Risk)."
        )
    elif delta_pct > 0:
        insight = (
            f"Simulated parameters increase {sid}'s dropout risk by {delta_pct:.1f} percentage points "
            f"to {simulated_risk_pct:.1f}% ({simulated_tier} Risk)."
        )
    else:
        insight = f"Simulated parameters match {sid}'s current Semester-1 baseline ({current_risk_pct:.1f}%)."

    return {
        "student_id": sid,
        "current_risk_pct": current_risk_pct,
        "simulated_risk_pct": simulated_risk_pct,
        "delta_pct": delta_pct,
        "current_risk_level": current_tier,
        "simulated_risk_level": simulated_tier,
        "baseline_engineered": {
            "pass_rate_sem1": round(float(X_curr_raw.iloc[0]["pass_rate_sem1"]), 4),
            "eval_skip_rate": round(float(X_curr_raw.iloc[0]["eval_skip_rate"]), 4),
            "evaluation_rate": round(float(X_curr_raw.iloc[0]["evaluation_rate"]), 4),
            "failed_units_sem1": int(round(float(X_curr_raw.iloc[0]["failed_units_sem1"]))),
            "zero_enrollment_sem1": int(round(float(X_curr_raw.iloc[0]["zero_enrollment_sem1"]))),
        },
        "simulated_engineered": {
            "pass_rate_sem1": round(float(sim_df_raw.iloc[0]["pass_rate_sem1"]), 4),
            "eval_skip_rate": round(float(sim_df_raw.iloc[0]["eval_skip_rate"]), 4),
            "evaluation_rate": round(float(sim_df_raw.iloc[0]["evaluation_rate"]), 4),
            "failed_units_sem1": int(round(float(sim_df_raw.iloc[0]["failed_units_sem1"]))),
            "zero_enrollment_sem1": int(round(float(sim_df_raw.iloc[0]["zero_enrollment_sem1"]))),
        },
        "insight": insight,
    }


@app.post("/api/outcomes", status_code=201)
def record_outcome(payload: OutcomeCreate):
    """Persist a post-intervention student outcome into SQLite."""
    sid = payload.student_id.strip().upper()
    recorded_at = datetime.now(timezone.utc).isoformat()

    conn = get_db_connection()
    try:
        exists = conn.execute("SELECT 1 FROM students WHERE student_id = ?;", (sid,)).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail=f"Student {sid} not found")

        cur = conn.execute(
            "INSERT INTO outcomes (student_id, outcome, recorded_at) VALUES (?, ?, ?);",
            (sid, payload.outcome, recorded_at),
        )
        conn.commit()
        new_id = cur.lastrowid
        saved = dict(conn.execute("SELECT * FROM outcomes WHERE id = ?;", (new_id,)).fetchone())
        total_outcomes = int(conn.execute("SELECT COUNT(*) FROM outcomes;").fetchone()[0])
    finally:
        conn.close()

    return {**saved, "total_outcomes": total_outcomes}


@app.post("/api/retrain")
def run_drift_check_and_log():
    """Inspect outcome feedback in SQLite, compute cohort drift PSI, and log a model_runs entry."""
    bundle = app.state.model_bundle
    winner = bundle["metrics"]["winner_test"]
    train_records = int(bundle["metrics"]["train_records_known_outcomes"])

    conn = get_db_connection()
    try:
        total_enrolled = int(conn.execute("SELECT COUNT(*) FROM students;").fetchone()[0])
        feedback_rows = conn.execute(
            """
            SELECT o.student_id, o.outcome, s.risk_probability_pct, s.pass_rate_sem1
            FROM outcomes o
            JOIN students s ON o.student_id = s.student_id
            ORDER BY o.id DESC;
            """
        ).fetchall()
        all_risk_scores = np.array(
            [r[0] for r in conn.execute("SELECT risk_probability_pct FROM students;").fetchall()],
            dtype=float,
        )
        high_risk_count = int(
            conn.execute("SELECT COUNT(*) FROM students WHERE risk_level = 'High';").fetchone()[0]
        )
        interventions_count = int(conn.execute("SELECT COUNT(*) FROM interventions;").fetchone()[0])

        feedback_count = len(feedback_rows)
        retained_count = sum(1 for r in feedback_rows if r["outcome"] == "Retained")
        dropped_out_count = sum(1 for r in feedback_rows if r["outcome"] == "Dropped Out")

        if feedback_count >= 10:
            feedback_risks = np.array([float(r["risk_probability_pct"]) for r in feedback_rows])
            psi = compute_psi(all_risk_scores, feedback_risks, bins=5)
        else:
            psi = 0.0

        drift_detected = feedback_count >= 10 and psi >= 0.25
        trained_at = datetime.now(timezone.utc).isoformat()
        records_used = train_records + feedback_count

        cur = conn.execute(
            """
            INSERT INTO model_runs (model_name, recall, precision, f1_score, f2_score, roc_auc, accuracy, records_used, trained_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                f"{winner['model_name']} (Drift Audit)",
                float(winner["recall"]),
                float(winner["precision"]),
                float(winner["f1_score"]),
                float(winner["f2_score"]),
                float(winner["roc_auc"]),
                float(winner["accuracy"]),
                records_used,
                trained_at,
            ),
        )
        conn.commit()
        run_row = dict(
            conn.execute("SELECT * FROM model_runs WHERE id = ?;", (cur.lastrowid,)).fetchone()
        )
    finally:
        conn.close()

    if feedback_count == 0:
        summary = (
            f"Drift check complete across {total_enrolled:,} enrolled learners (PSI = {psi:.4f}, "
            "0 post-intervention outcomes logged yet). Model weights remain calibrated."
        )
    else:
        summary = (
            f"Drift check complete with {feedback_count} recorded outcome(s) "
            f"({retained_count} Retained, {dropped_out_count} Dropped Out) and {interventions_count} intervention(s). "
            f"PSI = {psi:.4f} ({'drift alert triggered' if drift_detected else 'no covariate shift detected'}). "
            f"Logged run #{run_row['id']}."
        )

    return {
        "status": "completed",
        "feedback_count": feedback_count,
        "retained_count": retained_count,
        "dropped_out_count": dropped_out_count,
        "interventions_count": interventions_count,
        "psi": psi,
        "drift_detected": drift_detected,
        "high_risk_cohort_size": high_risk_count,
        "summary": summary,
        "model_run": run_row,
    }
