import { describe, expect, it } from "vitest";
import { createDemoBundle } from "../shared/domain";
import type { Evaluation } from "../shared/domain";
import { DEMO_PERSONAS } from "../frontend/src/collaboration";
import type { EvidenceReview } from "../shared/domain/product";
import { currentEvaluations, emptyState, withSnapshots } from "../frontend/src/state";
import type { AppState } from "../frontend/src/state";
import {
  applyEvidenceWorkflow, evidenceGroupFingerprint, relevantEvidenceReviews,
} from "../frontend/src/evidence-workflow";
import type { EvidenceGroup, ExtendedEvidenceReview } from "../frontend/src/evidence-workflow";

const actor = (role: string) => {
  const persona = DEMO_PERSONAS.find((p) => p.role === role)!;
  return { id: persona.id, name: persona.name, role: persona.role };
};
const setup = () => withSnapshots({ ...emptyState(), bundle: createDemoBundle() });
const current = (state: AppState) => currentEvaluations(state).find((e) => e.pilot_id === "support")!;
const context = (state: AppState, group: EvidenceGroup, evaluation = current(state)) =>
  relevantEvidenceReviews(state.evidenceReviews ?? [], evaluation, state.bundle!.company_name, group, state.bundle!.charter_clauses);
function record(state: AppState, group: EvidenceGroup, status: EvidenceReview["status"], role: string, note = "Verified the stated source and comparison basis.") {
  return withSnapshots(applyEvidenceWorkflow(state, current(state), group, status, actor(role), note));
}
function edit(state: AppState, action: (next: AppState) => void) {
  const next = structuredClone(state);
  action(next);
  next.bundle!.dataset_version = "changed-" + crypto.randomUUID();
  return withSnapshots(next);
}

