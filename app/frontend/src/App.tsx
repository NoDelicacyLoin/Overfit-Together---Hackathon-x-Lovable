import { applyEvidenceWorkflow } from "./evidence-workflow";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  Database,
  PanelsTopLeft,
  SlidersHorizontal,
  FileText,
  ListChecks,
  RotateCcw,
  Trash2,
  Download,
  Printer,
  ChevronDown,
  Check,
  LoaderCircle,
  X,
} from "lucide-react";
import { createDemoBundle, aggregateEvaluations } from "../../shared/domain";
import type {
  Bundle,
  Evaluation,
  MetricId,
  MetricRecord,
  CharterClause,
} from "../../shared/domain";
import { buildBriefPayload, requestBrief, createTemplateBrief } from "./api/brief";
import type { Brief } from "./api/brief";
import {
  readState,
  saveState,
  emptyState,
  currentEvaluations,
  withSnapshots,
  addMemo,
  buildAuditExport,
  auditEvent,
  download,
} from "./state";
import type { AppState, SavedWorkspace } from "./state";
import { Badge, EvidenceDrawer } from "./ui";
import { ClarityMark } from "./display";
import { PortfolioEvidence } from "./PortfolioEvidence";
import { DataPrep } from "./DataPrep";
import type { ImportConfirmation } from "./DataPrep";
import { InputsEditor, CharterEditor } from "./InputsEditor";
import { useDialogFocus } from "./useDialogFocus";
import {
  DecisionBoard,
  PilotReview,
  CostReview,
  EvidenceResponsibilities,
} from "./ReviewDesk";
import { DepartmentReport, PortfolioReportView, HumanReview } from "./Reports";
import {
  DEFAULT_COLLABORATION,
  DEMO_PERSONAS,
  getActivePersona,
  workspaceActions,
  actionNeedsReview,
  actionSummary,
} from "./collaboration";
import type { CollaborationState } from "./collaboration";
import { PersonaMenu, ActionsDesk, ActionLaunch } from "./Collaboration.tsx";
import type { EvidenceReview, PortfolioReport } from "../../shared/domain/product";
import { EvidencePlan } from "./EvidencePlan";
import { pilotContext, fieldNames } from "../../shared/domain/product";
import { dateTime, money } from "../../shared/format";

type View =
  "dashboard" | "prepare" | "details" | "assumptions" | "memo" | "actions";
const views = [
  { id: "dashboard", label: "Investment review", Icon: LayoutDashboard },
  { id: "details", label: "Department decisions", Icon: PanelsTopLeft },
  { id: "assumptions", label: "Costs & assumptions", Icon: SlidersHorizontal },
  { id: "memo", label: "Decision briefs", Icon: FileText },
  { id: "actions", label: "Follow-up desk", Icon: ListChecks },
  { id: "prepare", label: "Data & evidence", Icon: Database },
] as const;
type Route = { view: View; pilotId: string; month: string; role: string };
function routeFromHash(fallback: Route): Route {
  const params = new URLSearchParams(location.hash.slice(1)),
    view = params.get("view");
  return {
    ...fallback,
    ...(views.some((v) => v.id === view) ? { view: view as View } : {}),
    ...(params.get("pilot") ? { pilotId: params.get("pilot")! } : {}),
    ...(/^\d{4}-\d{2}$/.test(params.get("month") ?? "")
      ? { month: params.get("month")! }
      : {}),
  };
}
const routeHash = (r: Route) =>
  "#" +
  new URLSearchParams({
    view: r.view,
    pilot: r.pilotId,
    month: r.month,
  }).toString();
