import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail, ShieldAlert, UserCheck } from 'lucide-react';
import BorderGlow from './reactbits/BorderGlow';

export default function ProfileView({
  profileData,
  onSendEmail,
  onApproveIntervention,
}) {
  const student = profileData?.student;
  const [recipientEmail, setRecipientEmail] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRecipientEmail(student?.email || '');
  }, [student?.student_id, student?.email]);

  if (!student) {
    return (
      <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
        <div className="p-8 text-center text-sm text-[#94A3B8]">Loading student profile…</div>
      </BorderGlow>
    );
  }

  const shap = profileData.shap_values || [];
  const getShapPct = (item) =>
    item.impact_pct !== undefined
      ? Number(item.impact_pct)
      : Number(item.shap_value || 0) * 100;
  const maxAbs = Math.max(0.01, ...shap.map((s) => Math.abs(getShapPct(s))));
  const isHigh = Number(student.risk_probability_pct) > 70;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Column: Risk Summary + Outreach Gate */}
      <div className="lg:col-span-5 space-y-5">
        <BorderGlow
          borderRadius={24}
          backgroundColor="#0A0D14"
          colors={isHigh ? ['#f87171', '#38bdf8', '#94a3b8'] : ['#34d399', '#38bdf8', '#94a3b8']}
        >
          <div className="p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-[#34D399] font-semibold">
                  Student Risk Profile
                </div>
                <h2 className="font-display text-2xl font-bold text-white mt-1">
                  {student.student_id}
                </h2>
                <p className="text-xs text-[#94A3B8]">{student.course_name}</p>
              </div>
              <div className="text-right">
                <div className="font-display text-3xl font-bold text-white tabular-nums">
                  {Number(student.risk_probability_pct).toFixed(1)}%
                </div>
                <span
                  className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    isHigh
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                  }`}
                >
                  {student.risk_level} Risk
                </span>
              </div>
            </div>

            {isHigh && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                PRIORITY INTERVENTION (&gt;70% RISK)
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs">
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                <span className="text-[10px] uppercase tracking-wider text-[#94A3B8]">Sem 1 Approved</span>
                <div className="font-mono-tab text-sm font-semibold text-white mt-1">
                  {student.sem1_approved} / {student.sem1_enrolled}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                <span className="text-[10px] uppercase tracking-wider text-[#94A3B8]">Sem 1 Grade</span>
                <div className="font-mono-tab text-sm font-semibold text-white mt-1">
                  {Number(student.sem1_grade || 0).toFixed(1)}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                <span className="text-[10px] uppercase tracking-wider text-[#94A3B8]">Tuition Status</span>
                <div className="text-sm font-semibold text-white mt-1">
                  {student.tuition_up_to_date ? 'Up to Date' : 'Overdue'}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
                <span className="text-[10px] uppercase tracking-wider text-[#94A3B8]">Linked Email</span>
                <div className="font-mono-tab text-[11px] font-semibold text-[#34D399] mt-1 truncate">
                  {student.email || 'Not linked'}
                </div>
              </div>
            </div>
          </div>
        </BorderGlow>

        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#34D399]" />
              Advisor Intervention &amp; SMTP Alert
            </h3>
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                Recipient Email
              </label>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="advisor-or-student@example.com"
                className="w-full rounded-xl border border-white/15 bg-[#05070B] px-3 py-2 text-xs text-white focus:border-[#34D399] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                Intervention Note
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="1-on-1 check-in & academic coaching…"
                className="w-full rounded-xl border border-white/15 bg-[#05070B] px-3 py-2 text-xs text-white focus:border-[#34D399] outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onSendEmail(student.student_id, recipientEmail);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#05070B] hover:bg-slate-200 disabled:opacity-50 transition cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5" />
                Send Alert Email
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onApproveIntervention(
                      student.student_id,
                      note || 'Advisor approved Semester-1 intervention plan.'
                    );
                    setNote('');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#34D399]/40 bg-[#34D399]/15 px-4 py-2 text-xs font-semibold text-[#34D399] hover:bg-[#34D399]/25 disabled:opacity-50 transition cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve Intervention
              </button>
            </div>
          </div>
        </BorderGlow>
      </div>

      {/* Right Column: Live SHAP + SQLite Activity Log */}
      <div className="lg:col-span-7 space-y-5">
        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6">
            <div className="text-[10px] uppercase tracking-[0.2em] text-sky-400 font-semibold">
              Explainable AI · Live SHAP Drivers
            </div>
            <h3 className="font-display text-lg font-bold text-white mt-1">
              Risk Decomposition (Cohort Base Rate: {Number(profileData.base_rate_pct || 39.1).toFixed(1)}%)
            </h3>
            <p className="text-xs text-[#94A3B8] mt-1 mb-4">
              Crimson bars push dropout probability up; emerald bars are protective.
            </p>

            <div className="space-y-3">
              {shap.slice(0, 8).map((item) => {
                const impactPct = getShapPct(item);
                const up = item.direction ? item.direction === 'risk_up' : impactPct >= 0;
                const widthPct = Math.min(48, (Math.abs(impactPct) / maxAbs) * 46);
                return (
                  <div key={item.feature} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <span className="col-span-5 text-slate-300 truncate" title={item.display || item.label}>
                      {item.display || item.label}
                    </span>
                    <div className="col-span-5 relative h-3 rounded-full bg-white/5 overflow-hidden">
                      <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/25" />
                      <div
                        className={`absolute top-0.5 bottom-0.5 rounded-full ${
                          up ? 'left-1/2 bg-rose-400' : 'right-1/2 bg-[#34D399]'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <span
                      className={`col-span-2 text-right font-mono-tab font-semibold ${
                        up ? 'text-rose-300' : 'text-[#34D399]'
                      }`}
                    >
                      {impactPct >= 0 ? '+' : ''}
                      {impactPct.toFixed(1)}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </BorderGlow>

        <BorderGlow borderRadius={24} backgroundColor="#0A0D14">
          <div className="p-6">
            <h3 className="font-display text-base font-bold text-white mb-3">
              SQLite Activity Log (edupath.db)
            </h3>
            {(profileData.interventions || []).length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                No interventions or email alerts recorded yet for {student.student_id}.
              </p>
            ) : (
              <div className="space-y-2.5">
                {profileData.interventions.map((log, idx) => (
                  <div
                    key={`${log.created_at}-${idx}`}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#34D399]">{log.action}</span>
                      <span className="font-mono-tab text-[10px] text-[#94A3B8]">{log.created_at}</span>
                    </div>
                    <p className="text-slate-300 mt-1">{log.teacher_note}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </BorderGlow>
      </div>
    </div>
  );
}
