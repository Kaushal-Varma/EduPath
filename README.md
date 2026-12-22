# EduPath — Early-Warning Student Dropout Prediction System

**PS-EDU-03: Predictive Analytics and Early-Warning System for Student Learning Outcomes**

EduPath is a full-stack AI-powered early-warning dashboard that identifies students at risk of dropping out **right after Semester 1**, giving educators and administrators an entire semester to intervene. Built with a **Coursera-inspired frontend**, a **Python FastAPI** backend, a persistent **SQLite** database, and an explainable **Random Forest + SHAP** machine learning pipeline.

---

## Key Features

- **Truly Early Prediction (After Semester 1):** Drops all 2nd-semester columns to eliminate data leakage. Trains on confirmed outcomes (`Graduate` vs. `Dropout`, 3,630 records) and scores **794 currently enrolled students**.
- **Privacy & Fairness (Data Minimization):** Drops sensitive demographic and macro-economic noise columns (`Nacionality`, `Marital Status`, parental qualifications/occupations, `International`, `Unemployment rate`, `Inflation rate`, `GDP`).
- **3-Model Comparison (F2-Score Optimized):** Tunes **Random Forest**, **XGBoost**, and **CatBoost** using 5-fold Stratified Cross-Validation optimizing **F2-score** (weighting Recall 2× higher than Precision so at-risk learners are not missed).
- **Explainable AI (Live SHAP):** Per-student SHAP breakdowns show red bars (risk-increasing factors) and teal bars (protective factors) relative to the cohort base rate.
- **Human-in-the-Loop Intervention Gate:** Zero automated penalties—teachers review evidence, add notes, and explicitly approve interventions or flag students for follow-up.
- **Interactive What-If Risk Simulator:** Live sliders for 1st-semester approved units, evaluated units, skipped units, and tuition status to simulate recovery scenarios in real time.
- **Feedback Loop & Impact Tracking:** Logs post-intervention outcomes (`Retained` / `Dropped Out`) into SQLite and tracks the retention funnel (`Flagged → Approved → Retained`).

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | HTML, CSS, JavaScript (5 responsive Coursera-style screens) |
| **Backend** | Python, FastAPI, Uvicorn |
| **Database** | SQLite (`edupath.db`) — 5 tables: `students`, `users`, `interventions`, `outcomes`, `model_runs` |
| **ML & XAI** | scikit-learn (Random Forest), XGBoost, CatBoost, SHAP (`TreeExplainer`), pandas, numpy, joblib |

---

## Project Structure

```text
EduPath/
├── BackEnd/
│   ├── Dataset.csv                     # Raw UCI #697 student dataset (4,424 records)
│   ├── train_edupath.py                # 3-model CV tuning pipeline (RF, XGBoost, CatBoost)
│   ├── edupath_final_model.pkl         # Saved best model, features & metadata
│   ├── students_with_risk_scores.csv   # Scored currently enrolled students
│   ├── setup_db.py                     # Initializes SQLite database with 5 tables
│   ├── edupath.db                      # Persistent SQLite database
│   ├── features.py                     # Shared feature engineering utilities
│   └── main.py                         # FastAPI REST API server
├── FrontEnd/
│   ├── index.html                      # Entry point & navigation
│   ├── api.js                          # Frontend API client (connects to port 8000)
│   ├── admin_overview_dashboard/       # Overview: KPIs, model metrics, competency & program rollup
│   ├── teacher_early_warning_triage/   # Prioritized triage queue with filters
│   ├── student_risk_profile_intervention_gate/  # SHAP breakdown & teacher approval gate
│   ├── interactive_what_if_risk_simulator/      # Live counterfactual risk simulator
│   └── model_data_feedback_loop/       # Drift check, outcome logging & impact tracker
└── README.md
```
