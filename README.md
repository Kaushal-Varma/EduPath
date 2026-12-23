# EduPath — Early-Warning Student Dropout Prediction System

**PS-EDU-03: Predictive Analytics and Early-Warning System for Student Learning Outcomes**

EduPath is a full-stack AI-powered early-warning dashboard that identifies students at risk of dropping out **right after Semester 1**, giving educators and administrators an entire semester to intervene. Built with a **Coursera-inspired frontend**, a **Python FastAPI** backend, a persistent **SQLite** database, and an explainable **Random Forest + SHAP** machine learning pipeline.

---

## Live Demo

- **Frontend (Vercel):** https://edupath-frontend.vercel.app/admin_overview_dashboard/code.html
- **Backend API (Render):** https://edupath-lnhe.onrender.com/api
- **Interactive API Docs (Swagger):** https://edupath-lnhe.onrender.com/docs

*(Note: Render's free tier spins down after inactivity—allow ~50 seconds on the first request to wake the backend.)*

---

## Key Features

- **Truly Early Prediction (After Semester 1):** Drops all 2nd-semester columns to eliminate data leakage. Trains on confirmed outcomes (`Graduate` vs. `Dropout`, **3,630 records**) and scores **794 currently enrolled students** across **17 degree programs** (**247 / 31.1%** High-Risk `>70%`, **218 / 27.5%** Medium, **329 / 41.4%** Low).
- **Privacy & Fairness (Data Minimization):** Keeps **25 actionable features** (16 raw + 9 engineered Semester 1 inputs) and drops **16 columns** containing sensitive demographic traits (`Nacionality`, `Marital Status`, parental qualifications/occupations, `International`), macro-economic noise (`Unemployment rate`, `Inflation rate`, `GDP`), and Semester 2 leakage.
- **F2-Score Optimized Random Forest:** Tunes **Random Forest** using 5-fold Stratified Cross-Validation optimizing **F2-score** ($\beta = 2$, weighting Recall 2× higher than Precision so at-risk learners are not missed).
- **Explainable AI (Live SHAP):** Per-student and global SHAP `TreeExplainer` breakdowns show risk-increasing drivers and protective factors relative to the **38.1%** cohort base rate.
- **Human-in-the-Loop Intervention Gate:** Zero automated penalties—teachers review evidence, add notes, approve interventions, and send supportive alert emails via **Resend HTTP API** (with Gmail SMTP fallback for local dev).
- **Interactive What-If Risk Simulator:** Live sliders for 1st-semester approved units, evaluated units, skipped units, and tuition status to perform counterfactual risk simulation in real time.
- **Feedback Loop & Impact Tracking:** Logs post-intervention outcomes (`Retained` / `Dropped Out`) into SQLite and tracks the retention funnel (`Flagged → Approved → Retained`) plus drift-check / retrain audit logs.

---

## Model Performance (`n = 726` Unseen Test Set)

Evaluated via stratified 80/20 split on **3,630** known-outcome records from **UCI #697** (Semester 1 features only):

| Metric | Score |
| :--- | :--- |
| **5-Fold Stratified CV F2-Score** | `84.0%` |
| **Test F2-Score** | `87.0%` |
| **Recall (At-Risk Catch Rate)** | `88.0%` |
| **Precision** | `83.3%` |
| **ROC-AUC** | `94.5%` |
| **Accuracy** | `88.4%` |

### Top 8 Global SHAP Drivers (`mean |SHAP|`)

| Rank | Feature | Type | Mean `\|SHAP\|` |
| :--- | :--- | :--- | :--- |
| 1 | `pass_rate_sem1` | EduPath Engineered | `0.180` |
| 2 | `failed_units_sem1` | EduPath Engineered | `0.124` |
| 3 | `1st sem units approved` | Semester 1 Raw | `0.094` |
| 4 | `Tuition fees up to date` | Support Flag | `0.088` |
| 5 | `1st sem avg grade` | Semester 1 Raw | `0.045` |
| 6 | `Age at enrollment` | Student Profile | `0.025` |
| 7 | `Scholarship holder` | Support Flag | `0.024` |
| 8 | `Course` | Degree Program | `0.022` |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | HTML, CSS, JavaScript (deployed on **Vercel**) |
| **Backend** | Python 3.11.9, FastAPI, Uvicorn (deployed on **Render**) |
| **Database** | SQLite (`edupath.db`) — 5 tables: `students`, `users`, `interventions`, `outcomes`, `model_runs` |
| **ML & XAI** | scikit-learn (Random Forest), SHAP (`TreeExplainer`), pandas, numpy, joblib |
| **Email Alerts** | Resend HTTP API (port 443 HTTPS for Render) + Gmail SMTP fallback (local dev) |

---

## Project Structure

```text
EduPath/
├── BackEnd/
│   ├── Dataset.csv                     # Raw UCI #697 student dataset (4,424 records, 0 missing)
│   ├── train_edupath.py                # Random Forest CV tuning pipeline (F2-optimized)
│   ├── edupath_final_model.pkl         # Saved best model, features & metadata
│   ├── students_with_risk_scores.csv   # Scored currently enrolled students (794 rows)
│   ├── setup_db.py                     # Initializes SQLite database with 5 tables
│   ├── edupath.db                      # Persistent SQLite database
│   ├── features.py                     # Shared feature engineering utilities
│   ├── requirements.txt                # Python dependencies for Render deployment
│   ├── runtime.txt                     # Pinned Python 3.11.9 runtime for Render
│   └── main.py                         # FastAPI REST API server
├── FrontEnd/
│   ├── index.html                      # Entry point & navigation
│   ├── api.js                          # Frontend API client (wired to live Render backend)
│   ├── admin_overview_dashboard/       # Overview: KPIs, model metrics, competency & program rollup
│   ├── teacher_early_warning_triage/   # Prioritized triage queue with filters
│   ├── student_risk_profile_intervention_gate/  # SHAP breakdown & teacher approval gate
│   ├── interactive_what_if_risk_simulator/      # Live counterfactual risk simulator
│   └── model_data_feedback_loop/       # Drift check, outcome logging & impact tracker
└── README.md
```

---

## Local Setup

```bash
# 1. Clone the repository
git clone [https://github.com/Kaushal-Varma/EduPath.git](https://github.com/Kaushal-Varma/EduPath.git)
cd EduPath

# 2. Install backend dependencies
cd BackEnd
pip install -r requirements.txt

# 3. Initialize database (if starting fresh)
python setup_db.py

# 4. Run the FastAPI server
uvicorn main:app --reload --port 8000
```

For local email alerts, create a `.env` file inside `BackEnd/` with either `RESEND_API_KEY` (recommended) or your Gmail SMTP credentials (`SMTP_EMAIL` / `SMTP_PASSWORD`).

---

## Known Limitations & Roadmap

- **Current Limitations:** Uses a static Semester 1 snapshot (no live LMS clickstreams such as weekly logins or video watch time yet), and non-academic personal pressures are not captured in UCI #697.
- **V2 Roadmap:** Live LMS/ERP API integration, automated teacher-approved parent alerts, multi-language dashboard localization, and an optional GraphSAGE peer-network layer.
