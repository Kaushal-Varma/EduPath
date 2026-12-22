import React from 'react';
import { RefreshCw } from 'lucide-react';
import BorderGlow from './reactbits/BorderGlow';

export default function FeedbackView({ impact, highRisk, onRecordOutcome, onRetrain }) {
  const students = (highRisk?.students || []).slice(0, 12);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 space-y-5">
        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6 space-y-4">
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#34D399] font-semibold">
              Continuous Improvement Loop
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              Intervention Impact Funnel
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Live progression from Random Forest flagging to advisor intervention and confirmed student retention.
            </p>

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between rounded-xl border border-rose-500/25 bg-rose-500/10 p-4">
                <span className="text-xs font-medium text-rose-200">1. High-Risk Flagged (&gt;70%)</span>
                <span className="font-display text-xl font-bold text-white">{impact?.total_flagged ?? 247}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-sky-400/25 bg-sky-500/10 p-4">
                <span className="text-xs font-medium text-sky-200">2. Advisor Interventions Approved</span>
                <span className="font-display text-xl font-bold text-white">{impact?.interventions_approved ?? 0}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#34D399]/30 bg-[#34D399]/10 p-4">
                <span className="text-xs font-medium text-[#34D399]">3. Post-Intervention Retained</span>
                <span className="font-display text-xl font-bold text-white">
                  {impact?.outcomes_retained ?? 0} ({impact?.retention_rate_pct ?? 0}%)
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onRetrain}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white hover:text-[#05070B] transition cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Run Drift Check / Log Calibration Run
            </button>
          </div>
        </BorderGlow>
      </div>

      <div className="lg:col-span-7">
        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6">
            <div className="text-[10px] uppercase tracking-[0.2em] text-sky-400 font-semibold">
              SQLite Outcome Audit (edupath.db)
            </div>
            <h3 className="font-display text-lg font-bold text-white mt-1 mb-4">
              Record Student Retention Outcomes
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-[#94A3B8]">
                    <th className="py-2.5 px-2">Student</th>
                    <th className="py-2.5 px-2">Risk</th>
                    <th className="py-2.5 px-2">Status</th>
                    <th className="py-2.5 px-2 text-right">Log Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {students.map((s) => (
                    <tr key={s.student_id} className="hover:bg-white/[0.03]">
                      <td className="py-2.5 px-2">
                        <div className="font-mono-tab font-semibold text-white">{s.student_id}</div>
                        <div className="text-[10px] text-[#94A3B8] truncate max-w-[160px]">{s.course_name}</div>
                      </td>
                      <td className="py-2.5 px-2 font-mono-tab text-rose-300 font-semibold">
                        {Number(s.risk_probability_pct).toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            s.intervention_status === 'Reviewed'
                              ? 'bg-[#34D399]/15 text-[#34D399]'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {s.intervention_status}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onRecordOutcome(s.student_id, 'Retained')}
                          className="rounded-full bg-[#34D399]/20 border border-[#34D399]/40 px-2.5 py-1 text-[10px] font-semibold text-[#34D399] hover:bg-[#34D399] hover:text-[#05070B] transition cursor-pointer"
                        >
                          Retained
                        </button>
                        <button
                          type="button"
                          onClick={() => onRecordOutcome(s.student_id, 'Dropped Out')}
                          className="rounded-full bg-white/5 border border-white/15 px-2.5 py-1 text-[10px] font-semibold text-slate-300 hover:bg-rose-500/20 hover:text-rose-200 transition cursor-pointer"
                        >
                          Dropped Out
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </BorderGlow>
      </div>
    </div>
  );
}
