import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Eye,
  Info,
  Kanban,
  Plus,
  RotateCcw,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/controls';
import { EnquiryFormModal } from '@/components/crm/EnquiryFormModal';
import { EnquiryDetailModal } from '@/components/crm/EnquiryDetailModal';
import {
  buildDemoEnquiries,
  computeEnquirySummary,
  createEnquiry,
  DEFAULT_ENQUIRY_FILTERS,
  ENQUIRY_MODES,
  ENQUIRY_STAGES,
  filterEnquiries,
  getFollowUpStatus,
  getLocalTodayIso,
  loadEnquiriesFromStorage,
  rescheduleEnquiryFollowUp,
  saveEnquiriesToStorage,
  transitionEnquiryStage,
  updateEnquiry,
} from '@/lib/enquiry';
import { formatIsoDate } from '@/lib/format';
import type {
  Enquiry,
  EnquiryFilters,
  EnquiryFormInput,
  EnquiryStage,
  FollowUpStatus,
} from '@/types/enquiry';

type CrmView = 'board' | 'followups' | 'table';

const STAGE_STYLES: Record<
  EnquiryStage,
  { badge: 'navy' | 'sky' | 'emerald' | 'default'; headerBg: string; dot: string }
> = {
  New: { badge: 'navy', headerBg: 'bg-[#0f2942]/6 border-[#0f2942]/15', dot: 'bg-[#0f2942]' },
  Quoted: { badge: 'sky', headerBg: 'bg-sky-50 border-sky-200', dot: 'bg-sky-600' },
  Won: { badge: 'emerald', headerBg: 'bg-emerald-50 border-emerald-200', dot: 'bg-emerald-600' },
  Lost: { badge: 'default', headerBg: 'bg-slate-100 border-slate-200', dot: 'bg-slate-500' },
};

const FOLLOWUP_BADGE: Record<
  FollowUpStatus,
  { label: string; variant: 'rose' | 'amber' | 'sky' | 'default' }
> = {
  overdue: { label: 'Overdue', variant: 'rose' },
  due_today: { label: 'Due Today', variant: 'amber' },
  upcoming: { label: 'Upcoming', variant: 'sky' },
  closed: { label: 'Closed', variant: 'default' },
};

