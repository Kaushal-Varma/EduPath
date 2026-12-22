(function (global) {
  "use strict";

  var API_BASE = "https://edupath-lnhe.onrender.com/api";

  async function request(path, options) {
    var config = Object.assign(
      { headers: { "Content-Type": "application/json" } },
      options || {}
    );
    var response;
    try {
      response = await fetch(API_BASE + path, config);
    } catch (networkErr) {
      throw new Error(
        "Unable to reach Edupath backend at " +
          API_BASE +
          ". Ensure FastAPI is running on port 8000."
      );
    }

    var text = await response.text();
    var data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (_parseErr) {
        data = text;
      }
    }

    if (!response.ok) {
      var detail =
        data && typeof data === "object" && data.detail
          ? data.detail
          : "Request failed (" + response.status + ")";
      throw new Error(detail);
    }
    return data;
  }

  function buildQueryString(params) {
    var usp = new URLSearchParams();
    Object.keys(params || {}).forEach(function (key) {
      var val = params[key];
      if (val !== undefined && val !== null) {
        usp.set(key, String(val));
      }
    });
    var qs = usp.toString();
    return qs ? "?" + qs : "";
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function debounce(fn, waitMs) {
    var timer = null;
    return function () {
      var ctx = this;
      var args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        fn.apply(ctx, args);
      }, waitMs);
    };
  }

  function getQueryParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function getRiskBadgeClasses(tier) {
    if (tier === "High") return "bg-risk-high-container text-on-risk-high-container";
    if (tier === "Medium") return "bg-risk-medium-container text-on-risk-medium-container";
    return "bg-risk-low-container text-on-risk-low-container";
  }

  function getRiskTextClass(tier) {
    if (tier === "High") return "text-risk-high";
    if (tier === "Medium") return "text-risk-medium";
    return "text-risk-low";
  }

  function getRiskBgClass(tier) {
    if (tier === "High") return "bg-risk-high";
    if (tier === "Medium") return "bg-risk-medium";
    return "bg-risk-low";
  }

  function getRiskStrokeColor(tier) {
    if (tier === "High") return "#D93025";
    if (tier === "Medium") return "#E37400";
    return "#0D9488";
  }

  function formatTimestamp(isoString) {
    if (!isoString) return "";
    var dt = new Date(isoString);
    if (isNaN(dt.getTime())) return String(isoString);
    return dt.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function showErrorBanner(containerId, message) {
    var el = document.getElementById(containerId);
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
  }

  function hideErrorBanner(containerId) {
    var el = document.getElementById(containerId);
    if (!el) return;
    el.hidden = true;
  }

  function wireGlobalSearchBar(inputSelector, onLocalInput) {
    var input = document.querySelector(inputSelector || 'header input[type="search"]');
    if (!input) return;

    if (typeof onLocalInput === "function") {
      input.addEventListener("input", debounce(function () {
        onLocalInput(input.value);
      }, 200));
      return;
    }

    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        var q = input.value.trim();
        var target = "../teacher_early_warning_triage/code.html";
        if (q) {
          target += "?search=" + encodeURIComponent(q);
        }
        if (window.EdupathLiquid && typeof window.EdupathLiquid.navigate === "function") {
          window.EdupathLiquid.navigate(target, "Student Triage", 1);
        } else {
          window.location.href = target;
        }
      }
    });
  }

  global.EdupathAPI = {
    BASE_URL: API_BASE,
    getHealth: function () {
      return request("/health");
    },
    getOverview: function () {
      return request("/overview");
    },
    getImpact: function () {
      return request("/impact");
    },
    getStudents: function (params) {
      return request("/students" + buildQueryString(params));
    },
    getHighRiskStudents: function () {
      return request("/students/high-risk");
    },
    triggerAlert: function (payload) {
      return request("/alerts/trigger", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    triggerBulkHighRiskAlerts: function () {
      return request("/alerts/trigger-bulk-high-risk", {
        method: "POST",
        body: JSON.stringify({}),
      });
    },
    getStudentDetail: function (studentId) {
      return request("/students/" + encodeURIComponent(studentId));
    },
    createIntervention: function (payload) {
      return request("/interventions", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    simulateWhatIf: function (payload) {
      return request("/simulate", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    recordOutcome: function (payload) {
      return request("/outcomes", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    runRetrain: function () {
      return request("/retrain", {
        method: "POST",
        body: JSON.stringify({}),
      });
    },
    escapeHtml: escapeHtml,
    debounce: debounce,
    getQueryParam: getQueryParam,
    getRiskBadgeClasses: getRiskBadgeClasses,
    getRiskTextClass: getRiskTextClass,
    getRiskBgClass: getRiskBgClass,
    getRiskStrokeColor: getRiskStrokeColor,
    formatTimestamp: formatTimestamp,
    showErrorBanner: showErrorBanner,
    hideErrorBanner: hideErrorBanner,
    wireGlobalSearchBar: wireGlobalSearchBar,
  };
})(window);
