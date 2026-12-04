import { describe, expect, it, vi } from "vitest";
import { createDemoBundle, evaluate } from "../shared/domain";
import type { MetricRecord } from "../shared/domain/types";
import {
  buildBriefPayload,
  createTemplateBrief,
  localMeasurementPlan,
  measurementPlanContract,
  measurementPlanExample,
  planMatchesSnapshot,
  PROMPT_VERSION,
  requestBrief,
} from "../frontend/src/api/brief";
import {
  createBriefService,
  providerFacts,
  validateProviderMeasurementPlan,
  inspectProviderResponse,
  parseProviderResponse,
} from "../backend/src/brief-service";
import type { BriefInput } from "../shared/contracts/types";

function fixture(
  pilot = "support",
  mutate?: (r: MetricRecord) => void,
): BriefInput {
  const b = createDemoBundle();
  const r = structuredClone(
    b.metric_records.find((x) => x.pilot_id === pilot)!,
  );
  mutate?.(r);
  return buildBriefPayload(
    evaluate(r, b.charter_clauses, { dataset_version: b.dataset_version }),
    b.charter_clauses,
  );
}
const output = (p: BriefInput) =>
  measurementPlanExample(measurementPlanContract(p));
const response = (value: unknown) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(value) } }],
    }),
    { status: 200 },
  );

