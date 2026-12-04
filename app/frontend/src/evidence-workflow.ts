import type { CharterClause, Evaluation, MetricRecord, ReviewStatus } from "../../shared/domain";
import { fingerprint } from "../../shared/domain";
import type { EvidenceReview } from "../../shared/domain/product";
import type { AppState } from "./state";
import { currentEvaluations } from "./state";

export type EvidenceGroup = EvidenceReview["group"];
export type EvidenceActor = EvidenceReview["actor"];

/** Local workflow metadata. These records never certify provenance or authentication. */
export interface ExtendedEvidenceReview extends EvidenceReview {
  evidence_fingerprint?: string;
  prior_input_review_status?: ReviewStatus;
  clarification_for_dispute_ids?: string[];
  resolves_dispute_ids?: string[];
}

const fields: Record<EvidenceGroup, readonly (keyof MetricRecord)[]> = {
  time: [
    "execution_hours_saved", "review_hours_change", "rework_hours_change",
    "baseline_rework_hours", "current_correction_count",
    "rework_minutes_scenarios", "time_sample_sizes", "time_comparability_note",
  ],
  quality: [
    "baseline_errors", "baseline_checked", "current_errors", "current_checked",
    "quality_definition_id", "quality_comparable", "critical_errors",
  ],
  finance: [
    "subscription_gbp", "api_gbp", "other_ai_gbp",
    "setup_training_allocated_gbp", "labour_rate_gbp",
  ],
};

/** Excludes global dataset/review flags, and every other group's inputs. */
export function evidenceGroupFingerprint(
  evaluation: Evaluation,
  group: EvidenceGroup,
  clauses?: readonly CharterClause[],
): string {
  const selectedFields = fields[group];
  const pilotClauses = clauses?.filter((c) => c.pilot_id === evaluation.pilot_id);
  const selectedClauses = pilotClauses?.some((c) => c.version === evaluation.rules_version)
    ? pilotClauses.filter((c) => c.version === evaluation.rules_version)
    : pilotClauses;
  return fingerprint({
    schema: "group-evidence-v1",
    pilot: evaluation.pilot_id,
    month: evaluation.month,
    group,
    values: Object.fromEntries(selectedFields.map((key) => [key, evaluation.record[key]])),
    provenance: Object.fromEntries(selectedFields.map((key) => [key, evaluation.record.provenance[key] ?? null])),
    ...(group === "time" && evaluation.record.rework_hours_change === null
      ? { scenario_minutes: evaluation.scenario_minutes }
      : {}),
    ...(group === "quality"
      ? { quality_rules: selectedClauses
        ? selectedClauses.filter((c) => c.rule_key !== "adoption_min_pct")
          .map((c) => ({ rule_key: c.rule_key, threshold: c.threshold, unit: c.unit, text: c.text }))
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
        : evaluation.states.quality }
      : {}),
  });
}

function scopeEvents(
  reviews: readonly EvidenceReview[],
  evaluation: Evaluation,
  company: string,
  group?: EvidenceGroup,
): ExtendedEvidenceReview[] {
  return (reviews as readonly ExtendedEvidenceReview[]).filter((r) =>
    r.company_name === company && r.pilot_id === evaluation.pilot_id &&
    r.month === evaluation.month && (!group || r.group === group) &&
    // Legacy stamps have no independently identifiable evidence version.
    (Boolean(r.evidence_fingerprint) || r.evaluation_id === evaluation.evaluation_id),
  );
}

function unresolved(events: readonly ExtendedEvidenceReview[]): ExtendedEvidenceReview[] {
  const open = new Map<string, ExtendedEvidenceReview>();
  for (const event of events) {
    if (event.status === "disputed") open.set(event.id, event);
    if (event.status === "confirmed")
      for (const id of event.resolves_dispute_ids ?? []) {
        // A confirmation can resolve only the explicitly reviewed group.
        if (open.get(id)?.group === event.group) open.delete(id);
      }
  }
  return [...open.values()];
}

export interface EvidenceReviewContext {
  events: ExtendedEvidenceReview[];
  current: ExtendedEvidenceReview | undefined;
  currentStatus: EvidenceReview["status"] | "unreviewed";
  openDisputes: ExtendedEvidenceReview[];
  submission: ExtendedEvidenceReview | undefined;
  needsClarification: boolean;
  isCurrent: boolean;
  canConfirm: boolean;
}

/** Same-scope disputes survive new inputs; confirmations apply only to unchanged evidence. */
export function relevantEvidenceReviews(
  reviews: readonly EvidenceReview[],
  evaluation: Evaluation,
  company: string,
  group: EvidenceGroup,
  clauses?: readonly CharterClause[],
): EvidenceReviewContext {
  const events = scopeEvents(reviews, evaluation, company, group);
  const expected = evidenceGroupFingerprint(evaluation, group, clauses);
  const matches = (r: ExtendedEvidenceReview) => r.evidence_fingerprint
    ? r.evidence_fingerprint === expected
    : r.evaluation_id === evaluation.evaluation_id;
  const openDisputes = unresolved(events);
  let lastDisputeIndex = -1;
  events.forEach((r, index) => { if (r.status === "disputed") lastDisputeIndex = index; });
  const submission = events.map((r, index) => ({ r, index })).reverse().find(({ r, index }) =>
    r.status === "submitted" && matches(r) && index > lastDisputeIndex &&
    openDisputes.every((d) => r.clarification_for_dispute_ids?.includes(d.id)),
  )?.r;
  const current = [...events].reverse().find(matches) ?? openDisputes.at(-1);
  const isCurrent = Boolean(current && matches(current));
  const needsClarification = openDisputes.length > 0 && !submission;
  return {
    events, current, openDisputes, submission, needsClarification, isCurrent,
    currentStatus: needsClarification ? "disputed"
      : openDisputes.length ? "submitted"
      : isCurrent ? current!.status : "unreviewed",
    canConfirm: Boolean(submission && current?.status !== "confirmed"),
  };
}

