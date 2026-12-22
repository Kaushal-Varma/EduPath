import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUpRight,
  Bell,
  ChevronDown,
  Compass,
  Layers,
  Play,
  Plus,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { edupathApi } from './api/client';
import GlassSurface from './components/reactbits/GlassSurface';
import BorderGlow from './components/reactbits/BorderGlow';
import ActivityRibbon from './components/reactbits/ActivityRibbon';
import OrbitalGlobeCanvas from './components/OrbitalGlobeCanvas';
import {
  ModelWireframeArt,
  PriorityAtmosphereArt,
  RiskRadarArt,
} from './components/MiniArtworks';
import OverviewAnalytics from './components/OverviewAnalytics';
import TriageView from './components/TriageView';
import ProfileView from './components/ProfileView';
import SimulatorView from './components/SimulatorView';
import ModelDataView from './components/ModelDataView';
import FeedbackView from './components/FeedbackView';

const NAV_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'triage', label: 'Student Triage' },
  { id: 'profile', label: 'Student Profile' },
  { id: 'simulator', label: 'Simulator' },
  { id: 'model', label: 'Model & Data' },
  { id: 'feedback', label: 'Feedback Loop' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [impact, setImpact] = useState(null);
  const [highRisk, setHighRisk] = useState(null);
  const [triageData, setTriageData] = useState(null);
  const [triageFilters, setTriageFilters] = useState({
    riskLevel: 'ALL',
    course: '',
    search: '',
    sortBy: 'risk_probability_pct',
    sortDir: 'desc',
    page: 1,
    limit: 12,
  });

  const [selectedStudentId, setSelectedStudentId] = useState('EDU-0001');
  const [profileData, setProfileData] = useState(null);
  const [simInputs, setSimInputs] = useState({
    sem1_approved: 0,
    sem1_evaluations: 0,
    units_skipped: 0,
    tuition_up_to_date: 1,
  });
  const [simResult, setSimResult] = useState(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [toasts, setToasts] = useState([]);
  const simDebounceRef = useRef(null);

  const pushToast = useCallback((message, isError = false) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const refreshCore = useCallback(async () => {
    try {
      const [ov, imp, hr] = await Promise.all([
        edupathApi.getOverview(),
        edupathApi.getImpact(),
        edupathApi.getHighRisk(),
      ]);
      setOverview(ov);
      setImpact(imp);
      setHighRisk(hr);
    } catch (err) {
      pushToast(`Backend unreachable: ${err.message}`, true);
    }
  }, [pushToast]);

  const loadStudent = useCallback(
    async (studentId) => {
      try {
        const data = await edupathApi.getStudentProfile(studentId);
        setProfileData(data);
        const s = data.student;
        setSimInputs({
          sem1_approved: Number(s.sem1_approved || 0),
          sem1_evaluations: Number(s.sem1_evaluations || 0),
          units_skipped: Number(s.sem1_without_eval || 0),
          tuition_up_to_date: Number(s.tuition_up_to_date ?? 1),
        });
      } catch (err) {
        pushToast(`Failed to load ${studentId}: ${err.message}`, true);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    refreshCore();
    loadStudent('EDU-0001');
  }, [refreshCore, loadStudent]);

  useEffect(() => {
    if (activeTab === 'triage') {
      edupathApi
        .getStudents(triageFilters)
        .then(setTriageData)
        .catch((err) => pushToast(err.message, true));
    }
  }, [activeTab, triageFilters, pushToast]);

  useEffect(() => {
    if (activeTab !== 'simulator') return;
    clearTimeout(simDebounceRef.current);
    simDebounceRef.current = setTimeout(() => {
      edupathApi
        .simulate({ student_id: selectedStudentId, ...simInputs })
        .then(setSimResult)
        .catch((err) => pushToast(err.message, true));
    }, 180);
    return () => clearTimeout(simDebounceRef.current);
  }, [activeTab, selectedStudentId, simInputs, pushToast]);

  const openStudentProfile = (studentId) => {
    setSelectedStudentId(studentId);
    loadStudent(studentId);
    setActiveTab('profile');
  };

  const handleGlobalSearchSubmit = (e) => {
    e.preventDefault();
    setTriageFilters((f) => ({ ...f, search: searchQuery.trim(), page: 1 }));
    setActiveTab('triage');
  };

  const totalStudents = overview?.total_students ?? 794;
  const highRiskCount = overview?.high_risk_count ?? 247;
  const pendingCount = highRisk?.pending_count ?? 246;
  const winner = overview?.model_metrics?.winner || {
    f2_score: 87.0,
    recall: 88.0,
    precision: 83.3,
    roc_auc: 94.5,
    accuracy: 88.4,
  };
  const firstPriority = highRisk?.students?.[0]?.student_id || 'EDU-0001';

  const ribbonItems = [
    {
      label: 'Trained Records',
      value: `${overview?.model_metrics?.train_records_known_outcomes ?? 3630}`,
      status: 'COMPLETE',
      meta: 'Known outcomes',
    },
    {
      label: 'Enrolled Scored',
      value: `${totalStudents}`,
      status: 'COMPLETE',
      meta: `${overview?.total_courses ?? 17} programs`,
    },
    {
      label: 'High-Risk (>70%)',
      value: `${highRiskCount}`,
      status: 'IN PROGRESS',
      meta: `${pendingCount} pending review`,
    },
    {
      label: 'ROC-AUC Score',
      value: `${winner.roc_auc}%`,
      status: 'NOMINAL',
      meta: 'Unseen test n=726',
    },
  ];

  return (
    <div className="min-h-screen bg-[#030508] p-2 sm:p-4 md:p-5">
      {/* Outer NOVA Rounded Obsidian Viewport Frame */}
      <div className="relative mx-auto max-w-[1440px] min-h-[calc(100vh-2.5rem)] rounded-3xl border border-white/10 overflow-hidden bg-gradient-to-b from-[#05070B] via-[#070A10] to-[#0A0D14] shadow-[0_30px_90px_rgba(0,0,0,0.85)]">
        {/* Background Orbital Hero Atmosphere (Strongest on Overview, subtle ambient elsewhere) */}
        <div
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            activeTab === 'overview' ? 'opacity-100' : 'opacity-30'
          }`}
        >
          <OrbitalGlobeCanvas />
          <div className="absolute inset-0 bg-gradient-to-r from-[#05070B] via-[#05070B]/70 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#05070B] via-transparent to-[#05070B]/50" />
        </div>

        {/* Content Foreground */}
        <div className="relative z-10 flex flex-col min-h-[calc(100vh-2.5rem)] p-4 sm:p-6">
          {/* Top Floating Header */}
          <header className="flex flex-wrap items-center justify-between gap-4">
            {/* Left Brand Lockup */}
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-3 text-left cursor-pointer group"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 group-hover:border-[#34D399]/60 transition">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
                  <path
                    d="M12 5.5C9.8 4 6.6 3.5 3.5 3.9V18.2C6.6 17.8 9.8 18.3 12 19.8C14.2 18.3 17.4 17.8 20.5 18.2V3.9C17.4 3.5 14.2 4 12 5.5Z"
                    stroke="#F8FAFC"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                  <path d="M12 5.5V19.8" stroke="#34D399" strokeWidth="1.5" />
                </svg>
              </div>
              <div>
                <div className="font-display text-sm font-bold tracking-[0.28em] text-white">
                  EDUPATH
                </div>
                <div className="text-[9px] font-semibold uppercase tracking-[0.24em] text-[#34D399]">
                  EARLY WARNING
                </div>
              </div>
            </button>

            {/* Center Frosted Glass Pill Navigation */}
            <GlassSurface
              width="auto"
              height="auto"
              borderRadius={38}
              tint="#0C1119"
              tintOpacity={0.55}
              frost={10}
              intro={false}
              adaptive={false}
              className="max-w-full"
            >
              <nav className="flex items-center gap-1 px-2 py-1.5 overflow-x-auto">
                {NAV_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                        active
                          ? 'bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>
            </GlassSurface>

            {/* Right Utility Pills: Search, Bell, Avatar */}
            <div className="flex items-center gap-2.5">
              {searchOpen && (
                <form onSubmit={handleGlobalSearchSubmit}>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ID, course, SHAP…"
                    autoFocus
                    className="w-40 sm:w-52 rounded-full border border-white/15 bg-[#0A0D14]/90 px-3.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#34D399] outline-none"
                  />
                </form>
              )}

              <GlassSurface width={38} height={38} borderRadius={19} tint="#0C1119" tintOpacity={0.55} frost={10} intro={false} adaptive={false}>
                <button
                  type="button"
                  onClick={() => setSearchOpen((s) => !s)}
                  title="Search Student ID or Course"
                  className="flex h-9 w-9 items-center justify-center text-slate-200 hover:text-white cursor-pointer"
                >
                  <Search className="h-4 w-4" />
                </button>
              </GlassSurface>

              <GlassSurface width={38} height={38} borderRadius={19} tint="#0C1119" tintOpacity={0.55} frost={10} intro={false} adaptive={false}>
                <button
                  type="button"
                  onClick={() => {
                    setTriageFilters((f) => ({ ...f, riskLevel: 'High', page: 1 }));
                    setActiveTab('triage');
                  }}
                  title={`${pendingCount} High-Risk Students Pending Review`}
                  className="relative flex h-9 w-9 items-center justify-center text-slate-200 hover:text-white cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  <span className="absolute top-1.5 right-2 h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_8px_#f87171]" />
                </button>
              </GlassSurface>

              <GlassSurface width="auto" height={38} borderRadius={19} tint="#0C1119" tintOpacity={0.55} frost={10} intro={false} adaptive={false}>
                <button
                  type="button"
                  onClick={() => setActiveTab('feedback')}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-200 hover:text-white cursor-pointer"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#34D399] to-sky-500 text-[10px] font-bold text-[#05070B]">
                    DA
                  </span>
                  <span className="hidden sm:inline font-medium">Dr. Admin</span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>
              </GlassSurface>
            </div>
          </header>

          {/* Main Body with Left Vertical Rail */}
          <div className="mt-6 flex-1 flex gap-4 sm:gap-6">
            {/* Left Vertical Navigation Rail */}
            <aside className="hidden md:flex flex-col items-center justify-between py-4 w-8 shrink-0">
              <div className="flex flex-col items-center gap-3">
                {NAV_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    title={t.label}
                    onClick={() => setActiveTab(t.id)}
                    className={`h-2 w-2 rounded-full transition cursor-pointer ${
                      activeTab === t.id
                        ? 'bg-[#34D399] scale-125 shadow-[0_0_10px_#34D399]'
                        : 'bg-white/25 hover:bg-white/60'
                    }`}
                  />
                ))}
              </div>
              <div className="flex-1 w-px border-l border-dashed border-white/15 my-4" />
              <button
                type="button"
                title="Jump to Interactive Simulator"
                onClick={() => setActiveTab('simulator')}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white hover:border-[#34D399] hover:text-[#34D399] transition cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 ml-0.5" />
              </button>
            </aside>

            {/* Active Workspace View */}
            <main className="flex-1 min-w-0">
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Hero Row: Left Headline + Center Floating Callout + Right Vertical Stats Rail */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pt-2 sm:pt-6">
                    {/* Left Hero Typography */}
                    <div className="lg:col-span-7 space-y-5">
                      <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 backdrop-blur-md">
                        <span className="h-2 w-2 rounded-full bg-[#34D399] animate-pulse shadow-[0_0_8px_#34D399]" />
                        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-200">
                          SYSTEM STATUS • ON TRACK
                        </span>
                      </div>

                      <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-bold uppercase tracking-tight leading-[1.03] text-white">
                        PREDICT.
                        <br />
                        UNDERSTAND.
                        <br />
                        INTERVENE.
                      </h1>

                      <p className="max-w-lg text-sm sm:text-base text-[#94A3B8] leading-relaxed">
                        Spotting at-risk learners after Semester 1 across {overview?.total_courses ?? 17} programs with Random Forest explainability and targeted outreach.
                      </p>

                      {/* Primary + Secondary CTA Row */}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <BorderGlow
                          borderRadius={999}
                          backgroundColor="#05070B"
                          colors={['#38bdf8', '#34d399', '#94a3b8']}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setTriageFilters((f) => ({ ...f, riskLevel: 'High', page: 1 }));
                              setActiveTab('triage');
                            }}
                            className="inline-flex items-center gap-2.5 rounded-full bg-white px-6 py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#05070B] hover:bg-slate-200 transition cursor-pointer"
                          >
                            OPEN TRIAGE <ArrowUpRight className="h-4 w-4" />
                          </button>
                        </BorderGlow>

                        <button
                          type="button"
                          onClick={() => setActiveTab('simulator')}
                          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-6 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-white hover:bg-white/12 transition cursor-pointer backdrop-blur-md"
                        >
                          VIEW SIMULATOR <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Center-Right Floating Callout Badge + Right Vertical Stats Rail */}
                    <div className="lg:col-span-5 flex flex-col sm:flex-row lg:justify-end items-start sm:items-center gap-5">
                      <GlassSurface
                        width="auto"
                        height="auto"
                        tint="#0C1119"
                        tintOpacity={0.55}
                        frost={10}
                        intro={false}
                        adaptive={false}
                        borderRadius={16}
                        className="cursor-pointer hover:border-[#34D399]/50 transition"
                        onClick={() => {
                          setTriageFilters((f) => ({ ...f, riskLevel: 'High', page: 1 }));
                          setActiveTab('triage');
                        }}
                      >
                        <div className="px-4 py-3">
                          <div className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#34D399]">
                            TARGET / HIGH-RISK (&gt;70%)
                          </div>
                          <div className="font-display text-sm font-bold text-white mt-0.5">
                            {highRiskCount} STUDENTS FLAGGED
                          </div>
                          <div className="text-[10px] font-mono-tab text-[#94A3B8] mt-0.5">
                            {pendingCount} PENDING ADVISOR REVIEW
                          </div>
                        </div>
                      </GlassSurface>

                      {/* Right Vertical KPI Stats Rail */}
                      <GlassSurface width={160} height="auto" tint="#0C1119" tintOpacity={0.55} frost={10} intro={false} adaptive={false} borderRadius={22} className="w-full sm:w-40">
                        <div className="w-full p-4 divide-y divide-white/10 text-center space-y-3">
                          <div className="pb-3">
                            <Users className="h-4 w-4 text-slate-300 mx-auto mb-1.5" />
                            <div className="font-display text-2xl font-bold text-white tabular-nums">
                              {totalStudents}
                            </div>
                            <div className="text-[9.5px] uppercase tracking-[0.16em] text-[#94A3B8]">
                              ENROLLED SCORED
                            </div>
                          </div>
                          <div className="pb-3">
                            <Activity className="h-4 w-4 text-rose-400 mx-auto mb-1.5" />
                            <div className="font-display text-2xl font-bold text-white tabular-nums">
                              {highRiskCount}
                            </div>
                            <div className="text-[9.5px] uppercase tracking-[0.16em] text-[#94A3B8]">
                              HIGH-RISK (&gt;70%)
                            </div>
                          </div>
                          <div>
                            <Compass className="h-4 w-4 text-[#34D399] mx-auto mb-1.5" />
                            <div className="font-display text-2xl font-bold text-white tabular-nums">
                              {winner.roc_auc}%
                            </div>
                            <div className="text-[9.5px] uppercase tracking-[0.16em] text-[#94A3B8]">
                              ROC-AUC SCORE
                            </div>
                          </div>
                        </div>
                      </GlassSurface>
                    </div>
                  </div>

                  {/* Bottom 4-Column Bento Grid + Far-Right Scroll Card */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-4 pt-4">
                    {/* Card 1: Model Status */}
                    <div className="xl:col-span-3">
                      <BorderGlow borderRadius={24} backgroundColor="#0A0D14" className="h-full">
                        <div className="p-4 h-full flex flex-col justify-between gap-3">
                          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.18em]">
                            <span className="text-[#94A3B8]">MODEL STATUS</span>
                            <span className="font-mono-tab text-white">RF</span>
                          </div>

                          <ModelWireframeArt />

                          <div>
                            <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                              RANDOM FOREST (n={overview?.model_metrics?.test_size ?? 726})
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#34D399] mt-0.5">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                              READY · {winner.f2_score}% F2 · {winner.recall}% RECALL
                            </div>
                            <div className="mt-2.5 flex items-center gap-2">
                              <div className="h-1 flex-1 rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#34D399]"
                                  style={{ width: `${winner.accuracy}%` }}
                                />
                              </div>
                              <span className="font-mono-tab text-[10px] font-semibold text-white">
                                {winner.accuracy}%
                              </span>
                            </div>
                          </div>
                        </div>
                      </BorderGlow>
                    </div>

                    {/* Card 2: Next Priority Alert */}
                    <div className="xl:col-span-3">
                      <BorderGlow borderRadius={24} backgroundColor="#0A0D14" className="h-full">
                        <div className="p-4 h-full flex flex-col justify-between gap-3">
                          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.18em]">
                            <span className="text-[#94A3B8]">PRIORITY QUEUE</span>
                            <span className="font-mono-tab text-rose-300">{pendingCount} PENDING</span>
                          </div>

                          <PriorityAtmosphereArt />

                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                                {firstPriority} (&gt;70% RISK)
                              </div>
                              <div className="text-[10px] text-[#94A3B8] mt-0.5">
                                LIVE SHAP &amp; SMTP ALERT
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openStudentProfile(firstPriority)}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 border border-white/15 text-white hover:bg-white hover:text-[#05070B] transition cursor-pointer"
                            >
                              <ArrowUpRight className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </BorderGlow>
                    </div>

                    {/* Card 3: Risk Scan */}
                    <div className="xl:col-span-2">
                      <BorderGlow borderRadius={24} backgroundColor="#0A0D14" className="h-full">
                        <div className="p-4 h-full flex flex-col justify-between gap-2">
                          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.18em]">
                            <span className="text-[#94A3B8]">RISK SCAN</span>
                            <span className="font-mono-tab text-[#34D399]">LIVE</span>
                          </div>

                          <RiskRadarArt />

                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="font-display text-base font-bold text-white leading-none">
                                {overview?.total_courses ?? 17}
                              </div>
                              <div className="text-[9.5px] uppercase tracking-wider text-[#94A3B8] mt-1">
                                PROGRAMS SCANNED
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('model')}
                              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-white hover:text-[#05070B] transition cursor-pointer"
                            >
                              VIEW <ArrowUpRight className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </BorderGlow>
                    </div>

                    {/* Card 4: ActivityRibbon */}
                    <div className="xl:col-span-3">
                      <BorderGlow borderRadius={24} backgroundColor="#0A0D14" className="h-full">
                        <div className="p-4 h-full flex flex-col justify-between gap-2">
                          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.18em]">
                            <span className="text-[#94A3B8]">ACTIVITY RIBBON</span>
                            <span className="font-mono-tab text-[#34D399]">LIVE</span>
                          </div>
                          <ActivityRibbon items={ribbonItems} color="#34d399" width={360} height={105} />
                        </div>
                      </BorderGlow>
                    </div>

                    {/* Far-Right Slim Scroll Card */}
                    <div className="xl:col-span-1">
                      <GlassSurface
                        width="100%"
                        height="100%"
                        tint="#0C1119"
                        tintOpacity={0.55}
                        frost={10}
                        intro={false}
                        adaptive={false}
                        borderRadius={24}
                        className="h-full min-h-[140px] cursor-pointer hover:border-[#34D399]/50 transition"
                        onClick={() =>
                          document
                            .getElementById('overview-analytics')
                            ?.scrollIntoView({ behavior: 'smooth' })
                        }
                      >
                        <div className="w-full h-full p-3 flex xl:flex-col items-center justify-between xl:justify-end gap-3 text-center">
                          <Layers className="h-4 w-4 text-sky-400 xl:mb-auto xl:mt-2" />
                          <span className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-slate-300 leading-tight">
                            SCROLL TO EXPLORE
                          </span>
                          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white">
                            <ArrowDown className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </GlassSurface>
                    </div>
                  </div>

                  {/* Detailed Overview Analytics (LiquidDrag + RF Performance + Donut) */}
                  <OverviewAnalytics
                    overview={overview}
                    highRisk={highRisk}
                    onSelectStudent={openStudentProfile}
                    onOpenTriageHigh={() => {
                      setTriageFilters((f) => ({ ...f, riskLevel: 'High', page: 1 }));
                      setActiveTab('triage');
                    }}
                  />
                </div>
              )}

              {activeTab === 'triage' && (
                <TriageView
                  triageData={triageData}
                  highRisk={highRisk}
                  filters={triageFilters}
                  onChangeFilters={setTriageFilters}
                  onInspectStudent={openStudentProfile}
                  onBulkAlerts={async () => {
                    const res = await edupathApi.triggerBulkHighRisk();
                    pushToast(
                      `Sent ${res.sent_count} real alert emails (${res.emails_found} linked; ${res.skipped_no_email} unlinked).`
                    );
                    await refreshCore();
                    const updated = await edupathApi.getStudents(triageFilters);
                    setTriageData(updated);
                  }}
                />
              )}

              {activeTab === 'profile' && (
                <ProfileView
                  profileData={profileData}
                  onSendEmail={async (studentId, recipientEmail) => {
                    if (!recipientEmail.trim()) {
                      pushToast('Enter a recipient email address first.', true);
                      return;
                    }
                    const res = await edupathApi.triggerAlert({
                      student_id: studentId,
                      recipient_email: recipientEmail.trim(),
                      channel: 'Email',
                    });
                    pushToast(`Real email sent to ${res.recipient_email} & logged in edupath.db`);
                    await Promise.all([loadStudent(studentId), refreshCore()]);
                  }}
                  onApproveIntervention={async (studentId, note) => {
                    await edupathApi.saveIntervention({
                      student_id: studentId,
                      action: 'Approved',
                      teacher_note: note,
                      teacher_name: 'Prof. Advisor',
                    });
                    pushToast(`Intervention approved for ${studentId}`);
                    await Promise.all([loadStudent(studentId), refreshCore()]);
                  }}
                />
              )}

              {activeTab === 'simulator' && (
                <SimulatorView
                  student={profileData?.student}
                  simInputs={simInputs}
                  simResult={simResult}
                  onChangeInputs={setSimInputs}
                  onRecommendPlan={async () => {
                    await edupathApi.saveIntervention({
                      student_id: selectedStudentId,
                      action: 'Approved',
                      teacher_note: `What-If target: ${simInputs.sem1_approved} Sem-1 approved, tuition=${
                        simInputs.tuition_up_to_date ? 'OK' : 'Overdue'
                      }`,
                      teacher_name: 'Prof. Advisor',
                    });
                    pushToast(`Recovery plan saved for ${selectedStudentId}`);
                    await refreshCore();
                  }}
                />
              )}

              {activeTab === 'model' && <ModelDataView overview={overview} />}

              {activeTab === 'feedback' && (
                <FeedbackView
                  impact={impact}
                  highRisk={highRisk}
                  onRecordOutcome={async (studentId, outcome) => {
                    await edupathApi.saveOutcome({ student_id: studentId, outcome });
                    pushToast(`Recorded "${outcome}" for ${studentId}`);
                    await refreshCore();
                  }}
                  onRetrain={async () => {
                    const res = await edupathApi.retrain();
                    pushToast(res.message || 'Drift check logged in model_runs.');
                  }}
                />
              )}
            </main>
          </div>
        </div>
      </div>

      {/* Toast Container */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border px-4 py-3 text-xs shadow-2xl backdrop-blur-md ${
              t.isError
                ? 'border-rose-500/40 bg-[#180B0E]/95 text-rose-100'
                : 'border-[#34D399]/40 bg-[#0A1412]/95 text-slate-100'
            }`}
          >
            <div className="flex items-center gap-2">
              <Sparkles className={`h-3.5 w-3.5 shrink-0 ${t.isError ? 'text-rose-400' : 'text-[#34D399]'}`} />
              <span>{t.message}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