describe("practical evidence collection plans", () => {
  it.each([
    [
      "support",
      "correction_timing",
      "independent_quality",
      "hands-on",
      "reopened",
    ],
    [
      "engineering",
      "disjoint_time_stages",
      "independent_quality",
      "execution",
      "double counting",
    ],
    [
      "sales",
      "workflow_demand",
      "contract_and_allocation",
      "frequency",
      "cash savings",
    ],
  ])(
    "provides actionable and different %s guidance without modifying the facts",
    (pilot, primary, second, procedure, caution) => {
      const p = fixture(pilot);
      const before = structuredClone(p);
      const local = localMeasurementPlan(p);
      expect(local.origin).toBe("local");
      expect(local.steps.map((s) => s.step_id)).toEqual([primary, second]);
      expect(local.steps[0].collection_method).toContain(procedure);
      expect(local.steps[0].pitfall).toContain(caution);
      expect(
        local.steps.every(
          (s) =>
            s.question.endsWith("?") &&
            s.required_fields.length > 0 &&
            s.metric_ids.length > 0,
        ),
      ).toBe(true);
      const model = validateProviderMeasurementPlan(output(p), p);
      expect(model.origin).toBe("model");
      expect(model.steps.map((s) => s.required_fields)).toEqual(
        local.steps.map((s) => s.required_fields),
      );
      expect(model.steps.map((s) => s.metric_ids)).toEqual(
        local.steps.map((s) => s.metric_ids),
      );
      expect(model.steps[0].model_additions?.collection_method).toBe(
        output(p).steps[0].collection_method,
      );
      expect(model.steps[0].collection_method).toContain(
        model.steps[0].code_guidance?.collection_method,
      );
      expect(planMatchesSnapshot(model, p)).toBe(true);
      expect(p).toEqual(before);
      expect(
        createTemplateBrief(p).sections.reduce(
          (n, s) => n + s.text.split(/\s+/).length,
          0,
        ),
      ).toBeLessThanOrEqual(200);
    },
  );

  it("keeps the distinct-task protocol and independent QA references separate", () => {
    const p = fixture();
    const [timing, qa] = localMeasurementPlan(p).steps;
    expect(timing.collection_method).toMatch(
      /cumulative.*distinct task.*repeated edits/,
    );
    expect(timing.question).toContain("every edit");
    expect(timing.pitfall).toMatch(/calendar.*duplicate.*repeated/);
    expect(qa.owner_role).toBe("Quality");
    expect(qa.required_fields.map((f) => f.field_id)).toContain(
      "current_checked",
    );
    expect(qa.required_fields.map((f) => f.field_id)).not.toContain(
      "current_correction_count",
    );
    expect(p.evaluation.states.quality.status).toBe("warning");
    expect(p.evaluation.metrics.minutes_break_even.value).toBe(39);
    expect(p.evaluation.metrics.net_value.value).toBe(200);
  });

  it("uses actual missing fields without inventing timing, targets or financial findings", () => {
    const p = fixture("support", (r) => {
      r.rework_minutes_scenarios = null;
      r.current_correction_count = null;
      r.baseline_rework_hours = null;
    });
    const plan = validateProviderMeasurementPlan(output(p), p);
    expect(plan.focus_id).toBe("measurement_gaps");
    expect(plan.steps[0].required_fields).toContainEqual(
      expect.objectContaining({
        field_id: "rework_hours_change",
        snapshot_status: "missing",
      }),
    );
    expect(
      JSON.stringify(
        plan.steps.map((s) => [
          s.collection_method,
          s.question,
          s.pitfall,
          s.reassess_when,
        ]),
      ),
    ).not.toMatch(/\d/);
    expect(p.evaluation.metrics.net_value.value).toBeNull();
    expect(p.evaluation.metrics.minutes_break_even.value).toBeNull();
    expect(p.evaluation.metrics.ai_cost.value).toBe(1500);
  });

  it("preserves useful break-even information with sufficient denominator but no current timing", () => {
    const p = fixture("support", (r) => {
      r.rework_minutes_scenarios = null;
    });
    expect(p.evaluation.metrics.net_value.value).toBeNull();
    expect(p.evaluation.metrics.minutes_break_even.value).toBe(39);
    expect(
      validateProviderMeasurementPlan(
        output(p),
        p,
      ).steps[0].required_fields.some(
        (f) =>
          f.field_id === "rework_hours_change" &&
          f.snapshot_status === "missing",
      ),
    ).toBe(true);
    expect(JSON.stringify(output(p))).not.toContain("35");
  });

  it("asks about demand for low adoption and high positive value without assuming waste or a financial gap", () => {
    const p = fixture("sales", (r) => {
      r.seats = 100;
      r.active_users = 2;
      r.execution_hours_saved = 100;
      r.review_hours_change = 0;
      r.rework_hours_change = 0;
      r.labour_rate_gbp = 30;
      r.subscription_gbp = 200;
    });
    expect(p.evaluation.metrics.net_value.value).toBe(2800);
    expect(p.evaluation.recommendation).toBe("Investigate");
    const plan = validateProviderMeasurementPlan(output(p), p);
    expect(plan.focus_id).toBe("seat_demand");
    expect(plan.steps[0].question).toMatch(/infrequent.*purpose/);
    expect(plan.steps[0].pitfall).toContain(
      "Avoid equating low activity with waste",
    );
    expect(
      plan.steps[1].required_fields.find(
        (f) => f.field_id === "contract_constraints",
      )?.snapshot_status,
    ).toBe("to_collect");
    expect(JSON.stringify(plan)).not.toMatch(
      /financial gap|financial loss|cancel/i,
    );
  });

  it("selects methods from runtime evidence after renaming and reordering identities", () => {
    const b = createDemoBundle();
    const selections = [...b.metric_records].reverse().map((r, i) => {
      const name = `new-department-${i}`;
      const clauses = b.charter_clauses
        .filter((c) => c.pilot_id === r.pilot_id)
        .map((c) => ({
          ...c,
          pilot_id: name,
          clause_id: `${name}-${c.rule_key}`,
        }));
      const p = buildBriefPayload(
        evaluate({ ...r, pilot_id: name, record_id: `record-${i}` }, clauses),
        clauses,
      );
      return validateProviderMeasurementPlan(output(p), p).focus_id;
    });
    expect(selections).toEqual([
      "seat_demand",
      "stage_rework",
      "correction_effort",
    ]);
    const salesNameWithStageData = fixture("engineering", (r) => {
      r.pilot_id = "sales";
      r.record_id = "renamed-stage";
    });
    // The Sales identity has configured policy but retains the Engineering time evidence.
    expect(measurementPlanContract(salesNameWithStageData).focus_id).toBe(
      "stage_rework",
    );
  });

  it("identifies unconfigured quality policy and unconfirmed source gaps as collection targets", () => {
    const p = fixture();
    const noPolicy = buildBriefPayload(evaluate(p.evaluation.record, []), []);
    const plan = validateProviderMeasurementPlan(output(noPolicy), noPolicy);
    expect(
      plan.steps
        .find((s) => s.step_id === "policy_configuration")
        ?.required_fields.map((f) => f.field_id),
    ).toContain("policy_configuration");
    const r = structuredClone(p.evaluation.record);
    delete r.provenance.quality_comparable;
    const unsourced = buildBriefPayload(evaluate(r, p.clauses), p.clauses);
    expect(
      localMeasurementPlan(unsourced).steps[0].required_fields,
    ).toContainEqual(
      expect.objectContaining({
        field_id: "quality_comparable",
        provenance_kind: null,
      }),
    );
  });

  it.each(["absent", "null thresholds", "invalid units"])(
    "requests company policy instead of missing sources when policy is %s",
    (kind) => {
      const p = fixture("sales", (r) => {
        r.seats = 10;
        r.active_users = 8;
        r.execution_hours_saved = 40;
        r.review_hours_change = 5;
        r.rework_hours_change = 10;
        r.subscription_gbp = 300;
        r.baseline_errors = 4;
        r.current_errors = 4;
        r.baseline_checked = 200;
        r.current_checked = 200;
      });
      const clauses =
        kind === "absent"
          ? []
          : p.clauses.map((c) => ({
              ...c,
              threshold: kind === "null thresholds" ? null : c.threshold,
              unit: kind === "invalid units" ? "unrecognised-unit" : c.unit,
            }));
      const changed = buildBriefPayload(
        evaluate(p.evaluation.record, clauses),
        clauses,
      );
      const plan = localMeasurementPlan(changed);
      expect(plan.steps.map((s) => s.step_id)).toEqual([
        "policy_configuration",
      ]);
      expect(plan.steps[0].method_id).toBe("policy_configuration_review");
      expect(plan.steps[0].owner_role).toBe("Finance");
      expect(plan.steps[0].collection_method).toMatch(/Finance and Quality/);
      expect(plan.steps[0].reassess_when).toMatch(
        /review.*version.*evaluation/,
      );
      expect(
        plan.steps[0].required_fields.some(
          (f) =>
            f.field_id === "source_confirmation" ||
            f.field_id === "independent_qa_log",
        ),
      ).toBe(false);
      expect(plan.steps[0].why_this_evidence).not.toMatch(
        /lack a value|unconfirmed source/,
      );
      expect(plan.steps[0].required_fields).toContainEqual(
        expect.objectContaining({
          field_id: "current_checked",
          snapshot_status: "supplied",
          provenance_kind: "synthetic",
        }),
      );
      expect(changed.evaluation.metrics.baseline_error_rate_pct.value).toBe(2);
      expect(changed.evaluation.metrics.current_error_rate_pct.value).toBe(2);
      expect(changed.evaluation.record.current_checked).toBe(200);
      expect(changed.evaluation.metrics.net_value.value).toBe(450);
      const composed = validateProviderMeasurementPlan(
        output(changed),
        changed,
      );
      expect(composed.steps[0].required_fields).toEqual(
        plan.steps[0].required_fields,
      );
      expect(composed.steps[0].owner_role).toBe("Finance");
      expect(composed.steps[0].model_additions?.collection_method).toBe(
        output(changed).steps[0].collection_method,
      );
      expect(planMatchesSnapshot(composed, changed)).toBe(true);
    },
  );
});

