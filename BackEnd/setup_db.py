"""Initialize and seed SQLite database (edupath.db) from Semester-1 model & scored CSV."""

from __future__ import annotations

import sqlite3
from pathlib import Path
import joblib
import pandas as pd

from features import INT_DB_COLUMNS, MODEL_TO_DB_COLUMN, classify_risk_level

BACKEND_DIR = Path(__file__).resolve().parent
DB_PATH = BACKEND_DIR / "edupath.db"
CSV_PATH = BACKEND_DIR / "students_with_risk_scores.csv"
MODEL_PATH = BACKEND_DIR / "edupath_final_model.pkl"


def build_students_table_sql() -> str:
    """Build CREATE TABLE SQL for the students table using clean Semester-1 column names."""
    feature_defs = []
    for db_col in MODEL_TO_DB_COLUMN.values():
        col_type = "INTEGER" if db_col in INT_DB_COLUMNS else "REAL"
        feature_defs.append(f"    {db_col} {col_type} NOT NULL")

    return (
        "CREATE TABLE students (\n"
        "    student_id TEXT PRIMARY KEY,\n"
        "    course_name TEXT NOT NULL,\n"
        + ",\n".join(feature_defs)
        + ",\n"
        "    target TEXT NOT NULL,\n"
        "    at_risk INTEGER NOT NULL,\n"
        "    risk_probability_pct REAL NOT NULL,\n"
        "    risk_level TEXT NOT NULL,\n"
        "    top_shap_driver TEXT NOT NULL,\n"
        "    top_shap_value REAL NOT NULL,\n"
        "    email TEXT DEFAULT NULL\n"
        ");"
    )


