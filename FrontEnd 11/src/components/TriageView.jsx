import React, { useState } from 'react';
import { AlertTriangle, ArrowUpRight, ChevronLeft, ChevronRight, Mail, Search } from 'lucide-react';
import BorderGlow from './reactbits/BorderGlow';
import GlassSurface from './reactbits/GlassSurface';

export default function TriageView({
  triageData,
  highRisk,
  filters,
  onChangeFilters,
  onInspectStudent,
  onBulkAlerts,
}) {
  const [sendingBulk, setSendingBulk] = useState(false);

  const handleBulk = async () => {
    setSendingBulk(true);
    try {
      await onBulkAlerts();
    } finally {
      setSendingBulk(false);
    }
  };

  const students = triageData?.students || [];
  const courses = triageData?.courses || [];

  return (
    <div className="space-y-5">
      {/* Priority Banner */}
      <BorderGlow borderRadius={24} backgroundColor="#0A0D14" colors={['#f87171', '#38bdf8', '#94a3b8']}>
        <div className="p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-xl bg-rose-500/15 border border-rose-400/30 p-2.5">
              <AlertTriangle className="h-5 w-5 text-rose-400" />
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-rose-300">
                High-Risk Priority Alert (&gt;70%)
              </div>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                {highRisk?.pending_count ?? 246} of {highRisk?.total_high_risk ?? 247} high-risk students still need advisor review
              </h2>
              <p className="text-xs text-[#94A3B8] mt-1">
                Bulk dispatch sends real Gmail SMTP alerts to linked student emails and logs every action to SQLite.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={sendingBulk}
              onClick={handleBulk}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#05070B] hover:bg-slate-200 disabled:opacity-60 transition cursor-pointer"
            >
              <Mail className="h-3.5 w-3.5" />
              {sendingBulk ? 'Dispatching Alerts…' : 'Send Auto-Alerts (>70%)'}
            </button>
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, riskLevel: 'High', page: 1 })}
              className="rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 transition cursor-pointer"
            >
              Show Only &gt;70%
            </button>
          </div>
        </div>
      </BorderGlow>

      {/* Filters Row */}
      <GlassSurface width="100%" height="auto" borderRadius={20} tint="#0C1119" tintOpacity={0.55} frost={10} intro={false} adaptive={false}>
        <div className="w-full p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {['ALL', 'High', 'Medium', 'Low'].map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => onChangeFilters({ ...filters, riskLevel: tier, page: 1 })}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  filters.riskLevel === tier
                    ? 'bg-white text-[#05070B] font-semibold'
                    : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
                }`}
              >
                {tier === 'ALL' ? 'All Tiers' : tier === 'High' ? 'High >70%' : tier}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end">
            <div className="relative min-w-[190px]">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => onChangeFilters({ ...filters, search: e.target.value, page: 1 })}
                placeholder="Search ID, program, driver…"
                className="w-full rounded-full border border-white/15 bg-[#05070B]/80 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#34D399] outline-none"
              />
            </div>

            <select
              value={filters.course}
              onChange={(e) => onChangeFilters({ ...filters, course: e.target.value, page: 1 })}
              className="rounded-full border border-white/15 bg-[#05070B]/80 px-3 py-1.5 text-xs text-white outline-none focus:border-[#34D399]"
            >
              <option value="">All Programs ({courses.length})</option>
              {courses.map((c) => {
                const val = typeof c === 'object' ? c.course_name : c;
                const key = typeof c === 'object' ? c.course ?? c.course_name : c;
                const label =
                  typeof c === 'object'
                    ? `${c.course_name} (${c.student_count})`
                    : c;
                return (
                  <option key={key} value={val}>
                    {label}
                  </option>
                );
              })}
            </select>

            <select
              value={filters.sortDir}
              onChange={(e) => onChangeFilters({ ...filters, sortDir: e.target.value, page: 1 })}
              className="rounded-full border border-white/15 bg-[#05070B]/80 px-3 py-1.5 text-xs text-white outline-none focus:border-[#34D399]"
            >
              <option value="desc">Highest Risk First</option>
              <option value="asc">Lowest Risk First</option>
            </select>
          </div>
        </div>
      </GlassSurface>

      {/* Glass Table */}
      <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="text-xs text-[#94A3B8]">
              Showing <strong className="text-white">{triageData?.total ?? 0}</strong> enrolled students · Page{' '}
              <strong className="text-white">{triageData?.page ?? 1}</strong> of{' '}
              <strong className="text-white">{triageData?.total_pages ?? 1}</strong>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={(triageData?.page ?? 1) <= 1}
                onClick={() => onChangeFilters({ ...filters, page: filters.page - 1 })}
                className="rounded-full border border-white/15 p-1.5 text-slate-300 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={(triageData?.page ?? 1) >= (triageData?.total_pages ?? 1)}
                onClick={() => onChangeFilters({ ...filters, page: filters.page + 1 })}
                className="rounded-full border border-white/15 p-1.5 text-slate-300 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  <th className="py-3 px-2">Student ID</th>
                  <th className="py-3 px-2">Program / Course</th>
                  <th className="py-3 px-2">Risk Score</th>
                  <th className="py-3 px-2">Top SHAP Driver</th>
                  <th className="py-3 px-2">Email</th>
                  <th className="py-3 px-2">Status</th>
                  <th className="py-3 px-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {students.map((s) => {
                  const lvl = String(s.risk_level || '').toLowerCase();
                  const badgeCls =
                    lvl === 'high'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-400/30'
                      : lvl === 'medium'
                      ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30';
                  return (
                    <tr key={s.student_id} className="hover:bg-white/[0.03] transition">
                      <td className="py-3 px-2 font-mono-tab font-semibold text-white">
                        {s.student_id}
                      </td>
                      <td className="py-3 px-2 text-slate-300 max-w-[190px] truncate">
                        {s.course_name}
                      </td>
                      <td className="py-3 px-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tab font-semibold text-white">
                            {Number(s.risk_probability_pct).toFixed(1)}%
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                            {s.risk_level}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-2 text-slate-300 max-w-[180px] truncate">
                        {s.top_shap_driver || 'Sem-1 pass rate'}
                      </td>
                      <td className="py-3 px-2 font-mono-tab text-[11px] text-slate-400">
                        {s.email || '—'}
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            s.intervention_status === 'Reviewed'
                              ? 'bg-[#34D399]/15 text-[#34D399]'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {s.intervention_status || 'Pending Action'}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectStudent(s.student_id)}
                          className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white hover:text-[#05070B] px-3 py-1 text-[11px] font-semibold text-white transition cursor-pointer"
                        >
                          Inspect <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </BorderGlow>
    </div>
  );
}
