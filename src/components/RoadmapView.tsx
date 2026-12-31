import { useMemo, useState } from 'react';
import { Check, Circle, Clock, ArrowRight, RotateCcw, TrendingUp, Map as MapIcon } from 'lucide-react';
import { PLATFORM_CAPABILITY_MATRIX, ROADMAP_PHASES } from '../data/roadmapData';
import {
  COMPETITOR_MATRIX,
  MARKET_OPPORTUNITIES,
  MARKET_RECOMMENDATIONS,
} from '../data/marketResearchData';
import type { PlatformTag, RoadmapStatus } from '../types';

interface RoadmapViewProps {
  milestoneStatuses: Record<string, RoadmapStatus>;
  onCycleMilestoneStatus: (milestoneId: string) => void;
  onResetStatuses: () => void;
}

const PLATFORM_FILTERS: Array<'All' | PlatformTag> = ['All', 'Android', 'iOS', 'Windows', 'Core'];

const STATUS_LABELS: Record<RoadmapStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  done: 'Done',
};

export function RoadmapView({
  milestoneStatuses,
  onCycleMilestoneStatus,
  onResetStatuses,
}: RoadmapViewProps) {
  const [subTab, setSubTab] = useState<'roadmap' | 'research'>('roadmap');
  const [platformFilter, setPlatformFilter] = useState<'All' | PlatformTag>('All');
  const [researchFilter, setResearchFilter] = useState<'all' | 'built' | 'recommended' | 'platform_gated'>('all');

  const allMilestones = useMemo(() => ROADMAP_PHASES.flatMap((p) => p.milestones), []);

  const stats = useMemo(() => {
    let done = 0;
    let inProgress = 0;
    let planned = 0;
    for (const m of allMilestones) {
      const st = milestoneStatuses[m.id] ?? m.defaultStatus;
      if (st === 'done') done += 1;
      else if (st === 'in_progress') inProgress += 1;
      else planned += 1;
    }
    return { total: allMilestones.length, done, inProgress, planned };
  }, [allMilestones, milestoneStatuses]);

  const progressPct = Math.round((stats.done / Math.max(1, stats.total)) * 100);

  const visibleRecommendations = useMemo(
    () =>
      MARKET_RECOMMENDATIONS.filter(
        (rec) => researchFilter === 'all' || rec.status === researchFilter
      ),
    [researchFilter]
  );

  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-[#f6f7f9] pb-20 md:pb-12">
      <div className="max-w-6xl mx-auto px-4 lg:px-8 py-8 lg:py-10 space-y-8">
        {/* Sub-view Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              {subTab === 'roadmap' ? 'Product & Cross-Platform Roadmap' : 'Market Research & Feature Strategy'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
              {subTab === 'roadmap'
                ? 'A practical 20-week plan to ship a unified SMS and WhatsApp-style chat app that auto-groups OTPs, family, friends, bank alerts, and spam across Android, iOS, and Windows.'
                : 'Competitive analysis of Microsoft SMS Organizer, Google Messages (RCS), WhatsApp, Signal, Beeper, and Truecaller — highlighting what Postline already ships and what to add next.'}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/80 shrink-0 w-fit">
            <button
              type="button"
              onClick={() => setSubTab('roadmap')}
              aria-pressed={subTab === 'roadmap'}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'roadmap'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Roadmap
            </button>
            <button
              type="button"
              onClick={() => setSubTab('research')}
              aria-pressed={subTab === 'research'}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'research'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              Market Research
            </button>
          </div>
        </div>

        {subTab === 'research' ? (
          <div className="space-y-8">
            {/* Key Market Opportunities */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {MARKET_OPPORTUNITIES.map((opp) => (
                <article
                  key={opp.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
                      {opp.source}
                    </div>
                    <h2 className="text-base font-bold text-slate-900 mt-1.5 leading-snug">
                      {opp.title}
                    </h2>
                    <p className="text-sm text-slate-600 mt-2 leading-relaxed">{opp.summary}</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-700 leading-relaxed">
                    <span className="font-semibold text-slate-900">Why it matters: </span>
                    {opp.implication}
                  </div>
                </article>
              ))}
            </section>

            {/* Competitor Benchmark Matrix */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-200">
                <h2 className="text-lg font-bold text-slate-900">Competitor Feature Comparison</h2>
                <p className="text-sm text-slate-600 mt-1">
                  How Postline positions itself between carrier SMS organizers and internet chat apps.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[780px]">
                  <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Capability</th>
                      <th className="px-4 py-3 text-teal-900 bg-teal-50/70">Postline</th>
                      <th className="px-4 py-3">SMS Organizer</th>
                      <th className="px-4 py-3">Google Messages</th>
                      <th className="px-4 py-3">WhatsApp</th>
                      <th className="px-4 py-3">Signal</th>
                      <th className="px-4 py-3">Beeper</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {COMPETITOR_MATRIX.map((row) => (
                      <tr key={row.feature} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3 font-medium text-slate-900">{row.feature}</td>
                        <td className="px-4 py-3 font-semibold text-teal-900 bg-teal-50/40">{row.postline}</td>
                        <td className="px-4 py-3">{row.smsOrganizer}</td>
                        <td className="px-4 py-3">{row.googleMessages}</td>
                        <td className="px-4 py-3">{row.whatsapp}</td>
                        <td className="px-4 py-3">{row.signal}</td>
                        <td className="px-4 py-3">{row.beeper}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Prioritized Feature Recommendations */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Recommended Features Backlog</h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Actionable features identified from competitor gaps and 2025–2026 messaging trends.
                  </p>
                </div>
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 w-fit">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'built', label: 'Built now' },
                      { id: 'recommended', label: 'Recommended' },
                      { id: 'platform_gated', label: 'Platform-gated' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setResearchFilter(f.id)}
                      aria-pressed={researchFilter === f.id}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        researchFilter === f.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {visibleRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <h3 className="text-sm font-semibold text-slate-900">{rec.title}</h3>
                        <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                        <span className="text-xs text-slate-500">Inspired by {rec.inspiredBy}</span>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">{rec.summary}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-medium text-slate-700">Next step: </span>
                        {rec.nextStep}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${
                          rec.status === 'built'
                            ? 'bg-teal-50 text-teal-800 border-teal-200'
                            : rec.status === 'recommended'
                            ? 'bg-amber-50 text-amber-900 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {rec.status === 'built'
                          ? 'Built in Postline'
                          : rec.status === 'recommended'
                          ? 'Recommended next'
                          : 'Platform-gated'}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">{rec.impact} impact</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Summary Metrics */}
            <section className="flex flex-wrap items-center justify-between gap-6 border-y border-slate-200 py-4">
              <div className="flex flex-wrap items-center gap-8">
                <div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {stats.done}/{stats.total}
                  </div>
                  <div className="text-xs text-slate-500">Milestones done</div>
                </div>
                <div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-teal-800">
                    {progressPct}%
                  </div>
                  <div className="text-xs text-slate-500">Phase completion</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onResetStatuses}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset progress
              </button>
            </section>

            {/* Progress Track & Platform Filter */}
            <section className="space-y-4">
              <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden" aria-hidden="true">
                <div
                  className="h-full bg-teal-700 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 w-fit">
                  {PLATFORM_FILTERS.map((pf) => (
                    <button
                      key={pf}
                      type="button"
                      onClick={() => setPlatformFilter(pf)}
                      aria-pressed={platformFilter === pf}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        platformFilter === pf
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {pf}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-500">
                  Click any milestone status to cycle Planned → In progress → Done.
                </p>
              </div>
            </section>

            {/* Architecture Flow Strip */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">
                Recommended Shared Architecture
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 md:gap-6 items-stretch">
                {[
                  {
                    step: '1. Message Sources',
                    detail: 'Carrier SMS (Android role) + Apple Filter Ext. + E2EE Chat WebSocket',
                  },
                  {
                    step: '2. On-Device Classifier',
                    detail: 'Sender rules → Spam check → OTP/Bank parser → Local ML intent model',
                  },
                  {
                    step: '3. Local Encrypted Store',
                    detail: 'SQLite (native) or IndexedDB (PWA) so bank/OTP texts stay private',
                  },
                  {
                    step: '4. Cross-Platform UI',
                    detail: 'Shared React / React Native inbox for Android, Windows, iOS & Web',
                  },
                ].map((node, i, arr) => (
                  <div key={node.step} className="relative flex flex-col justify-between p-4 rounded-lg bg-slate-50 border border-slate-200/80">
                    <div>
                      <div className="text-xs font-semibold text-teal-800">{node.step}</div>
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{node.detail}</p>
                    </div>
                    {i < arr.length - 1 && (
                      <ArrowRight
                        className="hidden md:block h-4 w-4 text-slate-400 absolute -right-5 top-1/2 -translate-y-1/2 z-10"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Phased Milestones */}
            <section className="space-y-6">
              {ROADMAP_PHASES.map((phase) => {
                const visibleMilestones = phase.milestones.filter(
                  (m) => platformFilter === 'All' || m.platforms.includes(platformFilter)
                );
                if (visibleMilestones.length === 0) return null;

                return (
                  <article key={phase.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-teal-800">{phase.index}.</span>
                          <span>{phase.timeframe}</span>
                        </div>
                        <h2 className="text-lg font-bold text-slate-900 mt-1">{phase.title}</h2>
                        <p className="text-sm text-slate-600 mt-1 max-w-3xl leading-relaxed">{phase.goal}</p>
                      </div>
                      <div className="text-xs text-slate-500 sm:text-right shrink-0 max-w-xs">
                        <span className="font-medium text-slate-700">Deliverable: </span>
                        {phase.deliverable}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {visibleMilestones.map((m) => {
                        const status = milestoneStatuses[m.id] ?? m.defaultStatus;
                        return (
                          <div
                            key={m.id}
                            className="px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <h3 className="text-sm font-semibold text-slate-900">{m.title}</h3>
                                <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                                <span className="text-xs text-slate-500 font-mono tabular-nums">{m.effort}</span>
                              </div>
                              <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                                {m.description}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                                <span>{m.platforms.join(', ')}</span>
                                <span aria-hidden="true">/</span>
                                <span>{m.techStack}</span>
                              </div>
                              {m.caveat && (
                                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-md px-3 py-1.5 inline-block mt-1">
                                  Platform note: {m.caveat}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => onCycleMilestoneStatus(m.id)}
                              aria-label={`Change status for ${m.title} (currently ${STATUS_LABELS[status]})`}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                                status === 'done'
                                  ? 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                                  : status === 'in_progress'
                                  ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              {status === 'done' ? (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : status === 'in_progress' ? (
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {STATUS_LABELS[status]}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </section>

            {/* Cross-Platform Capability Matrix */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-5 border-b border-slate-200">
                <h2 className="text-lg font-bold text-slate-900">
                  Platform Capability Matrix
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Operating systems treat carrier SMS very differently — plan the right distribution strategy per platform before writing native code.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[680px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-6 py-3">Capability</th>
                      <th className="px-4 py-3">Web / PWA</th>
                      <th className="px-4 py-3">Android</th>
                      <th className="px-4 py-3">iOS</th>
                      <th className="px-4 py-3">Windows</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {PLATFORM_CAPABILITY_MATRIX.map((row) => (
                      <tr key={row.capability} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3.5">
                          <div className="font-medium text-slate-900">{row.capability}</div>
                          {row.note && (
                            <div className="text-xs text-slate-500 mt-0.5">{row.note}</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs">{row.pwa}</td>
                        <td className="px-4 py-3.5 text-xs font-medium text-slate-900">{row.android}</td>
                        <td className="px-4 py-3.5 text-xs">{row.ios}</td>
                        <td className="px-4 py-3.5 text-xs">{row.windows}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
