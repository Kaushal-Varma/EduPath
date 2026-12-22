const API_BASE = 'https://edupath-lnhe.onrender.com/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.message || `HTTP ${res.status}`);
  }
  return data;
}

export const edupathApi = {
  getOverview: () => request('/overview'),
  getImpact: () => request('/impact'),
  getHighRisk: () => request('/students/high-risk'),
  getStudents: (params) => {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'ALL') {
        qs.set(k, String(v));
      }
    });
    return request(`/students?${qs.toString()}`);
  },
  getStudentProfile: (studentId) => request(`/students/${encodeURIComponent(studentId)}`),
  triggerAlert: (payload) =>
    request('/alerts/trigger', { method: 'POST', body: JSON.stringify(payload) }),
  triggerBulkHighRisk: () =>
    request('/alerts/trigger-bulk-high-risk', { method: 'POST', body: '{}' }),
  saveIntervention: (payload) =>
    request('/interventions', { method: 'POST', body: JSON.stringify(payload) }),
  simulate: (payload) =>
    request('/simulate', { method: 'POST', body: JSON.stringify(payload) }),
  saveOutcome: (payload) =>
    request('/outcomes', { method: 'POST', body: JSON.stringify(payload) }),
  retrain: () => request('/retrain', { method: 'POST', body: '{}' }),
};