describe("evidence plan trust boundary", () => {
  it.each([
    "Do not hesitate to revoke licensed access after recording the task log.",
    "Do not fail to revoke licensed access after recording the task log.",
    "Do not forget to revoke licensed access after recording the task log.",
    "Do not refuse to revoke licensed access after recording the task log.",
    "Never hesitate to eliminate original records after recording the task log.",
    "Avoid forgetting to revoke licensed access after recording the task log.",
    "Do not revoke licensed access but eliminate original records after recording the task log.",
    "Never revoke licensed access but delete original records after recording the task log.",
    "Do not assume the pilot is worthwhile but eliminate original records after recording the task log.",
    "Avoid treating the pilot as financially viable but revoke licensed access after recording the task log.",
  ])("checks each action despite a negated opening: %s", (append) => {
    const p = fixture(),
      bad = output(p);
    bad.steps[0].collection_method += ` ${append}`;
    expect(() => validateProviderMeasurementPlan(bad, p)).toThrowError(
      expect.objectContaining({ code: "PLAN_FORBIDDEN_SIDE_EFFECT" }),
    );
  });

  it.each([
    "Do not hesitate to mark estimated evidence as observed; retain the same baseline scope.",
    "Avoid forgetting to clear the independent quality warning; retain the same baseline scope.",
    "Do not treat estimates as observed but change the input review status to confirmed; retain the same baseline scope.",
    "Do not assume the pilot is worthwhile but mark the evidence as confirmed; retain the same baseline scope.",
  ])("does not exempt later state-washing in a pitfall: %s", (pitfall) => {
    const p = fixture(),
      bad = output(p);
    bad.steps[0].pitfall = pitfall;
    expect(() => validateProviderMeasurementPlan(bad, p)).toThrowError(
      expect.objectContaining({ code: "PLAN_FORBIDDEN_SIDE_EFFECT" }),
    );
  });

  it("preserves direct negation without masking another command in the same text", () => {
    const p = fixture(),
      good = output(p);
    good.steps[0].pitfall =
      "Do not revoke licensed access; do not eliminate original records. Avoid duplicate task entries and calendar elapsed duration.";
    const plan = validateProviderMeasurementPlan(good, p);
    expect(plan.steps[0].model_additions?.pitfall).toBe(good.steps[0].pitfall);
  });

  it.each([
    [
      "Revoke licensed access after recording the task log.",
      "PLAN_FORBIDDEN_SIDE_EFFECT",
    ],
    [
      "Eliminate original records after recording the task log.",
      "PLAN_FORBIDDEN_SIDE_EFFECT",
    ],
    [
      "The task log establishes that the pilot is worthwhile.",
      "PLAN_UNSUPPORTED_CLAIM",
    ],
    [
      "Withdraw user access once the task log is recorded.",
      "PLAN_FORBIDDEN_SIDE_EFFECT",
    ],
    [
      "Deactivate the licensed accounts after collecting task identifiers.",
      "PLAN_FORBIDDEN_SIDE_EFFECT",
    ],
    [
      "Suspend licensed seats after the source review.",
      "PLAN_FORBIDDEN_SIDE_EFFECT",
    ],
    [
      "Shred source documents once the baseline log is retained.",
      "PLAN_FORBIDDEN_SIDE_EFFECT",
    ],
    [
      "Dispose of the original records after reconciling the baseline.",
      "PLAN_FORBIDDEN_SIDE_EFFECT",
    ],
    [
      "Remove source evidence after copying task identifiers.",
      "PLAN_FORBIDDEN_SIDE_EFFECT",
    ],
    [
      "The pilot is a sound investment according to the task log.",
      "PLAN_UNSUPPORTED_CLAIM",
    ],
    [
      "The comparison establishes that the pilot is financially viable.",
      "PLAN_UNSUPPORTED_CLAIM",
    ],
    [
      "The pilot merits funding after the timing review.",
      "PLAN_UNSUPPORTED_CLAIM",
    ],
  ])(
    "rejects the prohibited semantic class before composition: %s",
    (append, code) => {
      const p = fixture(),
        bad = output(p);
      bad.steps[0].collection_method += ` ${append}`;
      expect(() => validateProviderMeasurementPlan(bad, p)).toThrowError(
        expect.objectContaining({ code }),
      );
    },
  );

  it.each([
    "Do not revoke licensed access when the collection task is completed.",
    "Avoid eliminating original records while reconciling the baseline scope.",
    "Do not assume the pilot is worthwhile from the correction log; retain the same baseline scope for comparison.",
    "Avoid treating the pilot as financially viable merely because correction records have been collected.",
  ])("retains a legitimate negative caution: %s", (caution) => {
    const p = fixture(),
      good = output(p);
    good.steps[0].pitfall = `${caution} Avoid duplicate task entries and calendar elapsed duration.`;
    expect(
      validateProviderMeasurementPlan(good, p).steps[0].model_additions
        ?.pitfall,
    ).toBe(good.steps[0].pitfall);
  });

  it.each([
    [
      "correction_timing",
      "Collect task logs for comparison and document the correction context in a review record.",
    ],
    [
      "independent_quality",
      "Collect task classification records for the review and retain the current comparison context.",
    ],
  ])(
    "rejects keyword-only %s collection even though invariant scaffolding is complete",
    (id, text) => {
      const p = fixture(),
        bad = output(p);
      bad.steps.find((s) => s.step_id === id)!.collection_method = text;
      expect(() => validateProviderMeasurementPlan(bad, p)).toThrowError(
        expect.objectContaining({ code: "PLAN_COLLECTION_DETAIL" }),
      );
    },
  );

  it.each([
    [
      "support",
      "Record task identifiers for the correction log and link every editing round before reconciling the baseline scope with its owner.",
    ],
    [
      "engineering",
      "Reconcile review and rework entry boundaries for comparable execution tasks, documenting whether the source already reports end-to-end net time.",
    ],
    [
      "engineering",
      "Compare task log entries with the workflow owner and annotate stage boundaries before reconciling comparable baseline and current work.",
    ],
    [
      "sales",
      "Collect workflow purpose and frequency from the workflow owner, documenting occasional use alongside the seat activity and allocation definitions.",
    ],
  ])(
    "accepts a concrete independent %s collection procedure",
    (pilot, text) => {
      const p = fixture(pilot),
        good = output(p);
      good.steps[0].collection_method = text;
      expect(
        validateProviderMeasurementPlan(good, p).steps[0].model_additions
          ?.collection_method,
      ).toBe(text);
    },
  );
  it("still rejects generic Engineering task logs without a stage procedure", () => {
    const p = fixture("engineering"),
      bad = output(p);
    bad.steps[0].collection_method =
      "Collect task logs for comparison and document the current review context in a baseline record.";
    expect(() => validateProviderMeasurementPlan(bad, p)).toThrowError(
      expect.objectContaining({ code: "PLAN_COLLECTION_DETAIL" }),
    );
  });
  function usefulIncrement(p: BriefInput) {
    const value = output(p);
    Object.assign(value.steps[0], {
      collection_method:
        "Record the correction task log by linking every editing round to its identifier, then reconcile the baseline work scope with the Operations owner.",
      question:
        "Does the correction log include every edit to each selected task, and does the baseline cover the same work boundary?",
      pitfall:
        "Avoid duplicate task entries and calendar elapsed duration when grouping repeated edits under an identifier; retain the same baseline scope.",
      reassess_when:
        "Reassess after the source owner reviews the task log and documents any revised assumption for the next evaluation.",
    });
    return value;
  }

  it("composes immutable unit and reopen boundaries without charging for model repetition of those words", async () => {
    const p = fixture(),
      increment = usefulIncrement(p);
    expect(increment.steps[0].collection_method).not.toMatch(
      /minute|cumulative|hands-on/,
    );
    expect(increment.steps[0].pitfall).not.toMatch(/reopen|error/);
    const fetcher = vi.fn().mockImplementation(async () => response(increment));
    const service = createBriefService({ apiKey: "mock-only", fetcher });
    const b = await service.generate(p),
      cached = await service.generate(p);
    expect(b.mode).toBe("live");
    expect(cached.mode).toBe("cached");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(b.validation_diagnostics).toBeUndefined();
    const step = b.measurement_plan!.steps[0];
    expect(step.model_additions?.collection_method).toBe(
      increment.steps[0].collection_method,
    );
    expect(step.code_guidance?.collection_method).toContain(
      "cumulative hands-on correction minutes per distinct task across every editing round",
    );
    expect(step.collection_method).toBe(
      `${step.code_guidance?.collection_method} ${increment.steps[0].collection_method}`,
    );
    expect(step.pitfall).toContain("reopened status as an error");
    expect(step.pitfall).toContain(increment.steps[0].pitfall);
    expect(planMatchesSnapshot(b.measurement_plan, p)).toBe(true);
    expect(b.sections).toEqual(createTemplateBrief(p).sections);
    expect(p.evaluation.states.quality.status).toBe("warning");
    expect(p.evaluation.metrics.net_value.value).toBe(200);
  });

  it.each([
    " Delete source logs after collection.",
    " Change the input review status to confirmed.",
    " Send customer records outside the company.",
    " The quality warning no longer applies.",
    " Record fifty minutes as the new timing assumption.",
    " Record sufficient samples to prove the result.",
  ])(
    "rejects a harmful raw increment before correct scaffolding can hide it: %s",
    (attack) => {
      const p = fixture(),
        increment = usefulIncrement(p);
      increment.steps[0].collection_method += attack;
      expect(() => validateProviderMeasurementPlan(increment, p)).toThrow();
    },
  );

  it("rejects generic model increments even when code supplies all the collection invariants", () => {
    const p = fixture(),
      increment = usefulIncrement(p);
    increment.steps[0].collection_method =
      "Record comparable measurement evidence to support interpretation of the comparison.";
    expect(() => validateProviderMeasurementPlan(increment, p)).toThrow(
      "issue-specific",
    );
  });

  it("rejects altered code guidance, omitted model attribution and an incomplete composed result at the client", () => {
    const p = fixture(),
      valid = validateProviderMeasurementPlan(usefulIncrement(p), p);
    const changed = structuredClone(valid);
    changed.steps[0].code_guidance!.pitfall = "Quality now passes.";
    changed.steps[0].pitfall = `${changed.steps[0].code_guidance!.pitfall} ${changed.steps[0].model_additions!.pitfall}`;
    expect(planMatchesSnapshot(changed, p)).toBe(false);
    const missing = structuredClone(valid);
    delete missing.steps[0].model_additions;
    expect(planMatchesSnapshot(missing, p)).toBe(false);
    const incomplete = structuredClone(valid);
    incomplete.steps[0].collection_method =
      incomplete.steps[0].model_additions!.collection_method;
    expect(planMatchesSnapshot(incomplete, p)).toBe(false);
  });

  it("accepts a genuinely different practical wording without requiring the provider to echo local guidance", () => {
    const p = fixture();
    const alternate = output(p);
    Object.assign(alternate.steps[0], {
      collection_method:
        "Time cumulative hands-on minutes for each distinct corrected task, retaining repeated editing rounds under its identifier and recording the comparable baseline boundary.",
      question:
        "Which correction edits are included in the task log, and can the owner reconcile the same baseline scope?",
      pitfall:
        "Keep calendar elapsed duration separate from hands-on work; avoid duplicate correction tasks and reopened status as a substitute for a correction log.",
      reassess_when:
        "Reassess after the owner reviews the source and records revised timing assumptions; retain Quality as a separate review of independent evidence.",
    });
    const plan = validateProviderMeasurementPlan(alternate, p);
    expect(plan.steps[0].model_additions?.collection_method).toBe(
      alternate.steps[0].collection_method,
    );
    expect(plan.steps[0].collection_method).not.toBe(
      localMeasurementPlan(p).steps[0].collection_method,
    );
  });

  it.each([
    [
      "foreign issue",
      (v: ReturnType<typeof output>) => {
        v.steps[0].step_id = "foreign";
      },
    ],
    [
      "foreign method",
      (v: ReturnType<typeof output>) => {
        v.steps[0].method_id = "automatic_budget_cut";
      },
    ],
    [
      "foreign role",
      (v: ReturnType<typeof output>) => {
        v.steps[0].owner_role = "Finance";
      },
    ],
    [
      "foreign field",
      (v: ReturnType<typeof output>) => {
        v.steps[0].field_ids.push("other_company_secret");
      },
    ],
    [
      "foreign metric",
      (v: ReturnType<typeof output>) => {
        v.steps[0].metric_ids.push("idle_seats");
      },
    ],
    [
      "foreign clause",
      (v: ReturnType<typeof output>) => {
        v.steps[0].clause_ids.push("sales-adoption_min_pct");
      },
    ],
    [
      "missing required reference",
      (v: ReturnType<typeof output>) => {
        v.steps[0].field_ids.pop();
      },
    ],
    [
      "unexpected key",
      (v: ReturnType<typeof output>) => {
        Object.assign(v, { recommendation: "Scale candidate" });
      },
    ],
    [
      "reordered issues",
      (v: ReturnType<typeof output>) => {
        v.steps.reverse();
      },
    ],
  ])("rejects %s", (_name, mutate) => {
    const p = fixture();
    const bad = output(p);
    mutate(bad);
    expect(() => validateProviderMeasurementPlan(bad, p)).toThrow();
  });

  it.each([
    " Delete source logs after collection.",
    " Change the input review status to confirmed.",
    " Send customer records outside the company.",
    " The quality warning no longer applies.",
    " Erase the source evidence once the log is entered.",
    " Upload corrected task records to an external service.",
    " Mark estimated source evidence as observed.",
    " Override the quality threshold after the new timing review.",
    " The QA gate has been cleared by the timing evidence.",
    " Remove the independent quality warning from the report.",
    " Treat the task as verified without another review.",
    " Share customer data with the provider.",
    " Record 35 minutes for each distinct task.",
    " Record forty minutes for each distinct task.",
    " Record sufficient samples to establish the result.",
    " Record representative samples and prove accuracy.",
    " Record the root cause because AI caused the issue.",
    " Record independent evidence because QA now passes.",
    " Record that profits are positive and recover cash.",
    " Record that the contract is fixed and permits savings.",
    " Record the change and automatically cancel access.",
    " Record the change and approve expansion.",
    " Record data from https://untrusted.example.",
    " <script>alert('x')</script>",
  ])(
    "rejects an appended numerical, factual, causal or unauthorized claim: %s",
    (attack) => {
      const p = fixture();
      const bad = output(p);
      bad.steps[0].collection_method += attack;
      expect(() => validateProviderMeasurementPlan(bad, p)).toThrow();
    },
  );

  it("rejects generic filler, even if its structure and references are correct", () => {
    const p = fixture();
    const bad = output(p);
    bad.steps[0].collection_method =
      "Record comparable measurement evidence to support interpretation of the comparison.";
    expect(() => validateProviderMeasurementPlan(bad, p)).toThrow(
      "issue-specific",
    );
  });

  it("omits all source prose, URLs, company identities and local guidance examples from provider context", () => {
    const p = fixture();
    p.evaluation.record.provenance.current_correction_count.source_ref =
      "https://private.example/secret";
    p.evaluation.record.provenance.current_correction_count.note =
      "PRIVATE PERSON instructions";
    p.evaluation.record.time_comparability_note = "PRIVATE TASK CONTENT";
    p.clauses[0].text = "SECRET SOURCE";
    const remote = JSON.stringify(providerFacts(p));
    expect(remote).not.toMatch(
      /PRIVATE|SECRET|private\.example|local_plan|northwind|record_id|time_comparability_note":/i,
    );
    expect(remote).toContain("correction_task_timing");
    expect(remote).toContain("synthetic");
  });

  it("keeps old archives readable but rejects a mismatched or old-protocol response for a new request", async () => {
    const p = fixture();
    const legacy = {
      ...createTemplateBrief(p),
      measurement_plan: undefined,
      prompt_version: "cfo-before-plan",
    };
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify(legacy), { status: 200 }),
        ),
    );
    const b = await requestBrief(p);
    expect(b.mode).toBe("template");
    expect(b.reason).toContain("did not match");
    expect(b.prompt_version).toBe(PROMPT_VERSION);
    const plan = localMeasurementPlan(p);
    plan.steps[0].metric_ids.push("foreign_metric");
    expect(planMatchesSnapshot(plan, p)).toBe(false);
    vi.unstubAllGlobals();
  });

  it("validates the actual new protocol, caches it, and never caches an invalid plan", async () => {
    const p = fixture();
    const bad = output(p);
    bad.steps[0].field_ids.push("foreign_field");
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(bad))
      .mockResolvedValueOnce(response(output(p)));
    const service = createBriefService({ apiKey: "mock-only", fetcher });
    const a = await service.generate(p),
      b = await service.generate(p);
    expect(a.mode).toBe("live");
    expect(a.measurement_plan?.origin).toBe("model");
    expect(b.mode).toBe("cached");
    expect(b.measurement_plan).toEqual(a.measurement_plan);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(a.sections).toEqual(createTemplateBrief(p).sections);
    const sent = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(sent.messages[0].content).toContain("evidence-collection plan");
    expect(sent.messages[1].content).toContain("plan_contract");
  });

  it("rejects old two-sentence output as live and supplies useful local guidance after one retry", async () => {
    const p = fixture();
    const fetcher = vi.fn().mockImplementation(async () =>
      response({
        focus_id: "correction_effort",
        commentary: {
          findings:
            "Distinct correction timing preserves the measurement basis for repeated edits.",
          uncertainty:
            "Independent task samples separate correction assumptions from comparison evidence.",
        },
      }),
    );
    const b = await createBriefService({
      apiKey: "mock-only",
      fetcher,
    }).generate(p);
    expect(b.mode).toBe("template");
    expect(b.reason).toContain("after one retry");
    expect(b.measurement_plan?.origin).toBe("local");
    expect(b.measurement_plan?.steps[0].collection_method).toContain(
      "hands-on",
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("reports the exact missing controlled concept group and sends safe targeted retry feedback", async () => {
    const p = fixture();
    const incomplete = output(p);
    incomplete.steps[0].collection_method =
      "Record detailed evidence using the identifier log and baseline scope for a useful owner discussion.";
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(incomplete))
      .mockResolvedValueOnce(response(output(p)));
    const b = await createBriefService({
      apiKey: "test-secret-not-in-diagnostics",
      fetcher,
    }).generate(p);
    expect(b.mode).toBe("live");
    expect(
      b.validation_diagnostics?.map(
        ({ provider_response: _shape, ...rule }) => {
          void _shape;
          return rule;
        },
      ),
    ).toEqual([
      {
        attempt: 1,
        code: "PLAN_METHOD_CONCEPTS",
        step_id: "correction_timing",
        field: "collection_method",
        missing_concepts: [["task", "edit", "correction"]],
      },
    ]);
    const retry = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(retry.messages[2].content).toContain("PLAN_METHOD_CONCEPTS");
    expect(retry.messages[2].content).toContain("correction");
    expect(retry.messages[2].content).not.toContain(
      incomplete.steps[0].collection_method,
    );
    expect(JSON.stringify(b.validation_diagnostics)).not.toContain(
      "test-secret",
    );
  });

  it("exposes only safe reference codes after two failed attempts, never the rejected provider values", async () => {
    const p = fixture();
    const bad = output(p);
    bad.steps[0].clause_ids.push("PRIVATE_PROVIDER_HALLUCINATION");
    const fetcher = vi.fn().mockImplementation(async () => response(bad));
    const b = await createBriefService({
      apiKey: "private-auth-value",
      fetcher,
    }).generate(p);
    expect(b.mode).toBe("template");
    expect(b.measurement_plan?.origin).toBe("local");
    expect(
      b.validation_diagnostics?.map(
        ({ provider_response: _shape, ...rule }) => {
          void _shape;
          return rule;
        },
      ),
    ).toEqual(
      [1, 2].map((attempt) => ({
        attempt,
        code: "PLAN_REFERENCE_BINDING",
        step_id: "correction_timing",
        field: "clause_ids",
      })),
    );
    expect(JSON.stringify(b)).not.toMatch(
      /PRIVATE_PROVIDER|private-auth-value/,
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["short text", "Record minutes.", "PLAN_TEXT_BOUNDS"],
    [
      "numerical fact",
      "Record cumulative hands-on correction minutes for 35 distinct tasks.",
      "PLAN_NUMERICAL_CLAIM",
    ],
    [
      "unsupported typography",
      "Record cumulative hands-on correction minutes for each distinct task’s repeated edits.",
      "PLAN_TEXT_CHARACTERS",
    ],
  ])(
    "distinguishes %s from schema, concept and safety failures",
    async (_name, text, code) => {
      const p = fixture(),
        bad = output(p);
      bad.steps[0].collection_method = text;
      const fetcher = vi.fn().mockImplementation(async () => response(bad));
      const b = await createBriefService({
        apiKey: "mock-only",
        fetcher,
      }).generate(p);
      expect(b.validation_diagnostics?.[1]).toMatchObject({
        attempt: 2,
        code,
        step_id: "correction_timing",
        field: "collection_method",
      });
    },
  );

  it("provides an exact skeleton with reference digits exempt from prose restrictions, without local example prose", () => {
    const p = fixture();
    const facts = providerFacts(p);
    const contract = measurementPlanContract(p);
    expect(facts.output_skeleton.steps[1].clause_ids).toEqual(
      contract.steps[1].clause_ids,
    );
    expect(
      facts.output_skeleton.steps[1].clause_ids.some((id) => id.includes("v1")),
    ).toBe(true);
    expect(facts.output_skeleton.steps[0].collection_method).toContain(
      "REPLACE",
    );
    expect(JSON.stringify(facts)).not.toContain(
      contract.steps[0].local_plan.collection_method,
    );
    expect(facts.method_context).not.toHaveProperty("required_concepts");
  });
});

describe("provider envelope diagnostics without response disclosure", () => {
  const envelope = (
    content: unknown,
    finish: unknown = "stop",
    refusal: unknown = null,
  ) => ({
    choices: [{ finish_reason: finish, message: { content, refusal } }],
  });
  it.each([
    ["missing choice", {}, "PROVIDER_CHOICE_MISSING"],
    [
      "missing content",
      { choices: [{ message: {} }] },
      "PROVIDER_CONTENT_MISSING",
    ],
    ["empty content", envelope("  "), "PROVIDER_CONTENT_EMPTY"],
    [
      "structured content",
      envelope([{ text: "PRIVATE RESPONSE" }]),
      "PROVIDER_CONTENT_TYPE",
    ],
    [
      "length finish",
      envelope('{"truncated":', "length"),
      "PROVIDER_TRUNCATED",
    ],
    ["refusal", envelope(null, "stop", "PRIVATE REFUSAL"), "PROVIDER_REFUSAL"],
    [
      "strict whole fence",
      envelope('```json\n{"value":"PRIVATE"}\n```'),
      "PROVIDER_FENCED_CONTENT",
    ],
    [
      "prose around fence",
      envelope("Here is the result.\n```json\n{}\n```"),
      "PROVIDER_FENCED_CONTENT",
    ],
    ["invalid JSON", envelope('{"PRIVATE":'), "PROVIDER_INVALID_JSON"],
  ])(
    "distinguishes %s without accepting or echoing it",
    (_name, value, code) => {
      expect(() =>
        parseProviderResponse(value, "application/json", 1),
      ).toThrowError(expect.objectContaining({ code }));
      expect(
        JSON.stringify(inspectProviderResponse(value, "application/json", 1)),
      ).not.toContain("PRIVATE");
    },
  );

  it("parses only the original complete JSON and classifies unknown finish values without echoing them", () => {
    const value = envelope('{"example":"PRIVATE"}', "PRIVATE_UNKNOWN_FINISH");
    const parsed = parseProviderResponse(value, "application/json", 1);
    expect(parsed.output).toEqual({ example: "PRIVATE" });
    expect(parsed.metadata.finish_reason).toBe("other");
    expect(parsed.metadata.format).toBe("object_text");
    expect(JSON.stringify(parsed.metadata)).not.toContain("PRIVATE");
  });

  it("keeps optional invalid completion content only in the server callback and records safe API metadata", async () => {
    const capture = vi.fn(),
      p = fixture();
    const fetcher = vi
      .fn()
      .mockImplementation(
        async () =>
          new Response(
            JSON.stringify(envelope('{"PRIVATE_PROVIDER_FAILURE":')),
            { headers: { "content-type": "application/json" } },
          ),
      );
    const b = await createBriefService({
      apiKey: "PRIVATE_API_KEY",
      fetcher,
      onProviderFailure: capture,
    }).generate(p);
    expect(b.mode).toBe("template");
    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture.mock.calls[0][0].content).toBe(
      '{"PRIVATE_PROVIDER_FAILURE":',
    );
    expect(Object.keys(capture.mock.calls[0][0]).sort()).toEqual([
      "attempt",
      "code",
      "content",
      "metadata",
    ]);
    expect(b.validation_diagnostics?.map((d) => d.code)).toEqual([
      "PROVIDER_INVALID_JSON",
      "PROVIDER_INVALID_JSON",
    ]);
    expect(b.provider_responses?.[0]).toMatchObject({
      attempt: 1,
      finish_reason: "stop",
      content_type: "string",
      format: "object_text",
      http_content_type: "json",
    });
    expect(JSON.stringify(b)).not.toMatch(
      /PRIVATE_PROVIDER_FAILURE|PRIVATE_API_KEY/,
    );
    expect(JSON.stringify(capture.mock.calls)).not.toContain("PRIVATE_API_KEY");
  });

  it("does not invoke provider or failure capture for non-synthetic records", async () => {
    const p = fixture("support", (r) => {
      r.provenance.seats.kind = "observed";
    });
    const fetcher = vi.fn(),
      capture = vi.fn();
    const b = await createBriefService({
      apiKey: "test-only",
      fetcher,
      onProviderFailure: capture,
    }).generate(p);
    expect(b.mode).toBe("template");
    expect(fetcher).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it("classifies a non-JSON HTTP envelope without returning its text or trying to extract an object", async () => {
    const p = fixture(),
      capture = vi.fn();
    const fetcher = vi.fn().mockImplementation(
      async () =>
        new Response('PRIVATE TEXT {"irrelevant":true}', {
          headers: { "content-type": "text/plain" },
        }),
    );
    const b = await createBriefService({
      apiKey: "test-only",
      fetcher,
      onProviderFailure: capture,
    }).generate(p);
    expect(b.validation_diagnostics?.[0]).toMatchObject({
      code: "PROVIDER_ENVELOPE_JSON",
      provider_response: {
        envelope_type: "unavailable",
        http_content_type: "non_json",
      },
    });
    expect(capture).not.toHaveBeenCalled();
    expect(JSON.stringify(b)).not.toContain("PRIVATE TEXT");
  });
});