describe("evidence responsibilities and dispute lifecycle", () => {
  it("completes G1 through responsible clarification while preserving the independent quality warning", () => {
    const start = setup(), e1 = current(start);
    let state = record(start, "time", "submitted", "Operations", "Sam submitted distinct-task correction timing.");
    expect(current(state).evaluation_id).toBe(e1.evaluation_id);
    state = record(state, "quality", "disputed", "Quality", "QA definition requires clarification.");
    const disputed = current(state);
    expect(disputed.evaluation_id).not.toBe(e1.evaluation_id);
    expect(disputed.record.review_status).toBe("disputed");
    expect(context(state, "quality").currentStatus).toBe("disputed");
    expect(context(state, "quality").current?.actor.name).toBe("Priya Shah");
    expect(() => record(state, "quality", "confirmed", "Quality")).toThrow(/submit a clarification/);
    state = record(state, "quality", "submitted", "Quality", "Both samples use the same distinct-task definition; repeated correction rounds are one task.");
    expect(context(state, "quality").currentStatus).toBe("submitted");
    expect(context(state, "quality").openDisputes).toHaveLength(1);
    expect(current(state).record.review_status).toBe("disputed");
    state = record(state, "quality", "confirmed", "Quality", "Clarified definition reviewed; the quality limit remains breached.");
    const resolved = current(state);
    expect(resolved.record.review_status).toBe("confirmed");
    expect(context(state, "quality").currentStatus).toBe("confirmed");
    expect(context(state, "quality").openDisputes).toHaveLength(0);
    expect(context(state, "quality").events.map((r) => r.status)).toEqual(["disputed", "submitted", "confirmed"]);
    expect(context(state, "time").currentStatus).toBe("submitted");
    expect(resolved.metrics.net_value.value).toBe(200);
    expect(resolved.metrics.productivity_roi_pct.value).toBeCloseTo(7.142857);
    expect(resolved.record.current_errors).toBe(20);
    expect(resolved.record.current_checked).toBe(200);
    expect(resolved.states.quality.status).toBe("warning");
    expect(resolved.recommendation).toBe("Fix");
    expect(resolved.record.provenance).toEqual(e1.record.provenance);
    expect(start.evidenceReviews).toBeUndefined();
    expect(start.bundle!.metric_records[0].review_status).toBe("confirmed");
    expect(state.evaluations.find((e) => e.evaluation_id === disputed.evaluation_id)?.record.review_status).toBe("disputed");
  });

  it("does not resolve a time dispute when the quality issue is clarified and confirmed, including after new source data", () => {
    let state = record(setup(), "time", "disputed", "CFO", "The correction timing denominator needs clarification.");
    const timeDispute = context(state, "time").openDisputes[0];
    state = record(state, "quality", "disputed", "Quality", "Explain the QA definition.");
    state = edit(state, (s) => { s.bundle!.metric_records[0].review_hours_change = 6; });
    expect(context(state, "time").openDisputes[0].id).toBe(timeDispute.id);
    state = record(state, "quality", "submitted", "Quality", "A distinct task is counted once regardless of correction rounds.");
    state = record(state, "quality", "confirmed", "Quality");
    expect(context(state, "quality").openDisputes).toHaveLength(0);
    expect(context(state, "quality").currentStatus).toBe("confirmed");
    expect(context(state, "time").openDisputes.map((d) => d.id)).toEqual([timeDispute.id]);
    expect(context(state, "time").needsClarification).toBe(true);
    expect(current(state).record.review_status).toBe("disputed");
    state = record(state, "time", "submitted", "Operations", "Correction timing sums human work per distinct task and excludes review time.");
    state = record(state, "time", "confirmed", "CFO", "Current time evidence is reviewed; quality still prevents expansion.");
    expect(current(state).record.review_status).toBe("confirmed");
    expect(context(state, "time").openDisputes).toHaveLength(0);
    expect(current(state).states.quality.status).toBe("warning");
    const final = state.evidenceReviews!.at(-1) as ExtendedEvidenceReview;
    expect(final.resolves_dispute_ids).toEqual([timeDispute.id]);
  });

  it("requires a nonblank note and the responsible role for every transition", () => {
    const state = setup();
    expect(() => record(state, "time", "submitted", "Operations", "  ")).toThrow(/Describe/);
    expect(() => record(state, "quality", "disputed", "Quality", "\n")).toThrow(/review note/);
    expect(() => record(state, "time", "submitted", "Quality")).toThrow(/Operations must submit/);
    expect(() => record(state, "quality", "submitted", "CFO")).toThrow(/Quality must submit/);
    expect(() => record(state, "finance", "submitted", "CFO")).toThrow(/Finance must submit/);
    expect(() => record(state, "quality", "confirmed", "Finance")).toThrow(/Quality must review/);
    expect(() => record(state, "finance", "disputed", "Operations")).toThrow(/responsible role or CFO/);
    const submitted = record(state, "time", "submitted", "Operations");
    expect(() => record(submitted, "time", "confirmed", "Operations")).toThrow(/Finance or CFO must review/);
    expect(() => applyEvidenceWorkflow(state, current(state), "time", "submitted", { id: "", name: "", role: "Operations" }, "source")).toThrow(/named demo persona/);
  });

  it("requires current owner submission before a first review and records Finance→CFO cost handoff", () => {
    let state = setup();
    expect(() => record(state, "quality", "confirmed", "Quality")).toThrow(/must submit this evidence version/);
    state = record(state, "finance", "submitted", "Finance", "Monthly fees and allocation reconciled to this synthetic invoice.");
    state = record(state, "finance", "confirmed", "CFO", "The monthly valuation and disjoint cost categories are reviewed.");
    expect(context(state, "finance").currentStatus).toBe("confirmed");
    expect(context(state, "finance").events.map((r) => r.actor.role)).toEqual(["Finance", "CFO"]);
    expect(current(state).evaluation_id).toBe(current(setup()).evaluation_id);
  });

  it("requires a new clarification after a second dispute and after changing the disputed evidence", () => {
    let state = record(setup(), "quality", "disputed", "Quality", "Clarify QA source.");
    state = record(state, "quality", "submitted", "Quality", "Definition clarified.");
    state = record(state, "quality", "disputed", "CFO", "Clarify who checked the current sample.");
    expect(context(state, "quality").canConfirm).toBe(false);
    expect(() => record(state, "quality", "confirmed", "Quality")).toThrow(/every open issue/);
    state = record(state, "quality", "submitted", "Quality", "Both definition and QA responsibility are now documented.");
    expect(context(state, "quality").submission?.clarification_for_dispute_ids).toHaveLength(2);
    state = edit(state, (s) => { s.bundle!.metric_records[0].current_errors = 19; });
    expect(context(state, "quality").needsClarification).toBe(true);
    expect(() => record(state, "quality", "confirmed", "Quality")).toThrow(/every open issue/);
    state = record(state, "quality", "submitted", "Quality", "The revised current count is explained by the corrected sample source.");
    state = record(state, "quality", "confirmed", "Quality");
    expect(context(state, "quality").openDisputes).toHaveLength(0);
    expect(context(state, "quality").events.filter((r) => r.status === "disputed")).toHaveLength(2);
  });

  it.each(["unreviewed", "disputed"] as const)("restores the pre-dispute %s declaration without manufacturing a global confirmation", (declaration) => {
    let state = setup();
    state = edit(state, (s) => { s.bundle!.metric_records[0].review_status = declaration; });
    state = record(state, "quality", "disputed", "Quality", "Clarify definition.");
    state = record(state, "quality", "submitted", "Quality", "Definition clarified with the responsible owner.");
    state = record(state, "quality", "confirmed", "Quality");
    expect(context(state, "quality").openDisputes).toHaveLength(0);
    expect(current(state).record.review_status).toBe(declaration);
    expect(current(state).recommendation).not.toBe("Scale candidate");
  });

  it("preserves an explicit newer unreviewed declaration rather than restoring an earlier confirmed input", () => {
    let state = record(setup(), "quality", "disputed", "Quality", "Definition needs clarification.");
    state = edit(state, (s) => {
      s.bundle!.metric_records[0].review_status = "unreviewed";
      s.bundle!.metric_records[0].execution_hours_saved = 99;
    });
    state = record(state, "quality", "submitted", "Quality", "The independent quality source is clarified; other new inputs remain unreviewed.");
    expect(current(state).record.review_status).toBe("disputed");
    state = record(state, "quality", "confirmed", "Quality");
    expect(current(state).record.review_status).toBe("unreviewed");
  });

  it("retains actors, versions, dispute references and original source classification in audit records", () => {
    let state = record(setup(), "quality", "disputed", "CFO", "What is the shared error definition?");
    const dispute = context(state, "quality").openDisputes[0];
    state = record(state, "quality", "submitted", "Quality", "Shared definition confirmed for both samples.");
    state = record(state, "quality", "confirmed", "Quality", "Reviewed the clarification against the original source.");
    expect(state.audit).toHaveLength(3);
    expect(state.audit[0].payload.actor).toMatchObject({ name: "Alex Morgan", role: "CFO" });
    expect(state.audit.at(-1)?.payload.resolves_dispute_ids).toEqual([dispute.id]);
    expect(state.audit.at(-1)?.payload.actor).toMatchObject({ name: "Priya Shah", role: "Quality" });
    expect(state.audit[0].evaluation_id).toBe(dispute.evaluation_id);
    expect(state.evidenceReviews![0].created_at).toBe(dispute.created_at);
    expect(Object.values(current(state).record.provenance).every((p) => p.kind === "synthetic")).toBe(true);
  });

  it("rejects a review against a historical evaluation", () => {
    const initial = setup(), old = current(initial);
    const changed = edit(initial, (s) => { s.scenarios[old.record.record_id] = 50; });
    expect(() => applyEvidenceWorkflow(changed, old, "time", "submitted", actor("Operations"), "A stale source")).toThrow(/evidence changed/);
    expect(changed.evidenceReviews).toBeUndefined();
  });
});