export function EnquiryTrackerPage() {
  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [view, setView] = useState<CrmView>('board');
  const [filters, setFilters] = useState<EnquiryFilters>({ ...DEFAULT_ENQUIRY_FILTERS });

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Enquiry | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Load once from versioned LocalStorage safely
  useEffect(() => {
    const loaded = loadEnquiriesFromStorage();
    setEnquiries(loaded.enquiries);
    if (loaded.error) {
      setStorageWarning(loaded.error);
    }
  }, []);

  const persist = (nextList: Enquiry[], successMessage: string) => {
    const result = saveEnquiriesToStorage(nextList);
    setEnquiries(nextList);
    if (result.ok) {
      setStorageWarning(null);
      setFeedback({ kind: 'success', message: successMessage });
    } else {
      setStorageWarning(result.error);
      setFeedback({
        kind: 'error',
        message: result.error ?? 'Failed to save changes to local storage.',
      });
    }
  };

  const summary = useMemo(
    () => computeEnquirySummary(enquiries, todayIso),
    [enquiries, todayIso]
  );

  const filtered = useMemo(
    () => filterEnquiries(enquiries, filters, todayIso),
    [enquiries, filters, todayIso]
  );

  const activeDetail = useMemo(
    () => (detailId ? enquiries.find((e) => e.id === detailId) ?? null : null),
    [enquiries, detailId]
  );

  const overdueList = useMemo(
    () =>
      enquiries
        .filter((e) => getFollowUpStatus(e, todayIso) === 'overdue')
        .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate)),
    [enquiries, todayIso]
  );

  const dueTodayList = useMemo(
    () =>
      enquiries
        .filter((e) => getFollowUpStatus(e, todayIso) === 'due_today')
        .sort((a, b) => a.customerName.localeCompare(b.customerName)),
    [enquiries, todayIso]
  );

  const upcomingList = useMemo(
    () =>
      enquiries
        .filter((e) => getFollowUpStatus(e, todayIso) === 'upcoming')
        .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate)),
    [enquiries, todayIso]
  );

  const handleOpenAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (enq: Enquiry) => {
    setDetailId(null);
    setEditing(enq);
    setFormOpen(true);
  };

  const handleFormSubmit = (input: EnquiryFormInput, editingId: string | null) => {
    if (editingId) {
      const next = enquiries.map((e) => (e.id === editingId ? updateEnquiry(e, input) : e));
      persist(next, `Updated enquiry ${editingId}.`);
    } else {
      const created = createEnquiry(input, enquiries.map((e) => e.id));
      persist([created, ...enquiries], `Created enquiry ${created.id} (stage: New).`);
    }
    setFormOpen(false);
    setEditing(null);
  };

  const handleStageChange = (id: string, nextStage: EnquiryStage) => {
    const target = enquiries.find((e) => e.id === id);
    if (!target || target.stage === nextStage) return;
    const next = enquiries.map((e) =>
      e.id === id ? transitionEnquiryStage(e, nextStage) : e
    );
    persist(next, `Moved ${id} to ${nextStage}.`);
  };

  const handleReschedule = (id: string, nextDate: string) => {
    const next = enquiries.map((e) =>
      e.id === id ? rescheduleEnquiryFollowUp(e, nextDate) : e
    );
    persist(next, `Rescheduled follow-up for ${id} to ${nextDate}.`);
  };

  const handleDelete = (id: string) => {
    const next = enquiries.filter((e) => e.id !== id);
    setPendingDeleteId(null);
    if (detailId === id) setDetailId(null);
    persist(next, `Deleted enquiry ${id}.`);
  };

  const handleLoadDemo = () => {
    const demo = buildDemoEnquiries(todayIso);
    const existingIds = new Set(enquiries.map((e) => e.id));
    const uniqueDemo = demo.filter((d) => !existingIds.has(d.id));
    if (uniqueDemo.length === 0) {
      setFeedback({ kind: 'success', message: 'Demonstration enquiries are already loaded.' });
      return;
    }
    persist(
      [...uniqueDemo, ...enquiries],
      `Loaded ${uniqueDemo.length} clearly labeled demonstration enquiries.`
    );
  };

  const hasCustomFilters =
    filters.search !== '' ||
    filters.stage !== 'ALL' ||
    filters.mode !== 'ALL' ||
    filters.followUp !== 'ALL';

  const renderFollowUpGroup = (
    title: string,
    subtitle: string,
    items: Enquiry[],
    accent: 'rose' | 'amber' | 'sky'
  ) => (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <span>{title}</span>
            <Badge variant={accent}>{items.length}</Badge>
          </CardTitle>
          <CardDescription>{subtitle}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500">
            No {title.toLowerCase()} right now.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200/80">
            {items.map((e) => (
              <div
                key={e.id}
                className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">{e.customerName}</span>
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                      {e.id}
                    </code>
                    <Badge variant={STAGE_STYLES[e.stage].badge}>{e.stage}</Badge>
                    {e.isDemo && <Badge variant="amber">Demo</Badge>}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {e.mode} · {e.origin} → {e.destination} · {e.expectedVolume} {e.volumeUnit} · {e.contact}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="date"
                    aria-label={`Reschedule follow-up for ${e.id}`}
                    value={e.followUpDate}
                    onChange={(ev) => {
                      if (ev.target.value) handleReschedule(e.id, ev.target.value);
                    }}
                    className="h-7.5 w-36 text-[11px]"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDetailId(e.id)}
                  >
                    <Eye className="h-3 w-3" />
                    Details
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-5">
      {/* Header Action & Persistence Notice */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0f2942]" />
          <div>
            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
              <span>Local Browser Persistence (Prototype)</span>
              <Badge variant="outline">Today: {formatIsoDate(todayIso)}</Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Enquiries are stored in your browser via LocalStorage (no backend auth or shared
              database). Follow-up aging uses your local calendar date — not the shipment
              dashboard snapshot date.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleLoadDemo}>
            Load Demo Data
          </Button>
          <Button type="button" size="sm" onClick={handleOpenAdd}>
            <Plus className="h-3.5 w-3.5" />
            Add Enquiry
          </Button>
        </div>
      </div>

      {/* Storage warning or confirmation feedback */}
      {storageWarning && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{storageWarning}</span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            feedback.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-700" />
            )}
            {feedback.message}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 5 Dynamic Summary KPI Cards */}
      <section aria-label="Enquiry summary metrics" className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-5">
        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Total Enquiries
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {summary.total}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">{summary.lost} lost</div>
        </Card>

        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Open Enquiries
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-[#0f2942] tabular-nums">
            {summary.open}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">New &amp; Quoted</div>
        </Card>

        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Won Enquiries
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-teal-700 tabular-nums">
            {summary.won}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Excluded from follow-ups</div>
        </Card>

        <button
          type="button"
          onClick={() => setView('followups')}
          className="rounded-xl border border-amber-200/90 bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:bg-amber-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40 cursor-pointer"
        >
          <div className="text-[10px] font-semibold tracking-wide text-amber-800 uppercase">
            Due Today
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-amber-700 tabular-nums">
            {summary.dueToday}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Open follow-ups</div>
        </button>

        <button
          type="button"
          onClick={() => setView('followups')}
          className="col-span-2 rounded-xl border border-rose-200/90 bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:bg-rose-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 md:col-span-1 cursor-pointer"
        >
          <div className="text-[10px] font-semibold tracking-wide text-rose-800 uppercase">
            Overdue Follow-ups
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-rose-700 tabular-nums">
            {summary.overdue}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Before {todayIso}</div>
        </button>
      </section>

      {/* View Switcher & Filters */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex w-fit rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
            {[
              { id: 'board' as const, label: 'Pipeline Board', icon: Kanban },
              {
                id: 'followups' as const,
                label: `Follow-ups (${summary.overdue + summary.dueToday})`,
                icon: CalendarClock,
              },
              { id: 'table' as const, label: 'Table View', icon: Table2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setView(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {view !== 'followups' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  aria-label="Search enquiries"
                  placeholder="Search customer, ID, lane..."
                  value={filters.search}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                  className="pl-8"
                />
              </div>

              <Select
                aria-label="Filter by stage"
                value={filters.stage}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, stage: e.target.value as EnquiryFilters['stage'] }))
                }
                className="w-32"
              >
                <option value="ALL">All Stages</option>
                {ENQUIRY_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter by mode"
                value={filters.mode}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, mode: e.target.value as EnquiryFilters['mode'] }))
                }
                className="w-28"
              >
                <option value="ALL">All Modes</option>
                {ENQUIRY_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter by follow-up status"
                value={filters.followUp}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    followUp: e.target.value as EnquiryFilters['followUp'],
                  }))
                }
                className="w-36"
              >
                <option value="ALL">All Follow-ups</option>
                <option value="overdue">Overdue</option>
                <option value="due_today">Due Today</option>
                <option value="upcoming">Upcoming</option>
                <option value="closed">Closed (Won/Lost)</option>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasCustomFilters}
                onClick={() => setFilters({ ...DEFAULT_ENQUIRY_FILTERS })}
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Honest Empty State when no enquiries exist */}
      {enquiries.length === 0 ? (
        <Card className="p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0f2942]/8 text-[#0f2942]">
            <ClipboardList className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            No enquiries logged yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
            This tracker starts empty so no fabricated customer records are mixed with your
            work. Add your first enquiry to persist it in this browser, or explicitly load
            labeled demonstration records to preview the workflow.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Button type="button" onClick={handleOpenAdd}>
              <Plus className="h-3.5 w-3.5" />
              Add First Enquiry
            </Button>
            <Button type="button" variant="outline" onClick={handleLoadDemo}>
              Load Demo Data
            </Button>
          </div>
        </Card>
      ) : view === 'board' ? (
        /* Pipeline Board (4 stages) */
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
          {ENQUIRY_STAGES.map((stage) => {
            const stageItems = filtered.filter((e) => e.stage === stage);
            const style = STAGE_STYLES[stage];
            return (
              <div
                key={stage}
                className="flex min-h-[260px] flex-col rounded-xl border border-slate-200/90 bg-slate-50/70"
              >
                <div
                  className={`flex items-center justify-between rounded-t-xl border-b px-3.5 py-2.5 ${style.headerBg}`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                    <span className="text-xs font-semibold text-slate-900">{stage}</span>
                  </div>
                  <Badge variant={style.badge}>{stageItems.length}</Badge>
                </div>

                <div className="flex-1 space-y-2.5 p-3">
                  {stageItems.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-white/60 py-6 text-center text-[11px] text-slate-400">
                      No {stage.toLowerCase()} enquiries
                    </div>
                  ) : (
                    stageItems.map((e) => {
                      const fu = getFollowUpStatus(e, todayIso);
                      const fuMeta = FOLLOWUP_BADGE[fu];
                      return (
                        <div
                          key={e.id}
                          className="rounded-lg border border-slate-200 bg-white p-3 shadow-2xs transition-shadow hover:shadow-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailId(e.id)}
                              className="text-left text-xs font-semibold text-slate-900 hover:text-[#0f2942] hover:underline cursor-pointer"
                            >
                              {e.customerName}
                            </button>
                            <code className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[9px] text-slate-500">
                              {e.id}
                            </code>
                          </div>

                          <div className="mt-1 text-[11px] text-slate-600">
                            {e.mode} · {e.origin} → {e.destination}
                          </div>
                          <div className="mt-0.5 text-[11px] font-medium text-slate-800 tabular-nums">
                            {e.expectedVolume} {e.volumeUnit}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                            <Badge variant={fuMeta.variant}>
                              {fuMeta.label} · {formatIsoDate(e.followUpDate)}
                            </Badge>
                            {e.isDemo && <Badge variant="amber">Demo</Badge>}
                          </div>

                          <div className="mt-2 flex items-center gap-1.5">
                            <Select
                              aria-label={`Move ${e.id} to stage`}
                              value={e.stage}
                              onChange={(ev) =>
                                handleStageChange(e.id, ev.target.value as EnquiryStage)
                              }
                              className="h-7 flex-1 text-[11px]"
                            >
                              {ENQUIRY_STAGES.map((st) => (
                                <option key={st} value={st}>
                                  Stage: {st}
                                </option>
                              ))}
                            </Select>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`View details for ${e.id}`}
                              onClick={() => setDetailId(e.id)}
                            >
                              <Eye className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : view === 'followups' ? (
        /* Separate Follow-up Queues */
        <div className="space-y-4">
          {renderFollowUpGroup(
            'Overdue Follow-ups',
            `Open enquiries (New/Quoted) scheduled before ${formatIsoDate(todayIso)}. Won and Lost enquiries are excluded.`,
            overdueList,
            'rose'
          )}
          {renderFollowUpGroup(
            'Due Today',
            `Open enquiries scheduled for ${formatIsoDate(todayIso)}.`,
            dueTodayList,
            'amber'
          )}
          {renderFollowUpGroup(
            'Upcoming Follow-ups',
            `Open enquiries scheduled after ${formatIsoDate(todayIso)}.`,
            upcomingList,
            'sky'
          )}
        </div>
      ) : (
        /* Searchable & Filterable Table View */
        <Card>
          <CardContent className="pt-5">
            {filtered.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
                No enquiries match the active search or filters.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200/80">
                <table className="w-full min-w-[920px] text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2.5 text-left">ID / Customer</th>
                      <th className="px-2.5 py-2.5 text-left">Contact</th>
                      <th className="px-2.5 py-2.5 text-left">Mode · Lane</th>
                      <th className="px-2.5 py-2.5 text-right">Volume</th>
                      <th className="px-2.5 py-2.5 text-left">Follow-up</th>
                      <th className="px-2.5 py-2.5 text-left">Stage</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((e) => {
                      const fu = getFollowUpStatus(e, todayIso);
                      const fuMeta = FOLLOWUP_BADGE[fu];
                      const confirming = pendingDeleteId === e.id;
                      return (
                        <tr key={e.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                              {e.customerName}
                              {e.isDemo && <Badge variant="amber">Demo</Badge>}
                            </div>
                            <div className="text-[10px] text-slate-400">{e.id}</div>
                          </td>
                          <td className="px-2.5 py-2.5 text-slate-600">{e.contact}</td>
                          <td className="px-2.5 py-2.5 text-slate-700">
                            {e.mode} · {e.origin} → {e.destination}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-medium text-slate-900 tabular-nums">
                            {e.expectedVolume} {e.volumeUnit}
                          </td>
                          <td className="px-2.5 py-2.5">
                            <div className="text-slate-700">{formatIsoDate(e.followUpDate)}</div>
                            <Badge variant={fuMeta.variant} className="mt-0.5">
                              {fuMeta.label}
                            </Badge>
                          </td>
                          <td className="px-2.5 py-2.5">
                            <Select
                              aria-label={`Change stage for ${e.id}`}
                              value={e.stage}
                              onChange={(ev) =>
                                handleStageChange(e.id, ev.target.value as EnquiryStage)
                              }
                              className="h-7.5 w-28 text-[11px]"
                            >
                              {ENQUIRY_STAGES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </Select>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {confirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-7 bg-rose-700 px-2 text-[10px] hover:bg-rose-800"
                                  onClick={() => handleDelete(e.id)}
                                >
                                  Confirm
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2 text-[10px]"
                                  onClick={() => setPendingDeleteId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  aria-label={`View ${e.id}`}
                                  onClick={() => setDetailId(e.id)}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  aria-label={`Edit ${e.id}`}
                                  onClick={() => handleOpenEdit(e)}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-rose-700 hover:bg-rose-50"
                                  aria-label={`Delete ${e.id}`}
                                  onClick={() => setPendingDeleteId(e.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <EnquiryFormModal
        open={formOpen}
        editing={editing}
        defaultFollowUpDate={todayIso}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <EnquiryDetailModal
        enquiry={activeDetail}
        todayIso={todayIso}
        onClose={() => setDetailId(null)}
        onEdit={handleOpenEdit}
        onStageChange={handleStageChange}
        onReschedule={handleReschedule}
        onDelete={handleDelete}
      />
    </div>
  );
}
