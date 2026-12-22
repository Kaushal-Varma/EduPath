import React from 'react';
import { CheckCircle2, Sliders, TrendingDown, TrendingUp } from 'lucide-react';
import BorderGlow from './reactbits/BorderGlow';

export default function SimulatorView({
  student,
  simInputs,
  simResult,
  onChangeInputs,
  onRecommendPlan,
}) {
  const maxUnits = Math.max(12, Number(student?.sem1_enrolled || 8));
  const delta = Number(simResult?.delta_pct ?? 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Controls */}
      <div className="lg:col-span-6">
        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6 space-y-5">
            <div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-[#34D399] font-semibold flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5" /> Counterfactual Sandbox · After Semester 1
              </div>
              <h2 className="font-display text-xl font-bold text-white mt-1">
                Interactive What-If Risk Simulator
              </h2>
              <p className="text-xs text-[#94A3B8] mt-1">
                Simulating recovery targets for <strong className="text-white">{student?.student_id || 'EDU-0001'}</strong> ({student?.course_name || 'Enrolled'}).
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-300">Sem 1 Units Approved</span>
                  <span className="font-mono-tab font-semibold text-white">{simInputs.sem1_approved} / {maxUnits}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxUnits}
                  value={simInputs.sem1_approved}
                  onChange={(e) => onChangeInputs({ ...simInputs, sem1_approved: Number(e.target.value) })}
                  className="w-full accent-[#34D399]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-300">Sem 1 Evaluations Completed</span>
                  <span className="font-mono-tab font-semibold text-white">{simInputs.sem1_evaluations}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxUnits + 4}
                  value={simInputs.sem1_evaluations}
                  onChange={(e) => onChangeInputs({ ...simInputs, sem1_evaluations: Number(e.target.value) })}
                  className="w-full accent-[#38BDF8]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-300">1st Sem Units Skipped (Without Eval)</span>
                  <span className="font-mono-tab font-semibold text-white">{simInputs.units_skipped}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxUnits}
                  value={simInputs.units_skipped}
                  onChange={(e) => onChangeInputs({ ...simInputs, units_skipped: Number(e.target.value) })}
                  className="w-full accent-rose-400"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <div>
                  <div className="text-xs font-semibold text-white">Tuition Fees Up To Date</div>
                  <div className="text-[11px] text-[#94A3B8]">Toggle financial clearance status</div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeInputs({
                      ...simInputs,
                      tuition_up_to_date: simInputs.tuition_up_to_date ? 0 : 1,
                    })
                  }
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    simInputs.tuition_up_to_date
                      ? 'bg-[#34D399]/20 text-[#34D399] border border-[#34D399]/40'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                  }`}
                >
                  {simInputs.tuition_up_to_date ? 'Up To Date ✓' : 'Overdue ✕'}
                </button>
              </div>
            </div>
          </div>
        </BorderGlow>
      </div>

      {/* Right Live Prediction Output */}
      <div className="lg:col-span-6 space-y-5">
        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6 space-y-5">
            <div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-sky-400 font-semibold">
                Random Forest Counterfactual Inference
              </div>
              <h3 className="font-display text-lg font-bold text-white mt-1">
                Live Risk Delta Comparison
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-4">
                <span className="text-[10px] uppercase tracking-wider text-rose-300">Current Risk</span>
                <div className="font-display text-3xl font-bold text-white mt-1 tabular-nums">
                  {simResult ? `${Number(simResult.current_risk_pct).toFixed(1)}%` : '—'}
                </div>
              </div>
              <div className="rounded-2xl border border-[#34D399]/30 bg-[#34D399]/10 p-4">
                <span className="text-[10px] uppercase tracking-wider text-[#34D399]">Simulated Risk</span>
                <div className="font-display text-3xl font-bold text-white mt-1 tabular-nums">
                  {simResult ? `${Number(simResult.simulated_risk_pct).toFixed(1)}%` : '—'}
                </div>
              </div>
            </div>

            {simResult && (
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                <span className="text-xs text-[#94A3B8]">Net Predicted Change</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-mono-tab text-sm font-bold ${
                    delta <= 0 ? 'text-[#34D399]' : 'text-rose-400'
                  }`}
                >
                  {delta <= 0 ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />}
                  {delta > 0 ? '+' : ''}
                  {delta.toFixed(1)}% ({simResult.simulated_risk_level})
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onRecommendPlan}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#05070B] hover:bg-slate-200 transition cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              Recommend This Plan (Save to edupath.db)
            </button>
          </div>
        </BorderGlow>
      </div>
    </div>
  );
}
