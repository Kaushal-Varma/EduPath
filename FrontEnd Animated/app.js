(function () {
  "use strict";

  var API_BASE = "http://127.0.0.1:8000/api";
  var VALID_TABS = ["overview", "triage", "profile", "simulator", "model", "feedback"];

  var state = {
    activeTab: "overview",
    overview: null,
    impact: null,
    highRisk: null,
    triageData: null,
    selectedStudentId: "EDU-0001",
    studentDetail: null,
    simResult: null,
    feedbackLogs: [],
    triage: {
      riskLevel: "",
      course: "",
      search: "",
      sortBy: "risk_probability_pct",
      sortDir: "desc",
      page: 1,
      limit: 12
    },
    isTurning: false
  };

  /* ------------------------------------------------------------------------
     API & Utilities
     ------------------------------------------------------------------------ */

  async function apiRequest(path, options) {
    var config = Object.assign(
      { headers: { "Content-Type": "application/json" } },
      options || {}
    );
    var res;
    try {
      res = await fetch(API_BASE + path, config);
    } catch (_err) {
      throw new Error("Cannot connect to EduPath FastAPI backend at " + API_BASE + ".");
    }
    var txt = await res.text();
    var data = null;
    if (txt) {
      try {
        data = JSON.parse(txt);
      } catch (_e) {
        data = txt;
      }
    }
    if (!res.ok) {
      var detail = data && typeof data === "object" && data.detail ? data.detail : "HTTP " + res.status;
      throw new Error(detail);
    }
    return data;
  }

  function qs(params) {
    var u = new URLSearchParams();
    Object.keys(params || {}).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
        u.set(k, String(params[k]));
      }
    });
    var s = u.toString();
    return s ? "?" + s : "";
  }

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function debounce(fn, ms) {
    var timer = null;
    return function () {
      var ctx = this;
      var args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  }

  function fmtTime(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function tierPillClass(tier) {
    if (tier === "High") return "pill pill-crimson";
    if (tier === "Medium") return "pill pill-ochre";
    return "pill pill-emerald";
  }

  function tierColor(tier) {
    if (tier === "High") return "#B83A3A";
    if (tier === "Medium") return "#C58B2A";
    return "#1F8A65";
  }

  function showGlobalError(msg) {
    var el = document.getElementById("global-error-banner");
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = "";
    } else {
      el.textContent = msg;
      el.hidden = false;
    }
  }

  /* ------------------------------------------------------------------------
     3D Page-Turn Transition Engine
     ------------------------------------------------------------------------ */

  function updateNavHighlight(tab) {
    document.querySelectorAll(".nav-tab").forEach(function (btn) {
      btn.setAttribute("aria-selected", btn.getAttribute("data-tab") === tab ? "true" : "false");
    });
  }

  async function ensureDataForTab(tab) {
    if (tab === "overview") {
      var resOv = await Promise.all([
        apiRequest("/overview"),
        apiRequest("/students/high-risk"),
        apiRequest("/impact")
      ]);
      state.overview = resOv[0];
      state.highRisk = resOv[1];
      state.impact = resOv[2];
    } else if (tab === "triage") {
      var p = {
        page: state.triage.page,
        limit: state.triage.limit,
        sort_by: state.triage.sortBy,
        sort_dir: state.triage.sortDir
      };
      if (state.triage.riskLevel) p.risk_level = state.triage.riskLevel;
      if (state.triage.course) p.course = state.triage.course;
      if (state.triage.search) p.search = state.triage.search;
      var resTr = await Promise.all([
        apiRequest("/students" + qs(p)),
        apiRequest("/students/high-risk")
      ]);
      state.triageData = resTr[0];
      state.highRisk = resTr[1];
    } else if (tab === "profile" || tab === "simulator") {
      state.studentDetail = await apiRequest("/students/" + encodeURIComponent(state.selectedStudentId));
      if (tab === "simulator") {
        var st = state.studentDetail.student;
        state.simResult = await apiRequest("/simulate", {
          method: "POST",
          body: JSON.stringify({
            student_id: st.student_id,
            sem1_approved: Number(st.sem1_approved),
            sem1_evaluations: Number(st.sem1_evaluations),
            units_skipped: Number(st.sem1_without_eval),
            tuition_up_to_date: st.tuition_fees_up_to_date === 1
          })
        });
      }
    } else if (tab === "model") {
      if (!state.overview) {
        state.overview = await apiRequest("/overview");
      }
    } else if (tab === "feedback") {
      var resFb = await Promise.all([
        apiRequest("/overview"),
        apiRequest("/impact"),
        apiRequest("/students?limit=500")
      ]);
      state.overview = resFb[0];
      state.impact = resFb[1];
      var allStudents = (resFb[2] && resFb[2].students) || [];
      var withHistory = allStudents.filter(function (s) {
        return Number(s.intervention_count || 0) > 0;
      });
      var recentOutIds = (state.overview.feedback_summary.recent_outcomes || []).map(function (o) {
        return o.student_id;
      });
      var idSet = {};
      withHistory.forEach(function (s) { idSet[s.student_id] = true; });
      recentOutIds.forEach(function (id) { idSet[id] = true; });
      var uniqueIds = Object.keys(idSet).slice(0, 20);
      var details = await Promise.all(
        uniqueIds.map(function (id) {
          return apiRequest("/students/" + encodeURIComponent(id)).catch(function () { return null; });
        })
      );
      var logs = [];
      details.forEach(function (det) {
        if (!det) return;
        var st = det.student;
        var latestOutcome = (det.outcomes && det.outcomes[0]) ? det.outcomes[0].outcome : "Pending";
        (det.interventions || []).forEach(function (iv) {
          logs.push({
            student_id: st.student_id,
            email: st.email || "—",
            action: iv.action,
            teacher_note: iv.teacher_note,
            created_at: iv.created_at,
            outcome: latestOutcome
          });
        });
      });
      logs.sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
      state.feedbackLogs = logs;
    }
  }

  function renderCurrentTab() {
    var leftEl = document.getElementById("left-page");
    var rightEl = document.getElementById("right-page");
    showGlobalError("");

    if (state.activeTab === "overview") renderOverview(leftEl, rightEl);
    else if (state.activeTab === "triage") renderTriage(leftEl, rightEl);
    else if (state.activeTab === "profile") renderProfile(leftEl, rightEl);
    else if (state.activeTab === "simulator") renderSimulator(leftEl, rightEl);
    else if (state.activeTab === "model") renderModelData(leftEl, rightEl);
    else if (state.activeTab === "feedback") renderFeedback(leftEl, rightEl);
  }

  async function switchTab(nextTab, opts) {
    if (VALID_TABS.indexOf(nextTab) === -1) nextTab = "overview";
    var options = opts || {};
    if (options.studentId) state.selectedStudentId = options.studentId;
    if (options.riskLevel !== undefined) {
      state.triage.riskLevel = options.riskLevel;
      state.triage.page = 1;
    }
    if (options.course !== undefined) {
      state.triage.course = options.course;
      state.triage.page = 1;
    }

    var spread = document.getElementById("book-spread");
    var sheen = document.getElementById("spine-sheen");
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    state.activeTab = nextTab;
    updateNavHighlight(nextTab);
    if (window.location.hash !== "#" + nextTab) {
      history.replaceState(null, "", "#" + nextTab);
    }

    if (!options.skipAnimation && !state.isTurning) {
      state.isTurning = true;
      spread.classList.remove("book-opening", "is-entering");
      spread.classList.add("is-leaving");
      if (!reduced && sheen) {
        sheen.classList.remove("is-turning");
        void sheen.offsetWidth;
        sheen.classList.add("is-turning");
      }
      await new Promise(function (r) { setTimeout(r, reduced ? 90 : 210); });
    }

    try {
      await ensureDataForTab(nextTab);
      renderCurrentTab();
    } catch (err) {
      showGlobalError(err.message);
    }

    if (!options.skipAnimation) {
      spread.classList.remove("is-leaving");
      spread.classList.add("is-entering");
      setTimeout(function () {
        spread.classList.remove("is-entering");
        if (sheen) sheen.classList.remove("is-turning");
        state.isTurning = false;
      }, reduced ? 180 : 490);
    }
  }

  /* ------------------------------------------------------------------------
     Tab 1: Overview (Executive Open-Book Spread)
     ------------------------------------------------------------------------ */

  function renderOverview(left, right) {
    var ov = state.overview;
    var hr = state.highRisk || { pending_count: ov.high_risk_count, total_high_risk: ov.high_risk_count };
    var mm = ov.model_metrics;
    var rf = mm.winner;
    var buckets = ov.risk_buckets;

    left.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio I · Executive Overview</p>' +
          '<h1 class="folio-title">Edupath — Spotting At-Risk Learners Before They Fall Behind</h1>' +
          '<p class="folio-subtitle">PS-EDU-03 Early-Warning System · After-Semester-1 retention analytics across learners, competencies, and programs.</p>' +
        '</div>' +
        '<span class="folio-badge">UCI #697 · ' + ov.total_students.toLocaleString() + ' Enrolled Scored · ' + Number(mm.train_records_known_outcomes).toLocaleString() + ' Known-Outcome Train</span>' +
      '</div>' +

      '<div class="kpi-pair">' +
        '<div class="ledger-card">' +
          '<span class="kpi-label">Currently Enrolled</span>' +
          '<div class="kpi-value-row"><span class="kpi-num">' + ov.total_students.toLocaleString() + '</span></div>' +
          '<span class="kpi-foot">across ' + ov.total_courses + ' programs</span>' +
        '</div>' +
        '<div id="ov-high-risk-card" class="ledger-card rule-crimson is-clickable" title="Click to inspect >70% risk queue">' +
          '<span class="kpi-label">High-Risk Flagged (&gt;70%)</span>' +
          '<div class="kpi-value-row">' +
            '<span class="kpi-num is-crimson">' + ov.high_risk_count.toLocaleString() + '</span>' +
            '<span class="pill pill-crimson">' + ov.high_risk_pct.toFixed(1) + '%</span>' +
          '</div>' +
          '<div class="kpi-value-row"><span class="pill pill-ochre">' + Number(hr.pending_count).toLocaleString() + ' Pending Action</span></div>' +
        '</div>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">Random Forest Performance (n = ' + mm.test_size + ' unseen test set)</h2>' +
            '<p class="card-sub">Tuned via 5-fold Stratified CV F2-Score (Random Forest: ' + Number(mm.best_cv_f2).toFixed(1) + '% CV F2 · ' + esc(mm.prediction_stage) + ').</p>' +
          '</div>' +
          '<span class="pill pill-emerald">Random Forest</span>' +
        '</div>' +
        '<div class="rf-bars-grid">' +
          [
            { label: "F2-Score", val: Number(rf.f2_score) },
            { label: "Recall", val: Number(rf.recall) },
            { label: "Precision", val: Number(rf.precision) },
            { label: "ROC-AUC", val: Number(rf.roc_auc) },
            { label: "Accuracy", val: Number(rf.accuracy) }
          ].map(function (m) {
            var h = Math.max(12, Math.round((m.val / 100) * 146));
            return (
              '<div class="rf-bar-col">' +
                '<span class="rf-bar-val">' + m.val.toFixed(1) + '</span>' +
                '<div class="rf-bar-fill" style="height:' + h + 'px;"></div>' +
                '<span class="rf-bar-label">' + esc(m.label) + '</span>' +
              '</div>'
            );
          }).join("") +
        '</div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio I — Left Page</span><span>Model: Random Forest (F2-Optimized)</span></div>';

    // Donut geometry (r = 58, C = 364.42)
    var C = 2 * Math.PI * 58;
    var high = buckets.High || { count: 0, pct: 0 };
    var med = buckets.Medium || { count: 0, pct: 0 };
    var low = buckets.Low || { count: 0, pct: 0 };
    var tot = ov.total_students || 1;
    var highLen = (high.count / tot) * C;
    var medLen = (med.count / tot) * C;
    var lowLen = (low.count / tot) * C;

    right.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio I · Cohort Segmentation</p>' +
          '<h2 class="folio-title">Validation &amp; Risk Distribution</h2>' +
          '<p class="folio-subtitle">Unseen test-set validation summary and current enrolled risk stratification.</p>' +
        '</div>' +
      '</div>' +

      '<div class="kpi-pair">' +
        '<div class="ledger-card">' +
          '<span class="kpi-label">F2-Score (CV Winner)</span>' +
          '<div class="kpi-value-row">' +
            '<span class="kpi-num is-emerald">' + Number(rf.f2_score).toFixed(1) + '%</span>' +
            '<span class="pill pill-emerald">' + Number(rf.recall).toFixed(1) + '% Recall</span>' +
          '</div>' +
          '<span class="kpi-foot">Random Forest · Test set n = ' + mm.test_size + '</span>' +
        '</div>' +
        '<div class="ledger-card">' +
          '<span class="kpi-label">ROC-AUC</span>' +
          '<div class="kpi-value-row"><span class="kpi-num">' + Number(rf.roc_auc).toFixed(1) + '%</span></div>' +
          '<span class="kpi-foot">' + Number(rf.accuracy).toFixed(1) + '% Accuracy · ' + esc(mm.prediction_stage) + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">Risk Distribution (' + ov.total_students.toLocaleString() + ' Learners)</h2>' +
            '<p class="card-sub">Enrolled learners stratified by predicted Semester-1 dropout probability.</p>' +
          '</div>' +
        '</div>' +
        '<div class="donut-wrap">' +
          '<div class="donut-box">' +
            '<svg viewBox="0 0 150 150" width="170" height="170" style="transform:rotate(-90deg);">' +
              '<circle cx="75" cy="75" r="58" fill="none" stroke="#EAE4D7" stroke-width="14"></circle>' +
              '<circle cx="75" cy="75" r="58" fill="none" stroke="#1F8A65" stroke-width="14" stroke-dasharray="' + lowLen.toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="0"></circle>' +
              '<circle cx="75" cy="75" r="58" fill="none" stroke="#C58B2A" stroke-width="14" stroke-dasharray="' + medLen.toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="' + (-lowLen).toFixed(2) + '"></circle>' +
              '<circle cx="75" cy="75" r="58" fill="none" stroke="#B83A3A" stroke-width="14" stroke-dasharray="' + highLen.toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="' + (-(lowLen + medLen)).toFixed(2) + '"></circle>' +
            '</svg>' +
            '<div class="donut-center">' +
              '<span class="kpi-num" style="font-size:26px;">' + ov.total_students.toLocaleString() + '</span>' +
              '<span class="kpi-foot">Learners</span>' +
            '</div>' +
          '</div>' +
          '<div class="donut-legend">' +
            '<div class="legend-row"><span><span class="legend-dot" style="background:#B83A3A;"></span><strong>High Risk</strong></span><span class="mono">' + high.count.toLocaleString() + ' (' + high.pct.toFixed(1) + '%)</span></div>' +
            '<div class="legend-row"><span><span class="legend-dot" style="background:#C58B2A;"></span><strong>Medium Risk</strong></span><span class="mono">' + med.count.toLocaleString() + ' (' + med.pct.toFixed(1) + '%)</span></div>' +
            '<div class="legend-row"><span><span class="legend-dot" style="background:#1F8A65;"></span><strong>Low Risk</strong></span><span class="mono">' + low.count.toLocaleString() + ' (' + low.pct.toFixed(1) + '%)</span></div>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex; gap:10px; flex-wrap:wrap; padding-top:8px; border-top:1px solid var(--border-ledger);">' +
          '<button type="button" id="ov-open-triage" class="btn btn-obsidian">Inspect &gt;70% High-Risk Queue</button>' +
          '<button type="button" id="ov-open-model" class="btn btn-outline">View 17 Programs &amp; Transparency</button>' +
        '</div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio I — Right Page</span><span>Zero 2nd-Semester Leakage</span></div>';

    document.getElementById("ov-high-risk-card").addEventListener("click", function () {
      switchTab("triage", { riskLevel: "High" });
    });
    document.getElementById("ov-open-triage").addEventListener("click", function () {
      switchTab("triage", { riskLevel: "High" });
    });
    document.getElementById("ov-open-model").addEventListener("click", function () {
      switchTab("model");
    });
  }

  /* ------------------------------------------------------------------------
     Tab 2: Student Triage (Early-Warning Queue & Bulk Email Alerting)
     ------------------------------------------------------------------------ */

  function renderTriage(left, right) {
    var data = state.triageData;
    var hr = state.highRisk || { total_high_risk: 0, pending_count: 0, reviewed_count: 0 };
    var courses = data.courses || [];
    var rows = data.students || [];

    var riskOptions = [
      { label: "All", val: "" },
      { label: "High (>70%)", val: "High" },
      { label: "Medium", val: "Medium" },
      { label: "Low", val: "Low" }
    ];

    left.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio II · Early-Warning Triage</p>' +
          '<h1 class="folio-title">Priority Alert &amp; Queue Controls</h1>' +
          '<p class="folio-subtitle">Filter enrolled learners ranked by Random Forest dropout probability and SHAP risk drivers.</p>' +
        '</div>' +
      '</div>' +

      '<div class="priority-banner">' +
        '<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">' +
          '<div>' +
            '<strong style="color:var(--crimson-high); font-size:14px;">High-Risk Priority Alert (&gt;70%): ' + Number(hr.total_high_risk).toLocaleString() + ' students require immediate advisor follow-up</strong>' +
            '<p style="margin:4px 0 0; font-size:12.5px; color:var(--ink-charcoal);">' + Number(hr.pending_count).toLocaleString() + ' Pending Action · ' + Number(hr.reviewed_count).toLocaleString() + ' Reviewed</p>' +
          '</div>' +
          '<button type="button" id="tr-bulk-btn" class="btn btn-obsidian">Send Auto-Alerts (&gt;70%)</button>' +
        '</div>' +
        '<div id="tr-bulk-toast" class="toast-msg" hidden></div>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<h2 class="card-title">Risk Tier Filter</h2>' +
        '<div class="filter-pills">' +
          riskOptions.map(function (o) {
            var active = state.triage.riskLevel === o.val ? " is-active" : "";
            return '<button type="button" class="filter-pill' + active + '" data-risk="' + esc(o.val) + '">' + esc(o.label) + '</button>';
          }).join("") +
        '</div>' +

        '<div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:4px;">' +
          '<div>' +
            '<label for="tr-course-select" class="kpi-label" style="display:block; margin-bottom:5px;">Program (17)</label>' +
            '<select id="tr-course-select" class="ledger-select">' +
              '<option value="">All 17 Programs</option>' +
              courses.map(function (c) {
                var sel = state.triage.course === c.course_name ? " selected" : "";
                return '<option value="' + esc(c.course_name) + '"' + sel + '>' + esc(c.course_name) + ' (' + c.student_count + ')</option>';
              }).join("") +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label for="tr-sort-select" class="kpi-label" style="display:block; margin-bottom:5px;">Sort Queue</label>' +
            '<select id="tr-sort-select" class="ledger-select">' +
              '<option value="risk_probability_pct:desc"' + (state.triage.sortBy === "risk_probability_pct" && state.triage.sortDir === "desc" ? " selected" : "") + '>Risk % (High → Low)</option>' +
              '<option value="risk_probability_pct:asc"' + (state.triage.sortBy === "risk_probability_pct" && state.triage.sortDir === "asc" ? " selected" : "") + '>Risk % (Low → High)</option>' +
              '<option value="pass_rate_sem1:asc"' + (state.triage.sortBy === "pass_rate_sem1" ? " selected" : "") + '>Sem 1 Pass Rate (Low → High)</option>' +
              '<option value="student_id:asc"' + (state.triage.sortBy === "student_id" ? " selected" : "") + '>Student ID (A → Z)</option>' +
            '</select>' +
          '</div>' +
        '</div>' +

        '<div style="display:flex; justify-content:space-between; align-items:center; padding-top:8px; border-top:1px solid var(--border-ledger);">' +
          '<span class="kpi-foot">Matching Records: <strong class="mono">' + Number(data.total).toLocaleString() + '</strong></span>' +
          '<button type="button" id="tr-reset-btn" class="btn btn-outline">Clear Filters</button>' +
        '</div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio II — Left Page</span><span>Showing ' + rows.length + ' of ' + data.total + '</span></div>';

    right.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio II · Interactive Ledger</p>' +
          '<h2 class="folio-title">Enrolled Student Triage Queue</h2>' +
          '<p class="folio-subtitle">Select any learner to inspect live SHAP contributions and dispatch Gmail SMTP alerts.</p>' +
        '</div>' +
        '<span class="pill pill-neutral">Page ' + data.page + ' / ' + data.total_pages + '</span>' +
      '</div>' +

      '<div class="table-wrap">' +
        '<table class="ledger-table">' +
          '<thead><tr>' +
            '<th>Student ID</th>' +
            '<th>Program / Course</th>' +
            '<th>Risk %</th>' +
            '<th>Tier</th>' +
            '<th>Top SHAP Driver</th>' +
            '<th>Email Status</th>' +
            '<th>Action Status</th>' +
            '<th></th>' +
          '</tr></thead>' +
          '<tbody>' +
            (rows.length === 0
              ? '<tr><td colspan="8" style="text-align:center; padding:26px; color:var(--ink-muted);">No students match the selected filters.</td></tr>'
              : rows.map(function (s) {
                  var emailStr = s.email ? esc(s.email) : '<span style="color:var(--ink-muted);">Not linked</span>';
                  var isRev = s.intervention_status === "Reviewed";
                  var actBadge = isRev
                    ? '<span class="pill pill-emerald">Alert Sent / Reviewed</span>'
                    : '<span class="pill pill-ochre">Pending</span>';
                  return (
                    '<tr>' +
                      '<td class="mono">' + esc(s.student_id) + '</td>' +
                      '<td>' + esc(s.course_name) + '</td>' +
                      '<td class="mono" style="font-weight:700;">' + Number(s.risk_probability_pct).toFixed(1) + '%</td>' +
                      '<td><span class="' + tierPillClass(s.risk_level) + '">' + esc(s.risk_level) + '</span></td>' +
                      '<td style="max-width:150px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="' + esc(s.top_shap_driver) + '">' + esc(s.top_shap_driver) + '</td>' +
                      '<td class="mono" style="font-size:11px;">' + emailStr + '</td>' +
                      '<td>' + actBadge + '</td>' +
                      '<td><button type="button" class="btn btn-outline tr-inspect-btn" data-sid="' + esc(s.student_id) + '" style="padding:4px 10px;">Inspect</button></td>' +
                    '</tr>'
                  );
                }).join("")
            ) +
          '</tbody>' +
        '</table>' +
      '</div>' +

      '<div style="display:flex; justify-content:space-between; align-items:center;">' +
        '<button type="button" id="tr-prev-btn" class="btn btn-outline"' + (data.page <= 1 ? " disabled" : "") + '>← Previous Page</button>' +
        '<span class="kpi-foot mono">Page ' + data.page + ' of ' + data.total_pages + '</span>' +
        '<button type="button" id="tr-next-btn" class="btn btn-outline"' + (data.page >= data.total_pages ? " disabled" : "") + '>Next Page →</button>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio II — Right Page</span><span>Sorted by ' + esc(state.triage.sortBy) + '</span></div>';

    // Bind events
    left.querySelectorAll(".filter-pill").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.triage.riskLevel = btn.getAttribute("data-risk");
        state.triage.page = 1;
        switchTab("triage", { skipAnimation: true });
      });
    });

    document.getElementById("tr-course-select").addEventListener("change", function (e) {
      state.triage.course = e.target.value;
      state.triage.page = 1;
      switchTab("triage", { skipAnimation: true });
    });

    document.getElementById("tr-sort-select").addEventListener("change", function (e) {
      var parts = e.target.value.split(":");
      state.triage.sortBy = parts[0];
      state.triage.sortDir = parts[1] || "desc";
      state.triage.page = 1;
      switchTab("triage", { skipAnimation: true });
    });

    document.getElementById("tr-reset-btn").addEventListener("click", function () {
      state.triage.riskLevel = "";
      state.triage.course = "";
      state.triage.search = "";
      var gSearch = document.getElementById("global-search-input");
      if (gSearch) gSearch.value = "";
      state.triage.page = 1;
      switchTab("triage", { skipAnimation: true });
    });

    document.getElementById("tr-bulk-btn").addEventListener("click", async function () {
      var btn = document.getElementById("tr-bulk-btn");
      var toast = document.getElementById("tr-bulk-toast");
      btn.disabled = true;
      toast.hidden = true;
      showGlobalError("");
      try {
        var res = await apiRequest("/alerts/trigger-bulk-high-risk", { method: "POST", body: "{}" });
        var ids = (res.results || []).map(function (r) { return r.student_id; }).join(", ");
        await ensureDataForTab("triage");
        renderTriage(left, right);
        var freshToast = document.getElementById("tr-bulk-toast");
        freshToast.textContent =
          "Sent " + res.sent_count + " real alert email" + (res.sent_count === 1 ? "" : "s") +
          (ids ? " (" + ids + ")" : "") + ". " +
          res.skipped_no_email + " remaining >70% students have no linked email in demo DB.";
        freshToast.hidden = false;
      } catch (err) {
        showGlobalError(err.message);
        btn.disabled = false;
      }
    });

    right.querySelectorAll(".tr-inspect-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab("profile", { studentId: btn.getAttribute("data-sid") });
      });
    });

    document.getElementById("tr-prev-btn").addEventListener("click", function () {
      if (state.triage.page > 1) {
        state.triage.page -= 1;
        switchTab("triage", { skipAnimation: true });
      }
    });

    document.getElementById("tr-next-btn").addEventListener("click", function () {
      if (state.triage.page < data.total_pages) {
        state.triage.page += 1;
        switchTab("triage", { skipAnimation: true });
      }
    });
  }

  /* ------------------------------------------------------------------------
     Tab 3: Student Profile (Explainable AI & Live Email Dispatch)
     ------------------------------------------------------------------------ */

  function renderProfile(left, right) {
    var det = state.studentDetail;
    var s = det.student;
    var pct = Number(s.risk_probability_pct);
    var arcLen = (pct / 100) * 219.91;
    var shapList = (det.shap_values || []).slice(0, 8);
    var maxAbs = shapList.reduce(function (m, x) { return Math.max(m, Math.abs(Number(x.shap_value))); }, 0.01);
    var interventions = det.interventions || [];

    left.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio III · Student Risk Dossier</p>' +
          '<h1 class="folio-title">' + esc(s.student_id) + ' · ' + esc(s.course_name) + '</h1>' +
          '<p class="folio-subtitle">Switch to any enrolled learner (try <span class="mono">EDU-0001</span> or <span class="mono">EDU-0002</span>).</p>' +
        '</div>' +
        '<span class="' + tierPillClass(s.risk_level) + '">' + esc(s.risk_level) + ' Risk</span>' +
      '</div>' +

      '<form id="pf-jump-form" style="display:flex; gap:8px;">' +
        '<input id="pf-jump-input" class="ledger-input mono" value="' + esc(s.student_id) + '" placeholder="EDU-0001" style="max-width:160px;">' +
        '<button type="submit" class="btn btn-outline">Load Student</button>' +
        '<button type="button" id="pf-to-sim-btn" class="btn btn-obsidian" style="margin-left:auto;">Open in Simulator</button>' +
      '</form>' +

      '<div class="ledger-card ' + (s.risk_level === "High" ? "rule-crimson" : s.risk_level === "Medium" ? "rule-ochre" : "") + '">' +
        '<div style="display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap;">' +
          '<div style="display:flex; flex-direction:column; align-items:center;">' +
            '<svg viewBox="0 0 180 100" width="160" height="88">' +
              '<path d="M 20 90 A 70 70 0 0 1 160 90" fill="none" stroke="#DFD9CC" stroke-width="14" stroke-linecap="round"></path>' +
              '<path d="M 20 90 A 70 70 0 0 1 160 90" fill="none" stroke="' + tierColor(s.risk_level) + '" stroke-width="14" stroke-linecap="round" stroke-dasharray="' + arcLen.toFixed(1) + ' 219.91"></path>' +
            '</svg>' +
            '<span class="kpi-num" style="margin-top:-24px; color:' + tierColor(s.risk_level) + ';">' + pct.toFixed(1) + '%</span>' +
            '<span class="kpi-foot">Predicted Dropout Probability</span>' +
          '</div>' +
          '<div style="flex:1; min-width:190px; display:flex; flex-direction:column; gap:7px; font-size:13px;">' +
            (pct > 70 ? '<span class="pill pill-crimson" style="align-self:flex-start;">PRIORITY INTERVENTION (&gt;70% RISK)</span>' : '') +
            '<div><strong>Program:</strong> ' + esc(s.course_name) + '</div>' +
            '<div><strong>Linked Email:</strong> <span class="mono">' + (s.email ? esc(s.email) : "Not linked") + '</span></div>' +
            '<div><strong>Sem-1 Approved:</strong> <span class="mono">' + s.sem1_approved + ' / ' + s.sem1_enrolled + '</span> (' + Number(s.pass_rate_sem1_pct).toFixed(1) + '%)</div>' +
            '<div><strong>Tuition:</strong> ' + esc(s.tuition_status) + ' · <strong>Scholarship:</strong> ' + esc(s.scholarship_status) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<h2 class="card-title">Live Email Dispatch &amp; Human-in-the-Loop Gate</h2>' +
        '<div style="display:grid; grid-template-columns:1fr auto; gap:8px; align-items:end;">' +
          '<div>' +
            '<label for="pf-email-input" class="kpi-label" style="display:block; margin-bottom:4px;">Recipient Email</label>' +
            '<input id="pf-email-input" type="email" class="ledger-input mono" value="' + esc(s.email || "") + '" placeholder="Enter recipient email...">' +
          '</div>' +
          '<button type="button" id="pf-send-email-btn" class="btn btn-emerald">Send Alert Email</button>' +
        '</div>' +
        '<div>' +
          '<label for="pf-note-input" class="kpi-label" style="display:block; margin-bottom:4px;">Advisor Intervention Note</label>' +
          '<textarea id="pf-note-input" rows="2" class="ledger-textarea" placeholder="Add advisor outreach note..."></textarea>' +
        '</div>' +
        '<div style="display:flex; gap:10px; flex-wrap:wrap;">' +
          '<button type="button" id="pf-approve-btn" class="btn btn-obsidian">Approve Intervention</button>' +
          '<button type="button" id="pf-followup-btn" class="btn btn-outline">Flag for Follow-Up</button>' +
        '</div>' +
        '<div id="pf-toast" class="toast-msg" hidden></div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio III — Left Page</span><span>Stage: ' + esc(det.prediction_stage) + '</span></div>';

    right.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio III · Explainable AI &amp; Audit</p>' +
          '<h2 class="folio-title">Per-Student SHAP Breakdown &amp; Activity Log</h2>' +
          '<p class="folio-subtitle">Crimson bars increase dropout risk; emerald bars act as protective retention factors (base rate ' + Number(det.base_rate_pct).toFixed(1) + '%).</p>' +
        '</div>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<h3 class="card-title">Top 8 Live SHAP Contributions</h3>' +
        '<div class="shap-list">' +
          shapList.map(function (item) {
            var v = Number(item.shap_value);
            var w = Math.max(5, Math.min(96, Math.round((Math.abs(v) / maxAbs) * 92)));
            var up = v >= 0;
            return (
              '<div class="shap-row">' +
                '<span class="shap-label" title="' + esc(item.display) + '">' + esc(item.display) + '</span>' +
                '<div class="shap-track">' +
                  '<div class="shap-half left">' + (up ? '' : '<div class="shap-bar down" style="width:' + w + '%;"></div>') + '</div>' +
                  '<div class="shap-axis"></div>' +
                  '<div class="shap-half right">' + (up ? '<div class="shap-bar up" style="width:' + w + '%;"></div>' : '') + '</div>' +
                '</div>' +
                '<span class="mono" style="text-align:right; color:' + (up ? "var(--crimson-high)" : "var(--emerald-primary)") + ';">' + (up ? "+" : "") + v.toFixed(3) + '</span>' +
              '</div>'
            );
          }).join("") +
        '</div>' +
      '</div>' +

      '<div class="ledger-card" style="flex:1;">' +
        '<div class="card-head">' +
          '<h3 class="card-title">SQLite Activity Log (<span class="mono">edupath.db</span>)</h3>' +
          '<span class="pill pill-neutral">' + interventions.length + ' entries</span>' +
        '</div>' +
        '<div class="table-wrap">' +
          '<table class="ledger-table">' +
            '<thead><tr><th>Action</th><th>Advisor / System</th><th>Note</th><th>Timestamp</th></tr></thead>' +
            '<tbody>' +
              (interventions.length === 0
                ? '<tr><td colspan="4" style="text-align:center; color:var(--ink-muted); padding:18px;">No interventions or email alerts logged yet for ' + esc(s.student_id) + '.</td></tr>'
                : interventions.map(function (iv) {
                    var cls = iv.action === "Approved" ? "pill-emerald" : iv.action.indexOf("Email") !== -1 ? "pill-crimson" : "pill-ochre";
                    return (
                      '<tr>' +
                        '<td><span class="pill ' + cls + '">' + esc(iv.action) + '</span></td>' +
                        '<td>' + esc(iv.teacher_name) + '</td>' +
                        '<td>' + esc(iv.teacher_note) + '</td>' +
                        '<td class="mono" style="white-space:nowrap;">' + esc(fmtTime(iv.created_at)) + '</td>' +
                      '</tr>'
                    );
                  }).join("")
              ) +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio III — Right Page</span><span>Live TreeExplainer Attributions</span></div>';

    // Wire Profile Controls
    document.getElementById("pf-jump-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var sid = document.getElementById("pf-jump-input").value.trim().toUpperCase();
      if (sid) switchTab("profile", { studentId: sid, skipAnimation: true });
    });

    document.getElementById("pf-to-sim-btn").addEventListener("click", function () {
      switchTab("simulator", { studentId: s.student_id });
    });

    document.getElementById("pf-send-email-btn").addEventListener("click", async function () {
      var btn = document.getElementById("pf-send-email-btn");
      var emailVal = document.getElementById("pf-email-input").value.trim();
      btn.disabled = true;
      showGlobalError("");
      try {
        var saved = await apiRequest("/alerts/trigger", {
          method: "POST",
          body: JSON.stringify({ student_id: s.student_id, recipient_email: emailVal || null, channel: "Email" })
        });
        await ensureDataForTab("profile");
        renderProfile(left, right);
        var toast = document.getElementById("pf-toast");
        toast.textContent = "Real email sent to " + (saved.recipient_email || emailVal) + " & logged in edupath.db";
        toast.hidden = false;
      } catch (err) {
        showGlobalError(err.message);
        btn.disabled = false;
      }
    });

    async function saveGate(action) {
      var noteVal = document.getElementById("pf-note-input").value.trim();
      showGlobalError("");
      try {
        await apiRequest("/interventions", {
          method: "POST",
          body: JSON.stringify({ student_id: s.student_id, action: action, teacher_note: noteVal, teacher_name: "Prof. Advisor" })
        });
        await ensureDataForTab("profile");
        renderProfile(left, right);
        var toast = document.getElementById("pf-toast");
        toast.textContent = action + " saved to SQLite Activity Log.";
        toast.hidden = false;
      } catch (err) {
        showGlobalError(err.message);
      }
    }

    document.getElementById("pf-approve-btn").addEventListener("click", function () { saveGate("Approved"); });
    document.getElementById("pf-followup-btn").addEventListener("click", function () { saveGate("Follow-Up"); });
  }

  /* ------------------------------------------------------------------------
     Tab 4: Simulator (Interactive What-If Sandbox)
     ------------------------------------------------------------------------ */

  function renderSimulator(left, right) {
    var s = state.studentDetail.student;
    var sim = state.simResult;
    var maxUnits = Number(s.sem1_enrolled) > 0 ? Number(s.sem1_enrolled) : 6;
    var maxEvals = Math.max(Number(s.sem1_evaluations) || 0, maxUnits * 2, 12);

    left.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio IV · Counterfactual Sandbox</p>' +
          '<h1 class="folio-title">What-If Intervention Simulator</h1>' +
          '<p class="folio-subtitle">Adjust Semester-1 signals for <span class="mono">' + esc(s.student_id) + '</span> (' + esc(s.course_name) + ') to compute live Random Forest risk.</p>' +
        '</div>' +
        '<button type="button" id="sim-reset-btn" class="btn btn-outline">Reset</button>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<div class="slider-row">' +
          '<div class="slider-head"><label for="sim-approved">Sem 1 Approved Units</label><span id="sim-approved-val" class="mono" style="color:var(--emerald-primary);">' + s.sem1_approved + ' / ' + maxUnits + '</span></div>' +
          '<input id="sim-approved" class="ledger-range" type="range" min="0" max="' + maxUnits + '" step="1" value="' + s.sem1_approved + '">' +
        '</div>' +

        '<div class="slider-row">' +
          '<div class="slider-head"><label for="sim-evals">Sem 1 Evaluated Units</label><span id="sim-evals-val" class="mono" style="color:var(--emerald-primary);">' + s.sem1_evaluations + '</span></div>' +
          '<input id="sim-evals" class="ledger-range" type="range" min="0" max="' + maxEvals + '" step="1" value="' + s.sem1_evaluations + '">' +
        '</div>' +

        '<div class="slider-row">' +
          '<div class="slider-head"><label for="sim-skipped">Sem 1 Skipped Units (No Eval)</label><span id="sim-skipped-val" class="mono" style="color:var(--emerald-primary);">' + s.sem1_without_eval + '</span></div>' +
          '<input id="sim-skipped" class="ledger-range" type="range" min="0" max="' + maxUnits + '" step="1" value="' + s.sem1_without_eval + '">' +
        '</div>' +

        '<label style="display:flex; align-items:center; justify-content:space-between; padding:10px 12px; border:1px solid var(--border-ledger); border-radius:4px; background:#FFF; cursor:pointer;">' +
          '<span><strong>Tuition Fees Up to Date</strong><br><span class="kpi-foot">Baseline: ' + esc(s.tuition_status) + '</span></span>' +
          '<input id="sim-tuition" type="checkbox"' + (s.tuition_fees_up_to_date === 1 ? " checked" : "") + ' style="width:18px; height:18px; accent-color:var(--emerald-primary);">' +
        '</label>' +

        '<div style="display:flex; gap:10px; flex-wrap:wrap; padding-top:4px;">' +
          '<span class="pill pill-neutral">Sem 1 Avg Grade: ' + Number(s.sem1_grade).toFixed(1) + ' / 20</span>' +
          '<span class="pill pill-neutral">Scholarship Holder: ' + esc(s.scholarship_status) + '</span>' +
          '<span class="pill pill-neutral">Debtor: ' + (s.debtor === 1 ? "Yes" : "No") + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio IV — Left Page</span><span>5 Engineered Sem-1 Features</span></div>';

    right.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio IV · Simulated Outcome</p>' +
          '<h2 class="folio-title">Live Prediction Delta</h2>' +
          '<p class="folio-subtitle">Side-by-side Random Forest probability comparison.</p>' +
        '</div>' +
        '<span id="sim-delta-badge" class="pill pill-emerald">0.0% Baseline</span>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<div style="display:grid; grid-template-columns:1fr 1fr; gap:24px; align-items:end; height:210px; padding:10px 20px; border-bottom:1px solid var(--border-ledger);">' +
          '<div style="display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%; gap:6px;">' +
            '<span id="sim-curr-txt" class="kpi-num" style="font-size:24px;">--%</span>' +
            '<div id="sim-curr-bar" style="width:76px; height:20px; border-radius:4px 4px 0 0;"></div>' +
            '<span class="kpi-label">Current Risk</span>' +
          '</div>' +
          '<div style="display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%; gap:6px;">' +
            '<span id="sim-new-txt" class="kpi-num" style="font-size:24px;">--%</span>' +
            '<div id="sim-new-bar" style="width:76px; height:20px; border-radius:4px 4px 0 0; transition:height 220ms var(--ease-book);"></div>' +
            '<span class="kpi-label">Simulated Risk</span>' +
          '</div>' +
        '</div>' +

        '<p id="sim-insight-txt" style="margin:0; font-size:13px; color:var(--ink-charcoal);">--</p>' +
        '<div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">' +
          '<button type="button" id="sim-recommend-btn" class="btn btn-emerald">Recommend This Plan</button>' +
          '<span id="sim-recommend-toast" class="toast-msg" hidden></span>' +
        '</div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio IV — Right Page</span><span>Live /api/simulate</span></div>';

    function paintSim(res) {
      state.simResult = res;
      var curr = Number(res.current_risk_pct);
      var next = Number(res.simulated_risk_pct);
      var delta = Number(res.delta_pct);

      var currTxt = document.getElementById("sim-curr-txt");
      var currBar = document.getElementById("sim-curr-bar");
      currTxt.textContent = curr.toFixed(1) + "%";
      currTxt.style.color = tierColor(res.current_risk_level);
      currBar.style.background = tierColor(res.current_risk_level);
      currBar.style.height = Math.max(10, Math.round((curr / 100) * 140)) + "px";

      var newTxt = document.getElementById("sim-new-txt");
      var newBar = document.getElementById("sim-new-bar");
      newTxt.textContent = next.toFixed(1) + "%";
      newTxt.style.color = tierColor(res.simulated_risk_level);
      newBar.style.background = tierColor(res.simulated_risk_level);
      newBar.style.height = Math.max(10, Math.round((next / 100) * 140)) + "px";

      var badge = document.getElementById("sim-delta-badge");
      if (delta < -0.05) {
        badge.className = "pill pill-emerald";
        badge.textContent = delta.toFixed(1) + "% Risk Reduction";
      } else if (delta > 0.05) {
        badge.className = "pill pill-crimson";
        badge.textContent = "+" + delta.toFixed(1) + "% Risk Increase";
      } else {
        badge.className = "pill pill-neutral";
        badge.textContent = "0.0% Baseline";
      }
      document.getElementById("sim-insight-txt").textContent = res.insight;
    }

    paintSim(sim);

    var appEl = document.getElementById("sim-approved");
    var evEl = document.getElementById("sim-evals");
    var skEl = document.getElementById("sim-skipped");
    var tuiEl = document.getElementById("sim-tuition");

    var runSim = debounce(async function () {
      try {
        var res = await apiRequest("/simulate", {
          method: "POST",
          body: JSON.stringify({
            student_id: s.student_id,
            sem1_approved: parseInt(appEl.value, 10),
            sem1_evaluations: parseInt(evEl.value, 10),
            units_skipped: parseInt(skEl.value, 10),
            tuition_up_to_date: tuiEl.checked
          })
        });
        paintSim(res);
      } catch (err) {
        showGlobalError(err.message);
      }
    }, 180);

    function onSlide() {
      document.getElementById("sim-approved-val").textContent = appEl.value + " / " + maxUnits;
      document.getElementById("sim-evals-val").textContent = evEl.value;
      document.getElementById("sim-skipped-val").textContent = skEl.value;
      runSim();
    }

    [appEl, evEl, skEl, tuiEl].forEach(function (el) {
      el.addEventListener("input", onSlide);
      el.addEventListener("change", onSlide);
    });

    document.getElementById("sim-reset-btn").addEventListener("click", function () {
      appEl.value = String(s.sem1_approved);
      evEl.value = String(s.sem1_evaluations);
      skEl.value = String(s.sem1_without_eval);
      tuiEl.checked = s.tuition_fees_up_to_date === 1;
      onSlide();
    });

    document.getElementById("sim-recommend-btn").addEventListener("click", async function () {
      var note = "Recommended counterfactual recovery plan: target " + appEl.value + " Sem-1 approved units, " +
        evEl.value + " evaluations, " + (tuiEl.checked ? "tuition up-to-date" : "tuition review") +
        " (simulated risk " + state.simResult.simulated_risk_pct.toFixed(1) + "%).";
      try {
        await apiRequest("/interventions", {
          method: "POST",
          body: JSON.stringify({ student_id: s.student_id, action: "Approved", teacher_note: note, teacher_name: "Prof. Advisor" })
        });
        var t = document.getElementById("sim-recommend-toast");
        t.textContent = "Recommended plan saved to SQLite Activity Log for " + s.student_id + ".";
        t.hidden = false;
      } catch (err) {
        showGlobalError(err.message);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Tab 5: Model & Data (Transparency & 17-Program Rollup)
     ------------------------------------------------------------------------ */

  function renderModelData(left, right) {
    var ov = state.overview;
    var mm = ov.model_metrics;
    var rf = mm.winner;
    var dm = ov.data_minimization;
    var courses = ov.course_averages || [];
    var shapTop = ov.global_shap_top8 || [];
    var maxShap = shapTop.reduce(function (m, x) { return Math.max(m, Number(x.mean_abs_shap)); }, 0.01);

    left.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio V · Program &amp; Competency Rollup</p>' +
          '<h1 class="folio-title">All 17 Academic Programs</h1>' +
          '<p class="folio-subtitle">UCI #697 contains no geographic/regional columns; EduPath prioritizes privacy-safe learners, programs, and competencies.</p>' +
        '</div>' +
      '</div>' +

      '<div class="table-wrap">' +
        '<table class="ledger-table">' +
          '<thead><tr><th>Program / Course</th><th>Enrolled</th><th>Avg Risk %</th><th>High-Risk (&gt;70%)</th><th></th></tr></thead>' +
          '<tbody>' +
            courses.map(function (c) {
              var avg = Number(c.avg_risk_pct);
              var cls = avg >= 40 ? "pill-crimson" : avg >= 25 ? "pill-ochre" : "pill-emerald";
              return (
                '<tr>' +
                  '<td><strong>' + esc(c.course_name) + '</strong></td>' +
                  '<td class="mono">' + Number(c.student_count).toLocaleString() + '</td>' +
                  '<td><span class="pill ' + cls + '">' + avg.toFixed(1) + '%</span></td>' +
                  '<td class="mono">' + Number(c.high_risk_count).toLocaleString() + '</td>' +
                  '<td><button type="button" class="btn btn-outline md-course-btn" data-course="' + esc(c.course_name) + '" style="padding:3px 9px;">Triage</button></td>' +
                '</tr>'
              );
            }).join("") +
          '</tbody>' +
        '</table>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio V — Left Page</span><span>17 Degree Programs</span></div>';

    right.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio V · Pipeline Transparency</p>' +
          '<h2 class="folio-title">Random Forest Governance &amp; Metrics</h2>' +
          '<p class="folio-subtitle">Leak-free After-Semester-1 features tuned via 5-fold Stratified CV optimizing F2-score.</p>' +
        '</div>' +
      '</div>' +

      '<div class="kpi-pair">' +
        '<div class="ledger-card">' +
          '<span class="kpi-label">Kept Features (Sem-1 Only)</span>' +
          '<span class="kpi-num is-emerald">' + dm.kept_total + '</span>' +
          '<span class="kpi-foot">' + dm.kept_raw_features + ' raw + ' + dm.engineered_features + ' engineered</span>' +
        '</div>' +
        '<div class="ledger-card rule-ochre">' +
          '<span class="kpi-label">Dropped (Sem-2 &amp; Sensitive)</span>' +
          '<span class="kpi-num">' + dm.removed_count + '</span>' +
          '<span class="kpi-foot">Zero 2nd-sem leakage or demographic bias</span>' +
        '</div>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<h3 class="card-title">Final Random Forest Unseen Test Metrics (n = ' + mm.test_size + ')</h3>' +
        '<div style="display:flex; gap:8px; flex-wrap:wrap;">' +
          '<span class="pill pill-emerald">' + Number(rf.accuracy).toFixed(1) + '% Accuracy</span>' +
          '<span class="pill pill-emerald">' + Number(rf.roc_auc).toFixed(1) + '% ROC-AUC</span>' +
          '<span class="pill pill-emerald">' + Number(rf.recall).toFixed(1) + '% Recall</span>' +
          '<span class="pill pill-emerald">' + Number(rf.precision).toFixed(1) + '% Precision</span>' +
          '<span class="pill pill-emerald">' + Number(rf.f2_score).toFixed(1) + '% F2</span>' +
        '</div>' +
        '<p class="kpi-foot" style="margin:0;"><strong>Engineered Signals:</strong> ' + esc((dm.engineered_feature_names || []).join(", ")) + '</p>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<h3 class="card-title">Global Top 8 SHAP Drivers</h3>' +
        '<div style="display:flex; flex-direction:column; gap:8px;">' +
          shapTop.map(function (item) {
            var w = Math.max(6, Math.round((Number(item.mean_abs_shap) / maxShap) * 100));
            return (
              '<div style="display:grid; grid-template-columns:150px 1fr 52px; align-items:center; gap:8px; font-size:12px;">' +
                '<span class="mono" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + esc(item.label) + '</span>' +
                '<div style="height:10px; background:rgba(28,31,29,0.08); border-radius:3px; overflow:hidden;"><div style="width:' + w + '%; height:100%; background:var(--emerald-primary);"></div></div>' +
                '<span class="mono" style="text-align:right;">' + Number(item.mean_abs_shap).toFixed(3) + '</span>' +
              '</div>'
            );
          }).join("") +
        '</div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio V — Right Page</span><span>5-Fold Stratified CV (F2)</span></div>';

    left.querySelectorAll(".md-course-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab("triage", { course: btn.getAttribute("data-course"), riskLevel: "" });
      });
    });
  }

  /* ------------------------------------------------------------------------
     Tab 6: Feedback Loop (Intervention Impact & Audit Trail)
     ------------------------------------------------------------------------ */

  function renderFeedback(left, right) {
    var imp = state.impact;
    var logs = state.feedbackLogs || [];

    left.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio VI · Retention Funnel</p>' +
          '<h1 class="folio-title">Intervention Impact &amp; Tracking</h1>' +
          '<p class="folio-subtitle">Monitor advisor actions and post-intervention retention outcomes over time.</p>' +
        '</div>' +
        '<span class="pill pill-emerald">' + Number(imp.retention_rate_pct).toFixed(1) + '% Retained</span>' +
      '</div>' +

      '<div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px;">' +
        '<div class="ledger-card rule-crimson" style="padding:14px;">' +
          '<span class="kpi-label">Flagged (&gt;70%)</span>' +
          '<span class="kpi-num is-crimson" style="font-size:26px;">' + Number(imp.total_flagged).toLocaleString() + '</span>' +
        '</div>' +
        '<div class="ledger-card" style="padding:14px;">' +
          '<span class="kpi-label">Advisor Approved</span>' +
          '<span class="kpi-num" style="font-size:26px;">' + Number(imp.interventions_approved).toLocaleString() + '</span>' +
        '</div>' +
        '<div class="ledger-card" style="padding:14px;">' +
          '<span class="kpi-label">Retained / Resolved</span>' +
          '<span class="kpi-num is-emerald" style="font-size:26px;">' + Number(imp.outcomes_retained).toLocaleString() + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="ledger-card">' +
        '<h2 class="card-title">Log Post-Intervention Outcome</h2>' +
        '<form id="fb-outcome-form" style="display:grid; grid-template-columns:1fr 1fr auto; gap:8px; align-items:end;">' +
          '<div>' +
            '<label for="fb-sid" class="kpi-label" style="display:block; margin-bottom:4px;">Student ID</label>' +
            '<input id="fb-sid" class="ledger-input mono" value="' + esc(state.selectedStudentId) + '" placeholder="EDU-0001">' +
          '</div>' +
          '<div>' +
            '<label for="fb-outcome" class="kpi-label" style="display:block; margin-bottom:4px;">Outcome</label>' +
            '<select id="fb-outcome" class="ledger-select">' +
              '<option value="Retained">Retained</option>' +
              '<option value="Dropped Out">Dropped Out</option>' +
            '</select>' +
          '</div>' +
          '<button type="submit" class="btn btn-obsidian">Record Outcome</button>' +
        '</form>' +
        '<div style="display:flex; justify-content:space-between; align-items:center; padding-top:8px; border-top:1px solid var(--border-ledger);">' +
          '<span class="kpi-foot">Follow-ups: ' + imp.followups_flagged + ' · Dropped: ' + imp.outcomes_dropped + '</span>' +
          '<button type="button" id="fb-drift-btn" class="btn btn-outline">Run Drift Audit</button>' +
        '</div>' +
        '<div id="fb-toast" class="toast-msg" hidden></div>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio VI — Left Page</span><span>SQLite Closed-Loop Feedback</span></div>';

    right.innerHTML =
      '<div class="page-folio-header">' +
        '<div>' +
          '<p class="folio-kicker">Folio VI · SQLite Audit Trail</p>' +
          '<h2 class="folio-title">Historical Intervention Log</h2>' +
          '<p class="folio-subtitle">Mark reviewed learners as Retained or queue an advisor follow-up directly from the ledger.</p>' +
        '</div>' +
        '<span class="pill pill-neutral">' + logs.length + ' logged</span>' +
      '</div>' +

      '<div class="table-wrap">' +
        '<table class="ledger-table">' +
          '<thead><tr><th>Student ID</th><th>Action Taken</th><th>Recipient / Details</th><th>Outcome</th><th>Update</th></tr></thead>' +
          '<tbody>' +
            (logs.length === 0
              ? '<tr><td colspan="5" style="text-align:center; padding:24px; color:var(--ink-muted);">No interventions or email alerts recorded yet. Approve a plan or send an alert to populate this ledger.</td></tr>'
              : logs.map(function (row) {
                  var outCls = row.outcome === "Retained" ? "pill-emerald" : row.outcome === "Dropped Out" ? "pill-crimson" : "pill-neutral";
                  return (
                    '<tr>' +
                      '<td class="mono">' + esc(row.student_id) + '<br><span style="font-size:10.5px; color:var(--ink-muted);">' + esc(fmtTime(row.created_at)) + '</span></td>' +
                      '<td><span class="pill pill-ochre">' + esc(row.action) + '</span></td>' +
                      '<td style="max-width:170px; font-size:11.5px;">' + esc(row.teacher_note) + '</td>' +
                      '<td><span class="pill ' + outCls + '">' + esc(row.outcome) + '</span></td>' +
                      '<td style="white-space:nowrap;">' +
                        '<button type="button" class="btn btn-emerald fb-mark-retained" data-sid="' + esc(row.student_id) + '" style="padding:3px 8px; margin-right:4px;">Retained</button>' +
                        '<button type="button" class="btn btn-outline fb-mark-followup" data-sid="' + esc(row.student_id) + '" style="padding:3px 8px;">Follow-Up</button>' +
                      '</td>' +
                    '</tr>'
                  );
                }).join("")
            ) +
          '</tbody>' +
        '</table>' +
      '</div>' +

      '<div class="folio-footer"><span>Ledger Folio VI — Right Page</span><span>Persistent Audit in edupath.db</span></div>';

    document.getElementById("fb-outcome-form").addEventListener("submit", async function (e) {
      e.preventDefault();
      var sid = document.getElementById("fb-sid").value.trim().toUpperCase();
      var outcome = document.getElementById("fb-outcome").value;
      try {
        await apiRequest("/outcomes", { method: "POST", body: JSON.stringify({ student_id: sid, outcome: outcome }) });
        await ensureDataForTab("feedback");
        renderFeedback(left, right);
        var toast = document.getElementById("fb-toast");
        toast.textContent = "Recorded " + outcome + " for " + sid + " in edupath.db.";
        toast.hidden = false;
      } catch (err) {
        showGlobalError(err.message);
      }
    });

    document.getElementById("fb-drift-btn").addEventListener("click", async function () {
      try {
        var res = await apiRequest("/retrain", { method: "POST", body: "{}" });
        var toast = document.getElementById("fb-toast");
        toast.textContent = res.summary;
        toast.hidden = false;
      } catch (err) {
        showGlobalError(err.message);
      }
    });

    right.querySelectorAll(".fb-mark-retained").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var sid = btn.getAttribute("data-sid");
        await apiRequest("/outcomes", { method: "POST", body: JSON.stringify({ student_id: sid, outcome: "Retained" }) });
        switchTab("feedback", { skipAnimation: true });
      });
    });

    right.querySelectorAll(".fb-mark-followup").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var sid = btn.getAttribute("data-sid");
        await apiRequest("/interventions", {
          method: "POST",
          body: JSON.stringify({ student_id: sid, action: "Follow-Up", teacher_note: "Marked Needs Follow-Up from Feedback Loop", teacher_name: "Prof. Advisor" })
        });
        switchTab("feedback", { skipAnimation: true });
      });
    });
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */

  function init() {
    document.querySelectorAll(".nav-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab(btn.getAttribute("data-tab"));
      });
    });

    document.getElementById("brand-home-link").addEventListener("click", function (e) {
      e.preventDefault();
      switchTab("overview");
    });

    var searchEl = document.getElementById("global-search-input");
    searchEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        state.triage.search = searchEl.value.trim();
        state.triage.page = 1;
        switchTab("triage");
      }
    });

    var initialHash = (window.location.hash || "").replace("#", "").toLowerCase();
    var startTab = VALID_TABS.indexOf(initialHash) !== -1 ? initialHash : "overview";

    switchTab(startTab, { skipAnimation: true });
    setTimeout(function () {
      var spread = document.getElementById("book-spread");
      if (spread) spread.classList.remove("book-opening");
    }, 760);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