const owners: Record<EvidenceGroup, readonly string[]> = {
  time: ["Operations"], quality: ["Quality"], finance: ["Finance"],
};
const reviewers: Record<EvidenceGroup, readonly string[]> = {
  time: ["Finance", "CFO"], quality: ["Quality"], finance: ["Finance", "CFO"],
};

/** Demonstration responsibility checks; this is not production access control. */
export function evidenceWorkflowAllowed(
  group: EvidenceGroup,
  status: EvidenceReview["status"],
  role: string,
): boolean {
  if (status === "submitted") return owners[group].includes(role);
  if (status === "confirmed") return reviewers[group].includes(role);
  return role === "CFO" || owners[group].includes(role) || reviewers[group].includes(role);
}

/** Immutable domain transition. The caller runs withSnapshots after this returns. */
export function applyEvidenceWorkflow(
  state: AppState,
  evaluation: Evaluation,
  group: EvidenceGroup,
  status: EvidenceReview["status"],
  actor: EvidenceActor,
  note: string,
): AppState {
  if (!state.bundle) throw Error("Load a workspace before recording evidence.");
  if (!fields[group] || !["submitted", "confirmed", "disputed"].includes(status))
    throw Error("Choose a supported evidence group and review action.");
  if (!actor.id.trim() || !actor.name.trim())
    throw Error("Choose a named demo persona before recording evidence.");
  if (!evidenceWorkflowAllowed(group, status, actor.role))
    throw Error(status === "submitted"
      ? `${owners[group].join(" or ")} must submit this evidence or its clarification.`
      : `${status === "confirmed" ? reviewers[group].join(" or ") : "The responsible role or CFO"} must ${status === "confirmed" ? "review" : "request clarification for"} this evidence.`);
  const cleanedNote = note.trim();
  if (!cleanedNote) throw Error(status === "submitted"
    ? "Describe the evidence or clarification before submitting it."
    : "Add a review note explaining this evidence decision.");
  const current = currentEvaluations(state).find((e) => e.pilot_id === evaluation.pilot_id && e.month === evaluation.month);
  if (!current || current.evaluation_id !== evaluation.evaluation_id)
    throw Error("The evidence changed. Open the current evaluation before recording this review.");
  const company = state.bundle.company_name;
  const clauses = state.bundle.charter_clauses.filter((c) => c.pilot_id === evaluation.pilot_id);
  const context = relevantEvidenceReviews(state.evidenceReviews ?? [], evaluation, company, group, clauses);
  if (status === "confirmed" && !context.canConfirm)
    throw Error(context.openDisputes.length
      ? "The responsible role must submit a clarification for every open issue on this evidence version before it can be confirmed."
      : "The responsible role must submit this evidence version before it can be confirmed.");
  const scope = scopeEvents(state.evidenceReviews ?? [], evaluation, company);
  const previousOpen = unresolved(scope);
  const prior = current.record.review_status !== "disputed"
    ? current.record.review_status
    : [...scope].reverse().find((r) => r.prior_input_review_status)?.prior_input_review_status ?? "disputed";
  const event: ExtendedEvidenceReview = {
    id: crypto.randomUUID(), company_name: company,
    evaluation_id: evaluation.evaluation_id, pilot_id: evaluation.pilot_id,
    month: evaluation.month, group, status, actor: { ...actor },
    created_at: new Date().toISOString(), note: cleanedNote,
    evidence_fingerprint: evidenceGroupFingerprint(evaluation, group, clauses),
    prior_input_review_status: prior,
    ...(status === "submitted" && context.openDisputes.length
      ? { clarification_for_dispute_ids: context.openDisputes.map((d) => d.id) }
      : {}),
    ...(status === "confirmed" && context.openDisputes.length
      ? { resolves_dispute_ids: context.openDisputes.map((d) => d.id) }
      : {}),
  };
  const nextOpen = unresolved([...scope, event]);
  const nextDeclaration: ReviewStatus = nextOpen.length ? "disputed"
    : previousOpen.length ? prior : current.record.review_status;
  const declarationChanged = nextDeclaration !== current.record.review_status;
  return {
    ...state,
    evidenceReviews: [...(state.evidenceReviews ?? []), event],
    bundle: declarationChanged ? {
      ...state.bundle,
      dataset_version: `evidence-${status}-${crypto.randomUUID()}`,
      metric_records: state.bundle.metric_records.map((record) =>
        record.record_id === current.record.record_id ? { ...record, review_status: nextDeclaration } : record),
    } : state.bundle,
    audit: [...state.audit, {
      entry_id: crypto.randomUUID(), evaluation_id: evaluation.evaluation_id,
      event_type: `evidence_${status}`, created_at: event.created_at,
      payload: {
        evidence_review_id: event.id, group, actor: { ...actor }, note: cleanedNote,
        evidence_fingerprint: event.evidence_fingerprint,
        clarification_for_dispute_ids: event.clarification_for_dispute_ids ?? [],
        resolves_dispute_ids: event.resolves_dispute_ids ?? [],
        input_review_status: { from: current.record.review_status, to: nextDeclaration },
      },
    }],
  };
}
