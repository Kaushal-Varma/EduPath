import React from 'react';
import { Database, ShieldCheck } from 'lucide-react';
import BorderGlow from './reactbits/BorderGlow';

export default function ModelDataView({ overview }) {
  const w = overview?.model_metrics?.winner || {
    f2_score: 87.0,
    recall: 88.0,
    precision: 83.3,
    roc_auc: 94.5,
    accuracy: 88.4,
  };
  const courses = overview?.course_averages || [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 space-y-5">
        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[#34D399] font-semibold">
              <ShieldCheck className="h-4 w-4" /> Leak-Free After-Semester-1 Pipeline
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              Random Forest Model &amp; Governance
            </h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Trained on <strong>{overview?.model_metrics?.train_records_known_outcomes || 3630}</strong> known outcomes (Graduate vs. Dropout) via 5-fold Stratified Cross-Validation optimizing F2-Score, then scoring <strong>{overview?.total_students || 794}</strong> currently enrolled learners.
            </p>

            <div className="grid grid-cols-2 gap-3 pt-2">
              {[
                ['F2-Score (Test)', `${w.f2_score}%`],
                ['Recall (Test)', `${w.recall}%`],
                ['Precision (Test)', `${w.precision}%`],
                ['ROC-AUC', `${w.roc_auc}%`],
                ['Accuracy', `${w.accuracy}%`],
                ['5-Fold CV F2', `${overview?.model_metrics?.best_cv_f2 || 84.0}%`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">{k}</div>
                  <div className="font-mono-tab text-base font-bold text-white mt-0.5">{v}</div>
                </div>
              ))}
            </div>
          </div>
        </BorderGlow>

        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6 space-y-2">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-sky-400 font-semibold">
              <Database className="h-4 w-4" /> Data Minimization
            </div>
            <p className="text-xs text-slate-200">
              <strong>{overview?.data_minimization?.kept_total || overview?.data_minimization?.kept_count || 25}</strong> Semester-1 academic &amp; tuition columns retained ·{' '}
              <strong>{overview?.data_minimization?.removed_count || 16}</strong> sensitive demographic, macro &amp; 2nd-semester leakage columns dropped.
            </p>
          </div>
        </BorderGlow>
      </div>

      <div className="lg:col-span-7">
        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6">
            <div className="text-[10px] uppercase tracking-[0.2em] text-sky-400 font-semibold">
              Program &amp; Competency Rollup
            </div>
            <h3 className="font-display text-lg font-bold text-white mt-1 mb-4">
              All {courses.length || 17} Academic Programs
            </h3>
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-[#94A3B8]">
                    <th className="py-2.5 px-2">Program</th>
                    <th className="py-2.5 px-2">Cohort</th>
                    <th className="py-2.5 px-2">Avg Risk</th>
                    <th className="py-2.5 px-2 text-right">High-Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {courses.map((c) => (
                    <tr key={c.course_name} className="hover:bg-white/[0.03]">
                      <td className="py-2.5 px-2 text-white font-medium">{c.course_name}</td>
                      <td className="py-2.5 px-2 font-mono-tab text-slate-300">{c.student_count ?? c.total_students}</td>
                      <td className="py-2.5 px-2 font-mono-tab text-slate-200">
                        {Number(c.avg_risk_pct).toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <span className="rounded-full bg-rose-500/15 border border-rose-400/30 px-2.5 py-0.5 font-mono-tab text-[10px] font-semibold text-rose-300">
                          {c.high_risk_count}
                        </span>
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
