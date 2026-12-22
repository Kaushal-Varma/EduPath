import React from 'react';
import { ArrowUpRight, ShieldAlert, Sparkles } from 'lucide-react';
import BorderGlow from './reactbits/BorderGlow';
import LiquidDrag from './reactbits/LiquidDrag';

export default function OverviewAnalytics({
  overview,
  highRisk,
  onSelectStudent,
  onOpenTriageHigh,
}) {
  const winner = overview?.model_metrics?.winner || {
    f2_score: 87.0,
    recall: 88.0,
    precision: 83.3,
    roc_auc: 94.5,
    accuracy: 88.4,
  };
  const rawBuckets = overview?.risk_buckets || {
    High: { count: 247, pct: 31.1 },
    Medium: { count: 218, pct: 27.5 },
    Low: { count: 329, pct: 41.4 },
  };
  const total = Number(overview?.total_students || 794);
  const getCount = (val, fallback) =>
    typeof val === 'object' && val !== null ? Number(val.count ?? fallback) : Number(val ?? fallback);
  const getPct = (val, count) =>
    typeof val === 'object' && val !== null && val.pct !== undefined
      ? Number(val.pct).toFixed(1)
      : ((count / total) * 100).toFixed(1);

  const highCount = getCount(rawBuckets.High, 247);
  const medCount = getCount(rawBuckets.Medium, 218);
  const lowCount = getCount(rawBuckets.Low, 329);

  const highPct = getPct(rawBuckets.High, highCount);
  const medPct = getPct(rawBuckets.Medium, medCount);
  const lowPct = getPct(rawBuckets.Low, lowCount);

  const metrics = [
    { label: 'F2-Score', val: winner.f2_score },
    { label: 'Recall', val: winner.recall },
    { label: 'Precision', val: winner.precision },
    { label: 'ROC-AUC', val: winner.roc_auc },
    { label: 'Accuracy', val: winner.accuracy },
  ];

  const r = 46;
  const circ = 2 * Math.PI * r;
  const highArc = (highCount / total) * circ;
  const medArc = (medCount / total) * circ;
  const lowArc = (lowCount / total) * circ;

  const topStudents = (highRisk?.students || []).slice(0, 10);

  return (
    <div id="overview-analytics" className="mt-8 space-y-6">
      {/* LiquidDrag Priority Carousel */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#34D399]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">
              Priority Intervention Tracks · Drag Carousel
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenTriageHigh}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#34D399] hover:text-white transition"
          >
            View All {highCount} Flagged <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <LiquidDrag>
          {topStudents.map((s) => (
            <div key={s.student_id} className="rb-liquid-drag-item w-64">
              <BorderGlow borderRadius={20} backgroundColor="#0A0D14" glowColor="195 80 70">
                <div className="p-4 flex flex-col justify-between h-36">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tab text-xs font-semibold text-white">
                      {s.student_id}
                    </span>
                    <span className="rounded-full bg-rose-500/15 border border-rose-400/30 px-2 py-0.5 font-mono-tab text-[10px] font-semibold text-rose-300">
                      {Number(s.risk_probability_pct).toFixed(1)}%
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-200 truncate">
                      {s.course_name}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {s.top_shap_driver || 'Sem-1 pass rate gap'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">
                      {s.intervention_status || 'Pending Action'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectStudent(s.student_id)}
                      className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white hover:text-[#05070B] px-2.5 py-1 text-[10px] font-semibold text-white transition"
                    >
                      Inspect <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </BorderGlow>
            </div>
          ))}
        </LiquidDrag>
      </div>

      {/* Bottom 2-Column Analytics: Random Forest Performance + Risk Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
            <div className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-5">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.2em] text-[#34D399] font-semibold">
                    Model Evaluation · After First Semester
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mt-1">
                    Random Forest Performance (n = {overview?.model_metrics?.test_size || 726} unseen test set)
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    Tuned via 5-fold Stratified CV F2-Score (Random Forest: {overview?.model_metrics?.best_cv_f2 || 84.0}% CV F2 · After first semester).
                  </p>
                </div>
                <span className="rounded-full border border-[#34D399]/30 bg-[#34D399]/10 px-3 py-1 font-mono-tab text-[11px] font-semibold text-[#34D399]">
                  RF WINNER
                </span>
              </div>

              <div className="grid grid-cols-5 gap-3 items-end h-48 pt-6 pb-2 border-b border-white/10">
                {metrics.map((m) => (
                  <div key={m.label} className="flex flex-col items-center justify-end h-full">
                    <span className="font-mono-tab text-xs font-semibold text-white mb-2">
                      {Number(m.val).toFixed(1)}
                    </span>
                    <div
                      className="w-10 sm:w-12 rounded-t-lg bg-gradient-to-t from-[#059669] via-[#10B981] to-[#34D399] shadow-[0_0_20px_rgba(52,211,153,0.22)] transition-all duration-500"
                      style={{ height: `${Math.max(14, Number(m.val))}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-3 pt-3 text-center">
                {metrics.map((m) => (
                  <span key={m.label} className="text-[11px] font-medium text-[#94A3B8]">
                    {m.label}
                  </span>
                ))}
              </div>
            </div>
          </BorderGlow>
        </div>

        <div className="lg:col-span-5">
          <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
            <div className="p-6 h-full flex flex-col justify-between">
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-sky-400 font-semibold">
                  Enrolled Cohort Split
                </div>
                <h3 className="font-display text-lg font-bold text-white mt-1">
                  Risk Distribution ({total} Learners)
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  UCI #697 privacy-safe scoring across 17 degree programs.
                </p>
              </div>

              <div className="flex items-center gap-5 my-5">
                <div className="relative w-32 h-32 shrink-0">
                  <svg viewBox="0 0 120 120" className="w-full h-full">
                    <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="14" />
                    <circle
                      cx="60"
                      cy="60"
                      r={r}
                      fill="none"
                      stroke="#F87171"
                      strokeWidth="14"
                      strokeDasharray={`${highArc} ${circ}`}
                      transform="rotate(-90 60 60)"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r={r}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="14"
                      strokeDasharray={`${medArc} ${circ}`}
                      strokeDashoffset={-highArc}
                      transform="rotate(-90 60 60)"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r={r}
                      fill="none"
                      stroke="#34D399"
                      strokeWidth="14"
                      strokeDasharray={`${lowArc} ${circ}`}
                      strokeDashoffset={-(highArc + medArc)}
                      transform="rotate(-90 60 60)"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-display text-2xl font-bold text-white">{total}</span>
                    <span className="text-[10px] uppercase tracking-wider text-[#94A3B8]">Learners</span>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                    <span className="flex items-center gap-2 text-slate-200">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                      High Risk (&gt;70%)
                    </span>
                    <span className="font-mono-tab font-semibold text-white">
                      {highCount} ({highPct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                    <span className="flex items-center gap-2 text-slate-200">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                      Medium (40–70%)
                    </span>
                    <span className="font-mono-tab font-semibold text-white">
                      {medCount} ({medPct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-200">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#34D399]" />
                      Low Risk (&lt;40%)
                    </span>
                    <span className="font-mono-tab font-semibold text-white">
                      {lowCount} ({lowPct}%)
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                  <span className="text-xs text-slate-200">
                    <strong>{highRisk?.pending_count ?? 246}</strong> high-risk students awaiting advisor review
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenTriageHigh}
                  className="shrink-0 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#05070B] hover:bg-slate-200 transition"
                >
                  Triage ↗
                </button>
              </div>
            </div>
          </BorderGlow>
        </div>
      </div>
    </div>
  );
}
