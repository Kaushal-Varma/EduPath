import React from 'react';

export function ModelWireframeArt() {
  return (
    <svg viewBox="0 0 200 105" className="w-full h-24 opacity-90" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="rfGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(56, 189, 248, 0.25)" />
          <stop offset="100%" stopColor="rgba(5, 7, 11, 0)" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="52" r="46" fill="url(#rfGlow)" />
      {/* Geometric Random Forest decision wireframe */}
      <g stroke="rgba(226, 232, 240, 0.55)" strokeWidth="1">
        <path d="M100 16 L64 42 M100 16 L136 42" />
        <path d="M64 42 L44 74 M64 42 L82 74 M136 42 L118 74 M136 42 L156 74" />
        <path d="M44 74 L34 92 M44 74 L54 92 M82 74 L74 92 M82 74 L92 92 M118 74 L110 92 M118 74 L128 92 M156 74 L148 92 M156 74 L166 92" opacity="0.55" />
      </g>
      <circle cx="100" cy="16" r="4" fill="#F8FAFC" />
      <circle cx="64" cy="42" r="3.5" fill="#38BDF8" />
      <circle cx="136" cy="42" r="3.5" fill="#34D399" />
      <circle cx="44" cy="74" r="2.5" fill="#94A3B8" />
      <circle cx="82" cy="74" r="2.5" fill="#34D399" />
      <circle cx="118" cy="74" r="2.5" fill="#38BDF8" />
      <circle cx="156" cy="74" r="2.5" fill="#94A3B8" />
    </svg>
  );
}

export function PriorityAtmosphereArt() {
  return (
    <div className="relative h-24 w-full overflow-hidden rounded-xl border border-white/10 bg-[#05070B]">
      <svg viewBox="0 0 220 100" preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
        <defs>
          <radialGradient id="horizonMoon" cx="50%" cy="42%" r="48%">
            <stop offset="0%" stopColor="rgba(226, 232, 240, 0.45)" />
            <stop offset="55%" stopColor="rgba(56, 189, 248, 0.14)" />
            <stop offset="100%" stopColor="rgba(5, 7, 11, 0)" />
          </radialGradient>
        </defs>
        <rect width="220" height="100" fill="#06090F" />
        <circle cx="110" cy="36" r="36" fill="url(#horizonMoon)" />
        <circle cx="110" cy="36" r="22" fill="none" stroke="rgba(226,232,240,0.25)" strokeWidth="0.7" />
        <path d="M0 82 Q45 64 95 75 T175 68 L220 78 L220 100 L0 100 Z" fill="#0E141E" />
        <path d="M0 90 Q60 74 125 84 T220 82 L220 100 L0 100 Z" fill="#05070B" />
      </svg>
    </div>
  );
}

export function RiskRadarArt() {
  return (
    <svg viewBox="0 0 180 120" className="w-full h-24" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="radarCenter" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(52, 211, 153, 0.25)" />
          <stop offset="100%" stopColor="rgba(5, 7, 11, 0)" />
        </radialGradient>
      </defs>
      <circle cx="90" cy="60" r="52" fill="url(#radarCenter)" />
      <line x1="34" y1="60" x2="146" y2="60" stroke="rgba(148,163,184,0.14)" strokeWidth="0.8" />
      <line x1="90" y1="8" x2="90" y2="112" stroke="rgba(148,163,184,0.14)" strokeWidth="0.8" />
      <circle cx="90" cy="60" r="14" stroke="rgba(148,163,184,0.24)" strokeWidth="0.9" />
      <circle cx="90" cy="60" r="28" stroke="rgba(148,163,184,0.20)" strokeWidth="0.9" />
      <circle cx="90" cy="60" r="44" stroke="rgba(148,163,184,0.16)" strokeWidth="0.9" />
      {/* Glowing emerald, amber, crimson cohort nodes */}
      <circle cx="90" cy="60" r="3.5" fill="#F8FAFC" />
      <circle cx="62" cy="44" r="3" fill="#34D399" />
      <circle cx="118" cy="48" r="2.8" fill="#F59E0B" />
      <circle cx="46" cy="60" r="3.4" fill="#34D399" />
      <circle cx="108" cy="84" r="3.2" fill="#F87171" />
      <circle cx="80" cy="24" r="2.5" fill="#38BDF8" />
    </svg>
  );
}