def setup_database() -> None:
    """Create edupath.db with all 5 tables and seed students, users, and model_runs."""
    if not CSV_PATH.exists():
        raise FileNotFoundError(f"Missing scored CSV: {CSV_PATH}. Run train_edupath.py first.")
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Missing model pickle: {MODEL_PATH}. Run train_edupath.py first.")

    df = pd.read_csv(CSV_PATH)
    model_bundle = joblib.load(MODEL_PATH)
    metrics = model_bundle["metrics"]

    if DB_PATH.exists():
        DB_PATH.unlink()

    conn = sqlite3.connect(DB_PATH)
    try:
        cur = conn.cursor()

        # 1. students table
        cur.execute(build_students_table_sql())
        cur.execute("CREATE INDEX idx_students_risk_prob ON students(risk_probability_pct DESC);")
        cur.execute("CREATE INDEX idx_students_risk_level ON students(risk_level);")
        cur.execute("CREATE INDEX idx_students_course_name ON students(course_name);")

        # 2. users table
        cur.execute(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('admin', 'teacher')),
                course_scope TEXT NOT NULL
            );
            """
        )

        # 3. interventions table
        cur.execute(
            """
            CREATE TABLE interventions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id TEXT NOT NULL,
                teacher_name TEXT NOT NULL,
                action TEXT NOT NULL CHECK(action IN ('Approved', 'Follow-Up', 'Alert Sent', 'Email Alert Sent', 'Auto High-Risk (>70%) Email Sent')),
                teacher_note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY(student_id) REFERENCES students(student_id)
            );
            """
        )
        cur.execute("CREATE INDEX idx_interventions_student ON interventions(student_id);")

        # 4. outcomes table
        cur.execute(
            """
            CREATE TABLE outcomes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id TEXT NOT NULL,
                outcome TEXT NOT NULL CHECK(outcome IN ('Retained', 'Dropped Out')),
                recorded_at TEXT NOT NULL,
                FOREIGN KEY(student_id) REFERENCES students(student_id)
            );
            """
        )
        cur.execute("CREATE INDEX idx_outcomes_student ON outcomes(student_id);")

        # 5. model_runs table (includes f2_score and accuracy)
        cur.execute(
            """
            CREATE TABLE model_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                model_name TEXT NOT NULL,
                recall REAL NOT NULL,
                precision REAL NOT NULL,
                f1_score REAL NOT NULL,
                f2_score REAL,
                roc_auc REAL,
                accuracy REAL,
                records_used INTEGER NOT NULL,
                trained_at TEXT NOT NULL
            );
            """
        )

        # Insert scored Enrolled student records
        db_feature_cols = list(MODEL_TO_DB_COLUMN.values())
        csv_feature_cols = list(MODEL_TO_DB_COLUMN.keys())
        insert_cols = [
            "student_id",
            "course_name",
            *db_feature_cols,
            "target",
            "at_risk",
            "risk_probability_pct",
            "risk_level",
            "top_shap_driver",
            "top_shap_value",
            "email",
        ]
        placeholders = ", ".join(["?"] * len(insert_cols))
        insert_sql = f"INSERT INTO students ({', '.join(insert_cols)}) VALUES ({placeholders});"

        test_emails = {
            "EDU-0001": "mskvarma5@gmail.com",
            "EDU-0002": "chakradharbtk@gmail.com",
        }

        rows = []
        for idx, row in df.iterrows():
            sid = str(row["student_id"]) if "student_id" in df.columns else f"EDU-{idx + 1:04d}"
            feat_vals = []
            for csv_col, db_col in zip(csv_feature_cols, db_feature_cols):
                val = row[csv_col]
                feat_vals.append(int(round(float(val))) if db_col in INT_DB_COLUMNS else float(val))
            prob_pct = float(row["risk_probability_pct"])
            level = str(row["risk_level"]) if "risk_level" in df.columns else classify_risk_level(prob_pct)
            rows.append(
                (
                    sid,
                    str(row["course_name"]),
                    *feat_vals,
                    str(row["target"]),
                    int(row["AtRisk"]),
                    prob_pct,
                    level,
                    str(row["top_shap_driver"]),
                    float(row["top_shap_value"]),
                    test_emails.get(sid),
                )
            )
        cur.executemany(insert_sql, rows)

        # Seed users
        cur.executemany(
            "INSERT INTO users (name, email, role, course_scope) VALUES (?, ?, ?, ?);",
            [
                ("Dr. Admin", "admin@edupath.edu", "admin", "ALL"),
                ("Prof. Advisor", "teacher@edupath.edu", "teacher", "Informatics Engineering"),
            ],
        )

        # Seed model_runs with comparison models first and the winning model last
        trained_at = metrics["trained_at"]
        train_records = int(metrics["train_records_known_outcomes"])
        selected_name = metrics["selected_model"]
        ordered_models = [
            m for m in metrics["test_comparison"] if m["model_name"] != selected_name
        ] + [
            m for m in metrics["test_comparison"] if m["model_name"] == selected_name
        ]

        cur.executemany(
            """
            INSERT INTO model_runs (model_name, recall, precision, f1_score, f2_score, roc_auc, accuracy, records_used, trained_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            [
                (
                    m["model_name"],
                    float(m["recall"]),
                    float(m["precision"]),
                    float(m["f1_score"]),
                    float(m["f2_score"]),
                    float(m["roc_auc"]),
                    float(m["accuracy"]),
                    train_records,
                    trained_at,
                )
                for m in ordered_models
            ],
        )

        conn.commit()

        student_count = cur.execute("SELECT COUNT(*) FROM students;").fetchone()[0]
        user_count = cur.execute("SELECT COUNT(*) FROM users;").fetchone()[0]
        run_count = cur.execute("SELECT COUNT(*) FROM model_runs;").fetchone()[0]
        print(
            f"Initialized {DB_PATH} (winner={selected_name}) -> students: {student_count}, "
            f"users: {user_count}, interventions: 0, outcomes: 0, model_runs: {run_count}"
        )
    finally:
        conn.close()


if __name__ == "__main__":
    setup_database()