export default function App() {
  const [initial] = useState(readState),
    [state, setState] = useState<AppState>(initial.state);
  const [route, setRoute] = useState<Route>(() =>
    routeFromHash({
      view:
        (initial.state.selection?.view as View) ??
        (initial.state.bundle ? "dashboard" : "prepare"),
      pilotId: initial.state.selection?.pilotId ?? "all",
      month:
        initial.state.selection?.month ??
        initial.state.bundle?.metric_records[0]?.month ??
        "2026-11",
      role: initial.state.selection?.role ?? "CFO / Finance",
    }),
  );
  const { view, pilotId, month, role } = route;
  const [storageError, setStorageError] = useState(initial.error),
    [storagePaused, setStoragePaused] = useState(Boolean(initial.error)),
    [storageRecovery, setStorageRecovery] = useState(initial.recovery ?? null);
  const [printPreview, setPrintPreview] = useState(false),
    [portfolioMetric, setPortfolioMetric] = useState<MetricId | null>(null),
    [drawer, setDrawer] = useState<{
      metric?: MetricId;
      state?: keyof Evaluation["states"];
      clause?: string;
      evaluation?: string;
    } | null>(null);
  const [toast, setToast] = useState(""),
    [confirmClear, setConfirmClear] = useState(false),
    [briefMode, setBriefMode] = useState("template"),
    [loading, setLoading] = useState(false),
    [generationError, setGenerationError] = useState("");
  const requestRef = useRef<AbortController | null>(null),
    requestSequence = useRef(0),
    positions = useRef<Record<string, number>>({}),
    restoreScroll = useRef<number | null>(null),
    mainRef = useRef<HTMLDivElement>(null);
  const policyTarget = useRef(false);
  const clearDialogRef = useDialogFocus(confirmClear);
  const collaboration = state.collaboration ?? DEFAULT_COLLABORATION,
    actor = getActivePersona(collaboration);
  const evaluations = useMemo(() => currentEvaluations(state), [state]);
  const filtered = evaluations.filter(
    (e) => e.month === month && (pilotId === "all" || e.pilot_id === pilotId),
  );
  const selected = pilotId === "all" ? null : (filtered[0] ?? null);
  const clauses =
    state.bundle?.charter_clauses.filter(
      (c) => c.pilot_id === selected?.pilot_id,
    ) ?? [];
  const expected =
    state.bundle?.pilots
      .filter(
        (p) =>
          (pilotId === "all" || p.pilot_id === pilotId) &&
          p.start_date.slice(0, 7) <= month,
      )
      .map((p) => p.pilot_id) ?? [];
  const summary = aggregateEvaluations(filtered, {
    month,
    expected_pilot_ids: expected,
  });
  const missing = summary.missing_pilot_ids.map(
    (id) =>
      state.bundle?.teams.find(
        (t) =>
          t.team_id ===
          state.bundle?.pilots.find((p) => p.pilot_id === id)?.team_id,
      )?.department ?? id,
  );
  const allocationConfirmed =
    state.accounting?.company_name === state.bundle?.company_name &&
    state.accounting?.costs_allocated;
  const partial =
    state.sourcePartial || summary.partial || !allocationConfirmed;
  const memo = selected
    ? [...state.memos]
        .reverse()
        .find((m) => m.evaluation_id === selected.evaluation_id)
    : undefined;
  const oldMemo = selected
    ? [...state.memos]
        .reverse()
        .find((m) =>
          state.evaluations.some(
            (e) =>
              e.evaluation_id === m.evaluation_id &&
              e.pilot_id === selected.pilot_id &&
              e.month === month,
          ),
        )
    : undefined;
  const displayedMemo = memo ?? oldMemo,
    stale = Boolean(displayedMemo && !memo);
  const memoEvaluation =
    state.evaluations.find(
      (e) => e.evaluation_id === displayedMemo?.evaluation_id,
    ) ?? selected;
  const memoClauses = memoEvaluation
    ? (state.ruleSnapshots[memoEvaluation.fingerprint] ?? clauses)
    : [];
  const portfolioReport = [...(state.portfolioReports ?? [])]
    .reverse()
    .find(
      (r) => r.company_name === state.bundle?.company_name && r.month === month,
    );
  const reportEvaluations =
    portfolioReport?.evaluation_ids.flatMap(
      (id) => state.evaluations.find((e) => e.evaluation_id === id) ?? [],
    ) ?? [];
  const portfolioStale = Boolean(
    portfolioReport &&
    (portfolioReport.evaluation_ids.slice().sort().join("|") !==
      filtered
        .map((e) => e.evaluation_id)
        .sort()
        .join("|") ||
      portfolioReport.partial !== partial),
  );
  const actions = workspaceActions(collaboration, state.bundle);
  const actionCounts = actionSummary(
    collaboration,
    state.bundle,
    new Date(),
    evaluations,
  );
  function update(fn: (s: AppState) => AppState) {
    setState((s) => withSnapshots(fn(s)));
  }
  function event(id: string, type: string, payload: Record<string, unknown>) {
    return auditEvent(id, type, {
      ...payload,
      actor: { id: actor.id, name: actor.name, role: actor.role },
    });
  }
  function navigate(next: View, id = pilotId, nextMonth = month) {
    positions.current[routeHash(route)] = window.scrollY;
    const r = { ...route, view: next, pilotId: id, month: nextMonth };
    restoreScroll.current = null;
    setPrintPreview(false);
    setRoute(r);
    if (location.hash !== routeHash(r))
      window.history.pushState({ clarity: true }, "", routeHash(r));
  }
  function openPilot(id: string) {
    navigate("details", id);
  }
  function openEvaluation(id: string) {
    const e =
      state.evaluations.find((e) => e.evaluation_id === id) ??
      evaluations.find((e) => e.evaluation_id === id);
    if (e) {
      const current = evaluations.find(
        (v) => v.pilot_id === e.pilot_id && v.month === e.month,
      );
      if (current?.evaluation_id === id)
        navigate("details", e.pilot_id, e.month);
      else setDrawer({ evaluation: id, metric: "net_value" });
    }
  }
  useEffect(() => {
    const handler = () =>
      setRoute((old) => {
        const next = routeFromHash(old);
        restoreScroll.current = positions.current[routeHash(next)] ?? 0;
        return next;
      });
    window.addEventListener("hashchange", handler);
    window.addEventListener("popstate", handler);
    return () => {
      window.removeEventListener("hashchange", handler);
      window.removeEventListener("popstate", handler);
    };
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (policyTarget.current) {
        policyTarget.current = false;
        const editor =
          mainRef.current?.querySelector<HTMLDetailsElement>("#pilot-policy");
        if (editor) {
          editor.open = true;
          editor.querySelector("summary")?.focus({ preventScroll: true });
          editor.scrollIntoView({ block: "start", behavior: "instant" });
          return;
        }
      }
      const h = mainRef.current?.querySelector("h1");
      if (h) {
        h.tabIndex = -1;
        h.focus({ preventScroll: true });
      }
      window.scrollTo({ top: restoreScroll.current ?? 0, behavior: "instant" });
      restoreScroll.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [view, pilotId, month]);
  useEffect(() => {
    if (storagePaused) return;
    let active = true;
    void Promise.resolve()
      .then(() => saveState({ ...state, selection: route }))
      .then((error) => {
        if (active) setStorageError(error);
      });
    return () => {
      active = false;
    };
  }, [state, route, storagePaused]);
  useEffect(() => {
    requestRef.current?.abort();
    requestSequence.current++;
    return () => requestRef.current?.abort();
  }, [selected?.fingerprint, view, pilotId, month]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawer(null);
        setPortfolioMetric(null);
        setConfirmClear(false);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  function archive(s: AppState): Record<string, SavedWorkspace> {
    return {
      ...s.savedWorkspaces,
      ...(s.bundle
        ? {
            [s.bundle.company_name]: {
              bundle: s.bundle,
              scenarios: s.scenarios,
              sourcePartial: s.sourcePartial,
              sourceTotal: s.sourceTotal,
              accounting: s.accounting,
            },
          }
        : {}),
    };
  }
  function activate(
    bundle: Bundle,
    sourcePartial = false,
    total = bundle.metric_records.length,
    confirmation?: ImportConfirmation,
  ) {
    setStoragePaused(false);
    setStorageRecovery(null);
    setStorageError(null);
    requestRef.current?.abort();
    const at = new Date().toISOString();
    update((s) => ({
      ...s,
      savedWorkspaces: archive(s),
      bundle,
      sourcePartial,
      sourceTotal: total,
      scenarios: {},
      accounting: {
        company_name: bundle.company_name,
        dataset_version: bundle.dataset_version,
        actor: { id: actor.id, name: actor.name, role: actor.role },
        at,
        costs_allocated: confirmation?.allocatedCosts ?? false,
        execution_gross: confirmation?.grossExecution ?? false,
        allocation_basis: confirmation?.allocationNote ?? "",
      },
      audit: [
        ...s.audit,
        event("", "dataset_confirmed", {
          company: bundle.company_name,
          dataset_version: bundle.dataset_version,
          partial: sourcePartial,
          confirmation: confirmation ?? null,
        }),
      ],
    }));
    navigate("dashboard", "all", bundle.metric_records[0]?.month ?? month);
    setToast(
      "Company evidence confirmed. Review known results and remaining gaps.",
    );
  }
  function loadDemo(reset = false) {
    const bundle = createDemoBundle(),
      at = new Date().toISOString();
    setStoragePaused(false);
    setStorageRecovery(null);
    setStorageError(null);
    requestRef.current?.abort();
    setState((s) =>
      withSnapshots({
        ...(reset || !s.bundle ? emptyState() : s),
        savedWorkspaces: reset ? {} : archive(s),
        bundle,
        sourceTotal: bundle.metric_records.length,
        sourcePartial: false,
        scenarios: {},
        collaboration: reset
          ? structuredClone(DEFAULT_COLLABORATION)
          : s.collaboration,
        accounting: {
          company_name: bundle.company_name,
          dataset_version: bundle.dataset_version,
          actor: { id: actor.id, name: actor.name, role: actor.role },
          at,
          costs_allocated: true,
          execution_gross: true,
          allocation_basis:
            "Synthetic demo: separate monthly allocations, not real invoice verification.",
        },
        audit: reset
          ? []
          : [
              ...s.audit,
              event("", "demo_loaded", { company: bundle.company_name }),
            ],
      }),
    );
    navigate("dashboard", "all", "2026-11");
    setToast(
      reset
        ? "Northwind Demo reset. Previous imports, reports and reviews were cleared."
        : "Synthetic Northwind workspace loaded.",
    );
  }
  function switchWorkspace(name: string) {
    const saved = state.savedWorkspaces?.[name];
    if (!saved) return;
    update((s) => ({ ...s, savedWorkspaces: archive(s), ...saved }));
    navigate(
      "dashboard",
      "all",
      saved.bundle.metric_records[0]?.month ?? month,
    );
  }
  function changeCollaboration(next: CollaborationState) {
    update((s) => ({
      ...s,
      collaboration: next,
      audit: [
        ...s.audit,
        event(selected?.evaluation_id ?? "", "collaboration_updated", {
          active_persona_id: next.active_persona_id,
          action_count: next.actions.length,
        }),
      ],
    }));
  }
  function replaceRecord(record: MetricRecord) {
    if (!selected) return;
    const before = selected.record;
    const changes = Object.keys(record)
      .filter(
        (k) =>
          k !== "provenance" &&
          JSON.stringify(record[k as keyof MetricRecord]) !==
            JSON.stringify(before[k as keyof MetricRecord]),
      )
      .map((field) => ({
        field,
        label: fieldNames[field] ?? field,
        before: before[field as keyof MetricRecord],
        after: record[field as keyof MetricRecord],
      }));
    update((s) => ({
      ...s,
      bundle: s.bundle
        ? {
            ...s.bundle,
            dataset_version: "local-" + crypto.randomUUID(),
            metric_records: s.bundle.metric_records.map((r) =>
              r.record_id === record.record_id ? record : r,
            ),
          }
        : null,
      scenarios: Object.fromEntries(
        Object.entries(s.scenarios).filter(([id]) => id !== record.record_id),
      ),
      audit: [
        ...s.audit,
        event(selected.evaluation_id, "inputs_changed", {
          record_id: record.record_id,
          changes,
        }),
      ],
    }));
    setToast(
      "Evidence updated. Earlier reports remain preserved and become stale.",
    );
  }
  function replaceClauses(next: CharterClause[]) {
    if (!selected) return;
    update((s) => ({
      ...s,
      bundle: s.bundle
        ? {
            ...s.bundle,
            charter_clauses: [
              ...s.bundle.charter_clauses.filter(
                (c) => c.pilot_id !== selected.pilot_id,
              ),
              ...next,
            ],
            pilots: s.bundle.pilots.map((p) =>
              p.pilot_id === selected.pilot_id
                ? {
                    ...p,
                    charter_version: next[0]?.version ?? p.charter_version,
                  }
                : p,
            ),
          }
        : null,
      audit: [
        ...s.audit,
        event(selected.evaluation_id, "rules_changed", {
          rules_version: next[0]?.version,
        }),
      ],
    }));
    setToast("Policy version saved. Re-evaluate against the new limits.");
  }
  function scenario(minutes: number) {
    if (!selected) return;
    update((s) => ({
      ...s,
      scenarios: { ...s.scenarios, [selected.record.record_id]: minutes },
      audit: [
        ...s.audit,
        event(selected.evaluation_id, "scenario_changed", {
          before: selected.scenario_minutes,
          minutes,
          note: "Independent QA counts unchanged.",
        }),
      ],
    }));
  }
  function recordEvidence(
    group: EvidenceReview["group"],
    status: EvidenceReview["status"],
    note: string,
  ): string | null {
    if (!selected || !state.bundle) return "Choose a department first.";
    try {
      const next = applyEvidenceWorkflow(
        state,
        selected,
        group,
        status,
        { id: actor.id, name: actor.name, role: actor.role },
        note,
      );
      setState(withSnapshots(next));
      setToast(
        status === "disputed"
          ? "Concern recorded for this evidence group."
          : "Evidence responsibility updated; other groups keep their status.",
      );
      return null;
    } catch (error) {
      return error instanceof Error
        ? error.message
        : "The evidence workflow could not be updated.";
    }
  }
  async function generate() {
    if (!selected) return;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    controller.signal.addEventListener("abort", () => setLoading(false), {
      once: true,
    });
    const seq = ++requestSequence.current,
      captured = selected;
    setLoading(true);
    setGenerationError("");
    try {
      const payload = buildBriefPayload(captured, clauses),
        brief =
          briefMode === "template"
            ? createTemplateBrief(
                payload,
                "Template mode selected. No external model request was made.",
              )
            : await requestBrief(payload, { signal: controller.signal });
      if (seq === requestSequence.current && !controller.signal.aborted) {
        update((s) => {
          const added = addMemo(s, brief);
          return {
            ...added,
            audit: [
              ...added.audit,
              event(captured.evaluation_id, "brief_prepared_by", {
                request_id: brief.request_id,
              }),
            ],
          };
        });
        setToast(
          brief.mode === "template"
            ? briefMode === "template"
              ? "Offline template brief prepared."
              : "Template fallback prepared after the AI request."
            : "AI brief prepared and validated.",
        );
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setGenerationError(
          error instanceof Error
            ? error.message
            : "Brief could not be prepared.",
        );
    } finally {
      if (seq === requestSequence.current) setLoading(false);
    }
  }
  function review(status: string, note: string) {
    const id =
      pilotId === "all" ? portfolioReport?.id : displayedMemo?.evaluation_id;
    if (!id || (pilotId === "all" ? portfolioStale : stale)) return;
    update((s) => ({
      ...s,
      audit: [
        ...s.audit,
        event(id, "human_review", {
          reviewer: actor.name,
          status,
          note,
          memo_id:
            pilotId === "all" ? portfolioReport?.id : displayedMemo?.request_id,
          company: state.bundle?.company_name,
        }),
      ],
    }));
    setToast(
      "Review recorded with your demo identity. Follow-up and expansion decisions remain separate.",
    );
  }
  function generatePortfolio() {
    if (!state.bundle) return;
    const report: PortfolioReport = {
      id: "portfolio-" + crypto.randomUUID(),
      company_name: state.bundle.company_name,
      month,
      evaluation_ids: filtered.map((e) => e.evaluation_id),
      created_at: new Date().toISOString(),
      prepared_by: { id: actor.id, name: actor.name, role: actor.role },
      partial,
      missing_pilots: missing,
      bundle: structuredClone(state.bundle),
    };
    update((s) => ({
      ...s,
      portfolioReports: [...(s.portfolioReports ?? []), report],
      audit: [
        ...s.audit,
        event(report.id, "portfolio_report_created", {
          company: report.company_name,
          scope: "All departments",
          evaluation_ids: report.evaluation_ids,
        }),
      ],
    }));
  }
  function exportText(brief: Brief) {
    if (!memoEvaluation || !state.bundle) return;
    const e = memoEvaluation;
    download(
      "cfo-brief-" + e.pilot_id + ".txt",
      `Clarity — department decision brief\n${state.bundle.company_name} / ${pilotContext(state.bundle, e).name} / ${e.month}\n${stale ? "STALE: earlier evidence\n" : ""}${brief.mode}\n${brief.sections.map((s) => `\n${s.title}\n${s.text}\nEvidence: ${s.metric_ids.join(", ")}\nPolicy: ${s.clause_ids.join(", ")}`).join("\n")}\nEvidence collection plan (${brief.measurement_plan?.origin ?? "not saved"})\n${brief.measurement_plan?.steps.map((step) => `${step.title} — ${step.owner_role}\nWhy: ${step.why_this_evidence}\nCollect: ${step.collection_method}\nAsk: ${step.question}\nAvoid: ${step.pitfall}\nReassess: ${step.reassess_when}${step.model_additions ? `\nContribution boundary: the combined guidance above includes fixed application measurement boundaries. AI additions only:\nCollect: ${step.model_additions.collection_method}\nAsk: ${step.model_additions.question}\nAvoid: ${step.model_additions.pitfall}\nReassess: ${step.model_additions.reassess_when}` : ""}\nRequired evidence: ${step.required_fields.map((field) => field.label).join("; ")}\nMethod: ${step.method_id}; evaluation ${brief.measurement_plan?.evaluation_id}`).join("\n\n") ?? "Earlier report has no saved measurement plan."}\nEvaluation ${e.evaluation_id}\nCapacity estimate, not realised cash savings or causal ROI.\nHuman reviews: ${JSON.stringify(state.audit.filter((a) => a.event_type === "human_review" && a.evaluation_id === e.evaluation_id).map((a) => a.payload))}\nFollow-ups: ${followUpLines(e.evaluation_id).join("\n") || "Not assigned"}`,
    );
  }
  function recordedReviews(id?: string) {
    return state.audit
      .filter((a) => a.event_type === "human_review" && a.evaluation_id === id)
      .map((a) => {
        const person = a.payload.actor as
          { name?: string; role?: string } | undefined;
        return `${person?.name ?? a.payload.reviewer ?? "Unattributed"} · ${person?.role ?? "local reviewer"}: ${a.payload.status} / ${dateTime(a.created_at)}${a.payload.note ? " / " + a.payload.note : ""}`;
      });
  }
  function followUpLines(evaluationId?: string) {
    return actions
      .filter(
        (a) =>
          !evaluationId ||
          a.initial_evaluation_id === evaluationId ||
          a.linked_evaluation_ids.includes(evaluationId),
      )
      .map((a) => {
        const current = evaluations.find(
          (e) => e.pilot_id === a.pilot_id && e.month === a.month,
        );
        const closure =
          a.status === "closed"
            ? ` Closed assessment: ${a.reviewed_evaluation_id ?? "not recorded"}.${actionNeedsReview(a, current) ? " Current assessment needs renewed CFO review." : ""}${evaluationId && a.reviewed_evaluation_id !== evaluationId ? " This report assessment is not the assessment bound to that closure." : ""}`
            : "";
        return `${a.title} · ${DEMO_PERSONAS.find((p) => p.id === a.owner_persona_id)?.name ?? "Unassigned"} · Review ${a.review_date} · ${a.status.replaceAll("_", " ")}.${closure} Evidence: ${a.evidence_required}. Next review: ${a.review_condition}`;
      });
  }
  const inspected =
    (drawer?.evaluation
      ? state.evaluations.find((e) => e.evaluation_id === drawer.evaluation)
      : selected) ?? selected;
  const prior = selected
    ? state.evaluations
        .filter(
          (e) =>
            e.pilot_id === selected.pilot_id &&
            e.month === month &&
            e.evaluation_id !== selected.evaluation_id,
        )
        .at(-1)
    : undefined;
  const latestActivity = state.audit.at(-1),
    preparedActor = state.audit.find(
      (a) =>
        a.event_type === "brief_prepared_by" &&
        a.payload.request_id === displayedMemo?.request_id,
    )?.payload.actor as { name: string; role: string } | undefined;
  const print = () => {
    setPrintPreview(true);
    window.scrollTo({ top: 0 });
  };
  return (
    <div className={"app-shell " + (printPreview ? "print-preview-mode" : "")}>
      {printPreview && (
        <div className="preview-toolbar no-print">
          <strong>Print preview · report and disclosures</strong>
          <div className="row">
            <button className="button secondary" onClick={() => window.print()}>
              <Printer size={16} />
              Print / save PDF
            </button>
            <button
              className="button secondary"
              onClick={() => setPrintPreview(false)}
            >
              Close preview
            </button>
          </div>
        </div>
      )}
      <aside className="sidebar no-print">
        <a
          className="brand"
          href="#"
          aria-label="Clarity investment review home"
          onClick={(ev) => {
            ev.preventDefault();
            navigate(state.bundle ? "dashboard" : "prepare", "all");
          }}
        >
          <span className="brand-icon">
            <ClarityMark size={20} />
          </span>
          <span>
            Clarity<strong>Investment review</strong>
          </span>
        </a>
        <div className="workspace-label">AI investment desk</div>
        <nav aria-label="Main navigation">
          {views.map(({ id, label, Icon }) => (
            <button
              key={id}
              className={"nav-item " + (view === id ? "active" : "")}
              aria-label={label}
              title={label}
              aria-current={view === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
              {id === "actions" && actionCounts.open > 0 && (
                <b className="nav-count">{actionCounts.open}</b>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <PersonaMenu
            state={collaboration}
            onChange={changeCollaboration}
            companyName={state.bundle?.company_name ?? "New workspace"}
          />
        </div>
      </aside>
      <main className="main">
        <header className="topbar no-print">
          <details className="workspace-menu">
            <summary>
              <span className="workspace-monogram">
                {state.bundle?.company_name.charAt(0) ?? "+"}
              </span>
              <strong>
                {state.bundle?.company_name ?? "Set up a company"}
              </strong>
              <ChevronDown size={14} />
            </summary>
            <div className="workspace-dropdown">
              <h3>Local workspaces</h3>
              <p>Switch saved company evidence on this device.</p>
              {Object.keys(state.savedWorkspaces ?? {})
                .filter((n) => n !== state.bundle?.company_name)
                .map((name) => (
                  <button
                    key={name}
                    className="text-button"
                    onClick={(ev) => {
                      switchWorkspace(name);
                      ev.currentTarget
                        .closest("details")
                        ?.removeAttribute("open");
                    }}
                  >
                    {name}
                  </button>
                ))}
              <button
                className="text-button"
                onClick={(ev) => {
                  navigate("prepare", "all");
                  ev.currentTarget.closest("details")?.removeAttribute("open");
                }}
              >
                Set up or import a company
              </button>
              <hr />
              <button
                className="text-button"
                onClick={(ev) => {
                  loadDemo(true);
                  ev.currentTarget.closest("details")?.removeAttribute("open");
                }}
              >
                <RotateCcw size={14} />
                Reset Demo
              </button>
              <button
                className="text-button"
                onClick={(ev) => {
                  setConfirmClear(true);
                  ev.currentTarget.closest("details")?.removeAttribute("open");
                }}
              >
                <Trash2 size={14} />
                Clear all workspaces
              </button>
              <p className="small">
                Reset clears this local session. Download reports or audit
                first. No cloud synchronisation.
              </p>
            </div>
          </details>
          <div className="topbar-context">
            <Badge>Demo identities</Badge>
            <span className="mobile-persona-label">Demo persona</span>
            <span>
              {actor.name} · {actor.role}
            </span>
            <span className="small muted">
              {storageError
                ? "Storage needs attention"
                : "Saved on this device"}
            </span>
          </div>
        </header>
        {storageError && (
          <div className="notice red no-print" role="alert">
            <div>
              <p>{storageError}</p>
              {storageRecovery && (
                <div className="row wrap">
                  <button
                    className="button secondary"
                    onClick={() =>
                      download("saved-state-recovery.txt", storageRecovery)
                    }
                  >
                    Download saved data
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => setConfirmClear(true)}
                  >
                    Clear local data
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        <div className="content" ref={mainRef}>
          {state.bundle && (
            <div className="context-bar no-print">
              <label className="period-control">
                Period
                <input
                  type="month"
                  aria-label="Month"
                  value={month}
                  onChange={(ev) => navigate(view, pilotId, ev.target.value)}
                />
              </label>
              <label className="scope-control">
                Scope
                <select
                  aria-label="Department / pilot"
                  value={pilotId}
                  onChange={(ev) => navigate(view, ev.target.value)}
                >
                  <option value="all">All departments</option>
                  {state.bundle.pilots.map((p) => (
                    <option key={p.pilot_id} value={p.pilot_id}>
                      {
                        state.bundle?.teams.find((t) => t.team_id === p.team_id)
                          ?.department
                      }{" "}
                      / {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="context-meta">
                <span>
                  {evaluations.length &&
                  evaluations.every(
                    (e) => e.states.evidence.status === "synthetic",
                  )
                    ? "Synthetic demo"
                    : "Local evidence"}{" "}
                  · GBP / month
                </span>
                <small>
                  {latestActivity
                    ? "Activity updated " + dateTime(latestActivity.created_at)
                    : "No local activity yet"}
                </small>
              </div>
            </div>
          )}
          {view === "prepare" ? (
            <DataPrep
              state={state}
              update={update}
              actor={{ id: actor.id, name: actor.name, role: actor.role }}
              onDemo={() => loadDemo()}
              onConfirm={activate}
            />
          ) : !state.bundle ? (
            <div className="empty panel">
              <Database size={40} />
              <h1>Start an investment review</h1>
              <p>
                Create your company and add the evidence you have, or explore a
                synthetic three-department case.
              </p>
              <button
                className="button primary"
                onClick={() => navigate("prepare")}
              >
                Set up company evidence
              </button>
              <button className="button secondary" onClick={() => loadDemo()}>
                Load Northwind Demo
              </button>
            </div>
          ) : view === "actions" ? (
            <div className="stack">
              <h1>Follow-up desk</h1>
              <ActionsDesk
                state={collaboration}
                onChange={changeCollaboration}
                bundle={state.bundle}
                evaluations={evaluations}
                evaluationHistory={state.evaluations}
                onOpenEvaluation={openEvaluation}
              />
            </div>
          ) : !filtered.length ? (
            <div className="empty panel">
              <h1>No monthly evidence in this scope</h1>
              <Badge tone="amber">
                {summary.expected_records
                  ? `Partial · 0/${summary.expected_records} pilots`
                  : "No started pilot in scope"}
              </Badge>
              <p>
                {missing.length
                  ? "Missing records: " + missing.join(", ")
                  : "Select a month with evidence, or add known data to begin. Unknowns are not zeros."}
              </p>
              <button
                className="button primary"
                onClick={() => navigate("prepare")}
              >
                Add company evidence
              </button>
            </div>
          ) : view === "dashboard" ? (
            <DecisionBoard
              bundle={state.bundle}
              evaluations={filtered}
              summary={summary}
              partial={partial}
              missing={missing}
              actorRole={actor.role}
              actionCount={actionCounts.open}
              reportScope={pilotId === "all" ? "portfolio" : "department"}
              onOpen={openPilot}
              onPolicy={(id) => {
                policyTarget.current = true;
                navigate("details", id);
              }}
              onReport={() => navigate("memo")}
              onInspect={setPortfolioMetric}
              onActions={() => navigate("actions")}
            />
          ) : view === "memo" && pilotId === "all" ? (
            <PortfolioReportView
              bundle={state.bundle}
              evaluations={filtered}
              summary={summary}
              missing={missing}
              partial={partial}
              report={portfolioReport}
              reportEvaluations={reportEvaluations}
              recordedReviews={recordedReviews(portfolioReport?.id)}
              followUps={followUpLines()}
              stale={portfolioStale}
              actor={actor}
              onGenerate={generatePortfolio}
              onOpen={(id) => navigate("memo", id)}
              onInspect={(evaluation, metric) =>
                setDrawer({ evaluation, metric })
              }
              onPrint={print}
            >
              {portfolioReport && (
                <HumanReview
                  actor={actor}
                  stale={portfolioStale}
                  onReview={review}
                />
              )}
            </PortfolioReportView>
          ) : !selected ? (
            <div className="empty panel">
              <h1>Select a department to inspect</h1>
              <p>
                Company scope remains selected. Choose a department explicitly
                for its decision, costs or assumptions.
              </p>
              <div className="scope-choices">
                {filtered.map((e) => (
                  <button
                    className="button secondary"
                    key={e.pilot_id}
                    onClick={() => navigate(view, e.pilot_id)}
                  >
                    {pilotContext(state.bundle!, e).name}
                  </button>
                ))}
              </div>
              <button
                className="text-button"
                onClick={() => navigate("dashboard", "all")}
              >
                Return to company review
              </button>
            </div>
          ) : view === "details" ? (
            <PilotReview
              bundle={state.bundle}
              evaluation={selected}
              clauses={clauses}
              onInspect={(metric) => setDrawer({ metric })}
              onState={(state) => setDrawer({ state })}
              onScenario={scenario}
              onReport={() => navigate("memo")}
              onBack={() => navigate("dashboard", "all")}
              role={role}
              onRole={(role) => setRoute((r) => ({ ...r, role }))}
            >
              <ActionLaunch
                key={selected.evaluation_id}
                evaluation={selected}
                bundle={state.bundle}
                state={collaboration}
                onChange={changeCollaboration}
                onOpenActions={() => navigate("actions")}
              />
              <EvidenceResponsibilities
                evaluation={selected}
                actor={actor}
                reviews={state.evidenceReviews ?? []}
                companyName={state.bundle.company_name}
                clauses={clauses}
                onRecord={recordEvidence}
              />
              <InputsEditor
                key={selected.fingerprint}
                bundle={state.bundle}
                record={selected.record}
                onSave={replaceRecord}
              />
              <CharterEditor
                key={selected.rules_version + selected.pilot_id}
                clauses={clauses}
                onSave={replaceClauses}
              />
            </PilotReview>
          ) : view === "assumptions" ? (
            <CostReview
              bundle={state.bundle}
              evaluation={selected}
              clauses={clauses}
              onInspect={(metric) => setDrawer({ metric })}
              onScenario={scenario}
              onSave={replaceRecord}
              onClauses={replaceClauses}
            />
          ) : (
            <div className="stack memo-view">
              <div className="page-title no-print">
                <div>
                  <h1>Department decision brief</h1>
                  <p>
                    {state.bundle.company_name} /{" "}
                    {pilotContext(state.bundle, selected).name} / {month}
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={generate}
                  disabled={loading}
                >
                  {loading ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : (
                    <FileText size={16} />
                  )}{" "}
                  {loading
                    ? "Generating brief…"
                    : displayedMemo
                      ? "Regenerate brief"
                      : "Generate CFO Brief"}
                </button>
              </div>
              <div className="report-mode no-print">
                <label className="field">
                  Brief mode
                  <select
                    aria-label="Brief mode"
                    value={briefMode}
                    onChange={(ev) => setBriefMode(ev.target.value)}
                  >
                    <option value="template">Template only (offline)</option>
                    <option value="live">Live AI if configured</option>
                  </select>
                </label>
                <p className="small muted">
                  Code owns facts and policy; optional AI adds measurement
                  commentary. Offline mode sends nothing to a model; live mode
                  is limited to synthetic aggregates.
                </p>
              </div>
              {loading && (
                <div className="panel" role="status">
                  <h2>Preparing this department’s brief</h2>
                  <p>
                    You can change scope. A slow response will not overwrite
                    another department.
                  </p>
                  <div className="skeleton" />
                </div>
              )}
              {generationError && (
                <p className="error" role="alert">
                  {generationError}
                </p>
              )}
              {displayedMemo && memoEvaluation && !loading ? (
                <>
                  <DepartmentReport
                    bundle={state.bundle}
                    evaluation={memoEvaluation}
                    clauses={memoClauses}
                    brief={displayedMemo}
                    recordedReviews={recordedReviews(
                      displayedMemo.evaluation_id,
                    )}
                    followUps={followUpLines(displayedMemo.evaluation_id)}
                    stale={stale}
                    actor={
                      preparedActor ?? {
                        name: "Not recorded",
                        role: "Earlier local report",
                      }
                    }
                    onInspect={(metric, clause) =>
                      setDrawer({
                        metric,
                        clause,
                        evaluation: displayedMemo.evaluation_id,
                      })
                    }
                    onPrint={print}
                    textExport={() => exportText(displayedMemo)}
                  >
                    <EvidencePlan
                      brief={displayedMemo}
                      evaluation={memoEvaluation}
                      bundle={state.bundle}
                      collaboration={collaboration}
                      onChange={changeCollaboration}
                      onInspect={(metric) =>
                        setDrawer({
                          metric,
                          evaluation: displayedMemo.evaluation_id,
                        })
                      }
                      onActions={() => navigate("actions")}
                      stale={stale}
                    />
                    <HumanReview
                      actor={actor}
                      stale={stale}
                      onReview={review}
                    />
                  </DepartmentReport>
                  <ActionLaunch
                    key={selected.evaluation_id}
                    evaluation={selected}
                    bundle={state.bundle}
                    state={collaboration}
                    onChange={changeCollaboration}
                    onOpenActions={() => navigate("actions")}
                  />
                </>
              ) : (
                !loading && (
                  <div className="panel empty">
                    <FileText size={36} />
                    <h2>Prepare a decision people can review</h2>
                    <p>
                      Save this department’s explanation, source references and
                      next measurement question. Offline template mode works
                      without an API.
                    </p>
                  </div>
                )
              )}
            </div>
          )}
          {selected && prior && view !== "prepare" && view !== "dashboard" && (
            <details className="panel no-print">
              <summary>What changed since the earlier evaluation?</summary>
              <div className="change-comparison">
                <p>
                  Net capacity value{" "}
                  <strong>
                    {money(prior.metrics.net_value.value)} →{" "}
                    {money(selected.metrics.net_value.value)}
                  </strong>
                </p>
                <p>
                  Quality{" "}
                  <strong>
                    {prior.states.quality.label} →{" "}
                    {selected.states.quality.label}
                  </strong>
                </p>
                <p>
                  Correction assumption{" "}
                  <strong>
                    {prior.scenario_minutes ?? "Direct / unknown"} →{" "}
                    {selected.scenario_minutes ?? "Direct / unknown"} min
                  </strong>
                </p>
                <p>
                  Recommendation{" "}
                  <strong>
                    {prior.recommendation} → {selected.recommendation}
                  </strong>
                </p>
              </div>
              <p className="small">
                Earlier reports keep their original evidence. Completing a
                measurement does not automatically approve expansion.
              </p>
            </details>
          )}
          {state.bundle && (
            <details className="panel activity-panel no-print">
              <summary>Activity and handoff records</summary>
              <p className="small muted">
                Local shared-device history. Export to hand over manually;
                records are not tamper-proof or cloud-synchronised.
              </p>
              {state.audit
                .slice(-20)
                .reverse()
                .map((a) => {
                  const who = a.payload.actor as
                      { name?: string; role?: string } | undefined,
                    changes = a.payload.changes as
                      | { label: string; before: unknown; after: unknown }[]
                      | undefined;
                  return (
                    <div className="activity-item" key={a.entry_id}>
                      <Check size={15} />
                      <div>
                        <strong>{a.event_type.replaceAll("_", " ")}</strong>
                        <p>
                          {who?.name ?? "Earlier local activity"}{" "}
                          {who?.role ? "· " + who.role : ""} ·{" "}
                          {dateTime(a.created_at)}
                          {a.payload.status
                            ? " · " + String(a.payload.status)
                            : ""}
                        </p>
                        {a.payload.note ? (
                          <p>{String(a.payload.note)}</p>
                        ) : null}
                        {changes?.map((c) => (
                          <p key={c.label}>
                            {c.label}: {String(c.before ?? "Unknown")} →{" "}
                            {String(c.after ?? "Unknown")}
                          </p>
                        ))}
                        <details>
                          <summary>Technical record</summary>
                          <code>{a.evaluation_id}</code>
                          <pre>{JSON.stringify(a.payload, null, 2)}</pre>
                        </details>
                      </div>
                    </div>
                  );
                })}
              <button
                className="button secondary"
                onClick={() =>
                  download(
                    "clarity-local-audit.json",
                    JSON.stringify(buildAuditExport(state, route), null, 2),
                    "application/json",
                  )
                }
              >
                <Download size={16} />
                Export full audit and handoff
              </button>
            </details>
          )}
          <footer className="page-footer no-print">
            <span>Clarity · WMG × Lovable Challenge 06</span>
            <span>
              Estimated capacity, not cash savings. Demo personas; local device
              only.
            </span>
          </footer>
        </div>
      </main>
      {portfolioMetric && state.bundle && (
        <PortfolioEvidence
          id={portfolioMetric}
          summary={summary}
          evaluations={filtered}
          bundle={state.bundle}
          onClose={() => setPortfolioMetric(null)}
          onPilot={(id) => {
            setPortfolioMetric(null);
            openPilot(id);
          }}
        />
      )}
      {inspected && state.bundle && drawer && (
        <EvidenceDrawer
          evaluation={inspected}
          bundle={{
            ...state.bundle,
            charter_clauses:
              state.ruleSnapshots[inspected.fingerprint] ??
              state.bundle.charter_clauses,
          }}
          metricId={drawer.metric}
          stateName={drawer.state}
          clauseId={drawer.clause}
          reviews={state.evidenceReviews ?? []}
          onClose={() => setDrawer(null)}
        />
      )}
      {toast && (
        <div className="toast no-print" role="status">
          <Check size={16} />
          {toast}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {confirmClear && (
        <div className="modal-backdrop no-print">
          <section
            ref={clearDialogRef}
            tabIndex={-1}
            className="confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-heading"
          >
            <h2 id="clear-heading">Clear local data?</h2>
            <p>
              Remove all saved company workspaces, evidence drafts, reports,
              reviews and follow-ups on this device. Export what you need first.
            </p>
            <div className="row">
              <button
                className="button danger"
                onClick={() => {
                  requestRef.current?.abort();
                  setStoragePaused(false);
                  setStorageRecovery(null);
                  setStorageError(null);
                  setState(emptyState());
                  setConfirmClear(false);
                  navigate("prepare", "all");
                  setToast("Local data cleared.");
                }}
              >
                Clear local data
              </button>
              <button
                className="button secondary"
                onClick={() => setConfirmClear(false)}
              >
                Cancel
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
