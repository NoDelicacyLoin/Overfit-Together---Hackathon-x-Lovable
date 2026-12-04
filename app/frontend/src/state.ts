import type { Bundle, Evaluation, CharterClause } from "../../shared/domain";
import { evaluate, validateBundle } from "../../shared/domain";
import type { Brief } from "./api/brief";
import type { CollaborationState } from "./collaboration";
import type { EvidenceReview, PortfolioReport } from "../../shared/domain/product";
import type { WorkspaceDraft } from "./workspace";
import { validWorkflowStorage } from "./persistence-validation";

export interface AccountingConfirmation {
  company_name: string;
  dataset_version: string;
  actor: { id: string; name: string; role: string };
  at: string;
  costs_allocated: boolean;
  execution_gross: boolean;
  allocation_basis?: string;
}
export interface SavedWorkspace {
  bundle: Bundle;
  scenarios: Record<string, number>;
  sourcePartial: boolean;
  sourceTotal: number;
  accounting?: AccountingConfirmation;
}

export interface AuditEntry {
  entry_id: string;
  evaluation_id: string;
  event_type: string;
  created_at: string;
  payload: Record<string, unknown>;
}
export interface AppState {
  version: 1;
  selection?: { view: string; pilotId: string; month: string; role: string };
  bundle: Bundle | null;
  sourcePartial: boolean;
  sourceTotal: number;
  scenarios: Record<string, number>;
  evaluations: Evaluation[];
  ruleSnapshots: Record<string, CharterClause[]>;
  memos: Brief[];
  audit: AuditEntry[];
  draft: string;
  draftFormat: "json" | "csv";
  mappings: Record<string, string>;
  collaboration?: CollaborationState;
  workspaceDraft?: WorkspaceDraft;
  workspaceTarget?: "existing" | "new";
  evidenceReviews?: EvidenceReview[];
  portfolioReports?: PortfolioReport[];
  accounting?: AccountingConfirmation;
  savedWorkspaces?: Record<string, SavedWorkspace>;
}
export const STORAGE_KEY = "northwind-impact-v1";
export const emptyState = (): AppState => ({
  version: 1,
  bundle: null,
  sourcePartial: false,
  sourceTotal: 0,
  scenarios: {},
  evaluations: [],
  ruleSnapshots: {},
  memos: [],
  audit: [],
  draft: "",
  draftFormat: "json",
  mappings: {},
});
export function currentEvaluations(state: AppState): Evaluation[] {
  return (
    state.bundle?.metric_records.map((record) => {
      const next = evaluate(
        record,
        state.bundle!.charter_clauses.filter(
          (c) => c.pilot_id === record.pilot_id,
        ),
        {
          dataset_version: state.bundle!.dataset_version,
          scenarioMinutes: state.scenarios[record.record_id],
          rules_version: state.bundle!.pilots.find(
            (p) => p.pilot_id === record.pilot_id,
          )?.charter_version,
        },
      );
      return (
        state.evaluations.find((e) => e.evaluation_id === next.evaluation_id) ??
        next
      );
    }) ?? []
  );
}
export function withSnapshots(state: AppState): AppState {
  const next = currentEvaluations(state);
  const additions = next.filter(
    (e) =>
      !state.evaluations.some((old) => old.evaluation_id === e.evaluation_id),
  );
  const ruleSnapshots = { ...state.ruleSnapshots };
  for (const evaluation of additions)
    ruleSnapshots[evaluation.fingerprint] = structuredClone(
      state.bundle!.charter_clauses.filter((c) =>
        evaluation.clause_ids.includes(c.clause_id),
      ),
    );
  return {
    ...state,
    ruleSnapshots,
    evaluations: [...state.evaluations, ...additions],
  };
}
export function auditEvent(
  evaluation_id: string,
  event_type: string,
  payload: Record<string, unknown>,
): AuditEntry {
  return {
    entry_id: crypto.randomUUID(),
    evaluation_id,
    event_type,
    payload,
    created_at: new Date().toISOString(),
  };
}
export function addMemo(state: AppState, memo: Brief): AppState {
  return {
    ...state,
    memos: [...state.memos, memo],
    audit: [
      ...state.audit,
      auditEvent(memo.evaluation_id, "brief_generated", {
        mode: memo.mode,
        request_id: memo.request_id,
        fingerprint: memo.fingerprint,
      }),
    ],
  };
}
export function buildAuditExport(
  state: AppState,
  selection?: AppState["selection"],
) {
  return structuredClone({
    schema_version: "northwind-local-audit-v1",
    active_bundle: state.bundle,
    active_scenarios: state.scenarios,
    current_selection: selection ?? state.selection ?? null,
    evaluations: state.evaluations,
    ruleSnapshots: state.ruleSnapshots,
    memos: state.memos,
    audit: state.audit,
    collaboration: state.collaboration,
    evidence_reviews: state.evidenceReviews,
    portfolio_reports: state.portfolioReports,
    accounting_confirmation: state.accounting,
    saved_workspaces: state.savedWorkspaces,
    workspace_draft: state.workspaceDraft,
    import_draft: {
      text: state.draft,
      format: state.draftFormat,
      mappings: state.mappings,
    },
    import_coverage: {
      partial: state.sourcePartial,
      supplied_rows: state.sourceTotal,
    },
  });
}
export function readState(): {
  state: AppState;
  error: string | null;
  recovery?: string;
} {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: emptyState(), error: null };
    const stored: unknown = JSON.parse(raw);
    if (
      !stored ||
      typeof stored !== "object" ||
      !("version" in stored) ||
      stored.version !== 1
    )
      throw Error("Unsupported saved data version.");
    const candidate = { ...emptyState(), ...stored } as AppState;
    if (!validWorkflowStorage(candidate as unknown as Record<string, unknown>))
      throw Error("Invalid saved workflow.");
    if (
      !Array.isArray(candidate.evaluations) ||
      !Array.isArray(candidate.memos) ||
      !Array.isArray(candidate.audit) ||
      typeof candidate.scenarios !== "object" ||
      typeof candidate.draft !== "string"
    )
      throw Error("Invalid saved data.");
    if (
      (candidate.collaboration &&
        (!Array.isArray(candidate.collaboration.actions) ||
          typeof candidate.collaboration.active_persona_id !== "string")) ||
      (candidate.evidenceReviews &&
        !Array.isArray(candidate.evidenceReviews)) ||
      (candidate.portfolioReports && !Array.isArray(candidate.portfolioReports))
    )
      throw Error("Invalid collaboration data.");
    if (candidate.bundle) {
      const result = validateBundle(candidate.bundle);
      if (!result.bundle || result.issues.some((i) => i.severity === "error"))
        throw Error("Saved dataset is invalid.");
    }
    return { state: candidate, error: null };
  } catch {
    return {
      state: emptyState(),
      error:
        "Saved data could not be restored. Automatic saving is paused. Download the saved text before replacing it with a demo or a confirmed import.",
      ...(raw ? { recovery: raw } : {}),
    };
  }
}
export function saveState(state: AppState): string | null {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return null;
  } catch {
    return "Local storage is unavailable or full. Export your audit and data before closing this page.";
  }
}
export function download(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