describe("evidence group identity", () => {
  it("keeps QA confirmation across time/scenario/global version changes while requiring time resubmission", () => {
    let state = record(setup(), "quality", "submitted", "Quality");
    state = record(state, "quality", "confirmed", "Quality");
    state = record(state, "time", "submitted", "Operations");
    const qaFingerprint = context(state, "quality").current!.evidence_fingerprint;
    state = edit(state, (s) => { s.scenarios[current(s).record.record_id] = 50; });
    expect(context(state, "quality").current?.evidence_fingerprint).toBe(qaFingerprint);
    expect(context(state, "quality").currentStatus).toBe("confirmed");
    expect(context(state, "time").currentStatus).toBe("unreviewed");
    expect(context(state, "time").canConfirm).toBe(false);
    expect(() => record(state, "time", "confirmed", "CFO")).toThrow(/submit this evidence version/);
    expect(current(state).metrics.net_value.value).toBe(-550);
  });

  it("invalidates QA confirmation for a changed source or QA threshold even if the quality status stays Warning", () => {
    let state = record(setup(), "quality", "submitted", "Quality");
    state = record(state, "quality", "confirmed", "Quality");
    const sourceChanged = edit(state, (s) => { s.bundle!.metric_records[0].provenance.current_checked.source_ref = "corrected-QA-source"; });
    expect(current(sourceChanged).states.quality.status).toBe("warning");
    expect(context(sourceChanged, "quality").currentStatus).toBe("unreviewed");
    const thresholdChanged = edit(state, (s) => {
      s.bundle!.charter_clauses.find((c) => c.pilot_id === "support" && c.rule_key === "max_error_rate_pct")!.threshold = 9;
    });
    expect(current(thresholdChanged).states.quality.status).toBe("warning");
    expect(context(thresholdChanged, "quality").currentStatus).toBe("unreviewed");
    expect(context(thresholdChanged, "quality").events).toHaveLength(2);
  });

  it("does not invalidate quality review for adoption policy, money, or unrelated source changes", () => {
    let state = record(setup(), "quality", "submitted", "Quality");
    state = record(state, "quality", "confirmed", "Quality");
    state = edit(state, (s) => {
      s.bundle!.metric_records[0].subscription_gbp = 1600;
      s.bundle!.metric_records[0].provenance.subscription_gbp.source_ref = "new-fees";
      s.bundle!.charter_clauses.find((c) => c.pilot_id === "support" && c.rule_key === "adoption_min_pct")!.threshold = 20;
    });
    expect(context(state, "quality").currentStatus).toBe("confirmed");
    expect(current(state).metrics.net_value.value).toBe(100);
  });

  it("does not leak disputes into a different company, pilot, or reporting month", () => {
    const state = record(setup(), "quality", "disputed", "CFO", "Clarify source.");
    const e = current(state), reviews = state.evidenceReviews!;
    expect(relevantEvidenceReviews(reviews, e, "Another company", "quality").events).toHaveLength(0);
    expect(relevantEvidenceReviews(reviews, { ...e, pilot_id: "engineering" }, state.bundle!.company_name, "quality").events).toHaveLength(0);
    expect(relevantEvidenceReviews(reviews, { ...e, month: "2026-12" }, state.bundle!.company_name, "quality").events).toHaveLength(0);
    expect(context(state, "finance").events).toHaveLength(0);
  });

  it("keeps legacy stamps restricted to their exact evaluation", () => {
    const state = setup(), e = current(state);
    const legacy: EvidenceReview = {
      id: "old", company_name: state.bundle!.company_name, evaluation_id: e.evaluation_id,
      pilot_id: e.pilot_id, month: e.month, group: "quality", status: "disputed",
      actor: actor("Quality"), created_at: "2026-12-01T10:00:00Z", note: "Legacy request.",
    };
    expect(relevantEvidenceReviews([legacy], e, legacy.company_name, "quality").openDisputes).toHaveLength(1);
    const newer = { ...e, evaluation_id: e.evaluation_id + "-new" } as Evaluation;
    expect(relevantEvidenceReviews([legacy], newer, legacy.company_name, "quality").events).toHaveLength(0);
  });

  it("fingerprints raw values and provenance without depending on dataset/review flags or clause order", () => {
    const state = setup(), e = current(state), clauses = state.bundle!.charter_clauses;
    const before = evidenceGroupFingerprint(e, "quality", clauses);
    expect(evidenceGroupFingerprint({ ...e, input_version: "another", record: { ...e.record, review_status: "disputed" } }, "quality", [...clauses].reverse())).toBe(before);
    expect(evidenceGroupFingerprint({ ...e, record: { ...e.record, current_errors: 0 } }, "quality", clauses)).not.toBe(before);
    expect(evidenceGroupFingerprint({ ...e, record: { ...e.record, current_errors: null } }, "quality", clauses)).not.toBe(before);
    expect(evidenceGroupFingerprint(e, "finance", clauses)).not.toBe(before);
  });
});
