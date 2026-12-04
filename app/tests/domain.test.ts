import { describe, expect, it } from "vitest";
import {
  aggregateEvaluations,
  calculateMetrics,
  createDemoBundle,
  deriveTimeInputs,
  evaluate,
  exportCSV,
  parseCSV,
  readCSV,
  validateBundle,
  validateRecord,
  confirmCSVRecords,
  resolveCSVField,
  validateThreshold,
  providedInputFields,
  missingInputSources,
  hasValidProvenance,
  validateClauseUnit,
  POLICY_ENGINE_VERSION,
  fingerprint,
} from "../shared/domain";
import type { MetricRecord } from "../shared/domain";

const demo = () => createDemoBundle();
const support = () => demo().metric_records[0];
const engineering = () => demo().metric_records[1];
const sales = () => demo().metric_records[2];
const assess = (record: MetricRecord) =>
  evaluate(record, demo().charter_clauses, {
    dataset_version: "northwind-demo-v2",
    created_at: "2026-12-03T00:00:00Z",
  });
const complete = (overrides: Partial<MetricRecord> = {}) => ({
  ...sales(),
  ...overrides,
});

describe("Product Spec v2 deterministic financial calculation", () => {
  it("reproduces all three Support scenarios while keeping raw W unknown", () => {
    const record = support();
    const raw = JSON.stringify(record);
    for (const [minutes, W, N] of [
      [20, 13 + 1 / 3, 950],
      [35, 38 + 1 / 3, 200],
      [50, 63 + 1 / 3, -550],
    ]) {
      const m = calculateMetrics(record, minutes);
      expect(m.rework_hours_change.value).toBeCloseTo(W, 10);
      expect(m.net_value.value).toBe(N);
      expect(m.net_value.status).toBe("scenario");
    }
    const base = calculateMetrics(record, 35);
    expect(base.time_benefit.value).toBe(3000);
    expect(base.total_cost.value).toBe(2800);
    expect(base.productivity_roi_pct.value).toBeCloseTo(7.142857142857, 9);
    expect(base.net_hours.value).toBeCloseTo(56 + 2 / 3, 10);
    expect(base.adoption_pct.value).toBe(80);
    expect(base.rework_break_even_hours.value).toBe(45);
    expect(base.total_rework_break_even_hours.value).toBe(65);
    expect(base.minutes_break_even.value).toBe(39);
    expect(calculateMetrics(record).net_value.value).toBeNull();
    expect(JSON.stringify(record)).toBe(raw);
  });
  it("reproduces Engineering, including negative hours and a valid bounded ROI", () => {
    const m = calculateMetrics(engineering());
    expect(m.time_benefit.value).toBe(4350);
    expect(m.labour_cost.value).toBe(6000);
    expect(m.total_cost.value).toBe(7000);
    expect(m.net_hours.value).toBe(-33);
    expect(m.net_value.value).toBe(-2650);
    expect(m.productivity_roi_pct.value).toBeCloseTo(-37.857142857);
    expect(m.cost_per_net_hour.value).toBeNull();
    expect(m.cost_per_net_hour.reason_code).toBe("no_positive_hours");
    expect(m.adoption_pct.value).toBe(90);
    expect(m.error_change_pp.value).toBe(18.5);
  });
  it("reproduces Sales and tool-seat underutilisation allocation", () => {
    const m = calculateMetrics(sales());
    expect(m.net_value.value).toBe(-1617);
    expect(m.productivity_roi_pct.value).toBeCloseTo(-84.35054773);
    expect(m.cost_per_net_hour.value).toBe(191.7);
    expect(m.adoption_pct.value).toBeCloseTo(6.6666666667);
    expect(m.idle_seats.value).toBe(28);
    expect(m.idle_subscription_cost.value).toBeCloseTo(1789.2);
  });
  it("allows signed improvements in review/rework without double counting", () => {
    const m = calculateMetrics(
      complete({
        execution_hours_saved: 20,
        review_hours_change: -5,
        rework_hours_change: -10,
        subscription_gbp: 300,
      }),
    );
    expect(m.net_hours.value).toBe(35);
    expect(m.time_benefit.value).toBe(1050);
    expect(m.labour_cost.value).toBe(0);
    expect(m.net_value.value).toBe(750);
    expect(m.productivity_roi_pct.value).toBe(250);
    const worsening = calculateMetrics(
      complete({
        execution_hours_saved: -10,
        review_hours_change: -5,
        rework_hours_change: 0,
        subscription_gbp: 300,
      }),
    );
    expect(worsening.time_benefit.value).toBe(150);
    expect(worsening.labour_cost.value).toBe(300);
    expect(worsening.net_value.value).toBe(-450);
  });
  it("treats missing cost/time separately from an explicit known zero", () => {
    const missingCost = calculateMetrics(complete({ api_gbp: null }));
    expect(missingCost.ai_cost.value).toBeNull();
    expect(missingCost.net_value.reason_code).toBe("missing_input");
    expect(missingCost.time_benefit.value).toBe(300);
    const missingW = calculateMetrics({
      ...support(),
      rework_minutes_scenarios: null,
    });
    expect(missingW.net_value.value).toBeNull();
    expect(missingW.adoption_pct.value).toBe(80);
    expect(missingW.ai_cost.value).toBe(1500);
    expect(missingW.minutes_break_even.value).toBe(39);
    expect(
      calculateMetrics(complete({ subscription_gbp: 0 })).ai_cost.value,
    ).toBe(0);
  });
  it("handles zero cost, zero seats, zero QA denominators and zero baseline error", () => {
    const m = calculateMetrics(
      complete({
        subscription_gbp: 0,
        execution_hours_saved: 0,
        seats: 0,
        active_users: 0,
        baseline_errors: 0,
        baseline_checked: 100,
        current_errors: 0,
        current_checked: 0,
      }),
    );
    expect(m.productivity_roi_pct.value).toBeNull();
    expect(m.productivity_roi_pct.reason_code).toBe("zero_cost");
    expect(m.adoption_pct.reason_code).toBe("no_seats");
    expect(m.current_error_rate_pct.reason_code).toBe("zero_denominator");
    expect(m.error_relative_change_pct.reason_code).toBe(
      "zero_baseline_error_rate",
    );
    expect(
      Object.values(m).every(
        (v) => v.value === null || Number.isFinite(v.value),
      ),
    ).toBe(true);
  });
  it("never displays a negative allowed correction-minute threshold", () => {
    const m = calculateMetrics({
      ...support(),
      execution_hours_saved: 1,
      subscription_gbp: 30000,
    });
    expect(m.rework_break_even_hours.value).toBeLessThan(0);
    expect(m.minutes_break_even.value).toBeNull();
    expect(m.minutes_break_even.reason_code).toBe("no_nonnegative_break_even");
    const noCorrections = calculateMetrics({
      ...support(),
      current_correction_count: 0,
    });
    expect(noCorrections.minutes_break_even.reason_code).toBe(
      "zero_correction_count",
    );
  });
  it("does not silently pick conflicting direct and estimated rework sources", () => {
    const conflict = { ...support(), rework_hours_change: 30 };
    expect(validateRecord(conflict).record).toBeUndefined();
    expect(deriveTimeInputs(conflict, 35).W).toBeNull();
  });
  it("gives every metric a formula, input trace and explicit unknown reason", () => {
    const metrics = calculateMetrics(support());
    for (const metric of Object.values(metrics)) {
      expect(metric.formula_id).toBeTruthy();
      expect(Array.isArray(metric.input_refs)).toBe(true);
      if (metric.value === null) expect(metric.reason_code).toBeTruthy();
    }
    expect(metrics.payback_months.reason_code).toBe("no_cashflow_basis");
  });
});

describe("independent policy dimensions and ordered recommendations", () => {
  it("does not let positive ROI override a quality warning", () => {
    const result = assess(support());
    expect(result.states.finance.status).toBe("positive");
    expect(result.states.quality.status).toBe("warning");
    expect(result.states.adoption.status).toBe("above_minimum");
    expect(result.scenario_sensitivity).toBe("Assumption-sensitive");
    expect(result.recommendation).toBe("Fix");
    expect(result.states.evidence.status).toBe("synthetic");
    expect(result.scenario_minutes).toBe(35);
    expect(result.states.quality.clause_ids.length).toBeGreaterThan(0);
  });
  it("shows Unknown quality and Investigate when QA evidence is removed", () => {
    const result = assess({
      ...support(),
      baseline_errors: null,
      current_errors: null,
    });
    expect(result.states.quality.status).toBe("unknown");
    expect(result.recommendation).toBe("Investigate");
  });
  it("does not equate high adoption with high value or cancel underused tools", () => {
    expect(assess(engineering()).recommendation).toBe("Fix");
    const low = assess(sales());
    expect(low.states.adoption.status).toBe("low");
    expect(low.states.quality.status).toBe("within_limits");
    expect(low.recommendation_reason).toContain(
      "no subscription is automatically cancelled",
    );
  });
  it("prioritises confirmed critical error even if other quality evidence is missing", () => {
    const result = assess({
      ...support(),
      current_errors: null,
      quality_comparable: null,
      critical_errors: 1,
    });
    expect(result.states.quality.status).toBe("warning");
    expect(result.recommendation).toBe("Fix");
    expect(result.states.quality.reason).toContain("critical");
  });
  it("requires adequate comparable samples and configured thresholds", () => {
    const insufficient = assess(
      complete({ current_checked: 50, current_errors: 1 }),
    );
    expect(insufficient.states.quality.status).toBe("unknown");
    expect(insufficient.states.quality.reason).toContain("Insufficient");
    expect(
      assess(complete({ quality_comparable: false })).states.quality.status,
    ).toBe("unknown");
    expect(evaluate(sales(), []).states.adoption.status).toBe("unknown");
    expect(evaluate(sales(), []).states.quality.status).toBe("unknown");
  });
  it("passes threshold equality without using rounded display values", () => {
    const record = complete({
      seats: 10,
      active_users: 1,
      baseline_errors: 3,
      current_errors: 8,
      baseline_checked: 100,
      current_checked: 100,
    });
    const result = assess(record);
    expect(result.states.adoption.status).toBe("above_minimum");
    expect(result.states.quality.status).toBe("within_limits");
    const above = assess({
      ...record,
      current_errors: 800001,
      current_checked: 10000000,
    });
    expect(above.states.quality.status).toBe("warning");
  });
  it("requires review before recommending scale and labels untested sensitivity provisional", () => {
    const profitable = complete({
      subscription_gbp: 30,
      seats: 10,
      active_users: 8,
    });
    expect(
      assess({ ...profitable, review_status: "disputed" }).recommendation,
    ).toBe("Investigate");
    const result = assess(profitable);
    expect(result.recommendation).toBe("Scale candidate");
    expect(result.recommendation_reason).toContain("provisional");
    expect(result.scenario_sensitivity).toBe("Not assessed");
  });
  it("detects sign-sensitive scenarios independently from quality", () => {
    const result = assess({ ...support(), current_errors: 8 });
    expect(result.states.quality.status).toBe("within_limits");
    expect(result.recommendation).toBe("Investigate");
    const breakEven = evaluate(
      { ...support(), current_errors: 8 },
      demo().charter_clauses,
      { scenarioMinutes: 39 },
    );
    expect(breakEven.metrics.net_value.value).toBe(0);
    expect(breakEven.states.finance.status).toBe("break_even");
  });
  it("creates stable input fingerprints and detached snapshots; rule changes invalidate them", () => {
    const record = sales(),
      clauses = demo().charter_clauses;
    const a = evaluate(record, clauses, { created_at: "2026-12-01T00:00:00Z" });
    expect(
      evaluate(record, clauses, { created_at: "2026-12-02T00:00:00Z" })
        .fingerprint,
    ).toBe(a.fingerprint);
    record.subscription_gbp = 1;
    expect(a.record.subscription_gbp).toBe(1917);
    expect(evaluate(record, clauses).fingerprint).not.toBe(a.fingerprint);
    const updated = clauses.map((c) => ({
      ...c,
      version: "policy-v2",
      threshold: c.rule_key === "adoption_min_pct" ? 7 : c.threshold,
    }));
    expect(evaluate(sales(), updated).fingerprint).not.toBe(a.fingerprint);
    expect(a.rules_version).toBe("demo-policy-v1");
  });
});

describe("complete evidence provenance and structured policy units", () => {
  it("reproduces Reviewer B's missing nonnumeric-source case without recommending Scale", () => {
    const bundle = demo();
    const record = bundle.metric_records[0];
    record.current_errors = 8;
    record.rework_minutes_scenarios = { low: 20, base: 20, high: 20 };
    for (const key of [
      "rework_minutes_scenarios",
      "quality_comparable",
      "quality_definition_id",
    ])
      delete record.provenance[key];
    const result = validateBundle(bundle);
    expect(result.validRows).toHaveLength(3);
    const warning = result.issues.find(
      (i) => i.code === "source_confirmation_required",
    );
    expect(warning?.severity).toBe("warning");
    for (const key of [
      "rework_minutes_scenarios",
      "quality_comparable",
      "quality_definition_id",
    ])
      expect(warning?.message).toContain(key);
    const evaluation = assess(record);
    expect(evaluation.metrics.net_value.value).toBe(950);
    expect(evaluation.states.quality.status).toBe("within_limits");
    expect(evaluation.recommendation).toBe("Investigate");
    expect(evaluation.states.evidence.status).toBe("mixed");
    expect(evaluation.states.evidence.reason).toContain(
      "Source coverage incomplete",
    );
    expect(evaluation.limitations.join(" ")).toContain("Missing provenance");
    expect(
      result.validRows[0].provenance.rework_minutes_scenarios,
    ).toBeUndefined();
  });
  it.each([
    "quality_definition_id",
    "quality_comparable",
    "rework_minutes_scenarios",
    "time_sample_sizes",
    "time_comparability_note",
  ] as const)("requires provenance for supplied %s", (field) => {
    const record = {
      ...support(),
      current_errors: 8,
      rework_minutes_scenarios: { low: 20, base: 20, high: 20 },
    };
    delete record.provenance[field];
    expect(missingInputSources(record)).toContain(field);
    expect(
      validateRecord(record).issues.some(
        (i) =>
          i.code === "source_confirmation_required" &&
          i.message.includes(field),
      ),
    ).toBe(true);
    expect(assess(record).recommendation).toBe("Investigate");
  });
  it("keeps a known quality breach as Fix even when nonnumeric sources are missing", () => {
    const record = support();
    delete record.provenance.rework_minutes_scenarios;
    const result = assess(record);
    expect(result.states.quality.status).toBe("warning");
    expect(result.states.evidence.status).toBe("mixed");
    expect(result.recommendation).toBe("Fix");
  });
  it("includes false, zero, text and objects but excludes metadata and CSV transport shadows", () => {
    const record = {
      ...support(),
      sessions: 0,
      quality_comparable: false,
      time_comparability_note: "  ",
      rework_minutes_low: 20,
      source_ref: "transport",
      source_kind: "observed",
    };
    const provided = providedInputFields(record);
    for (const field of [
      "sessions",
      "quality_comparable",
      "quality_definition_id",
      "rework_minutes_scenarios",
      "time_sample_sizes",
    ])
      expect(provided).toContain(field);
    for (const field of [
      "record_id",
      "pilot_id",
      "month",
      "review_status",
      "provenance",
      "rework_minutes_low",
      "source_ref",
      "source_kind",
      "time_comparability_note",
    ])
      expect(provided).not.toContain(field);
    expect(
      hasValidProvenance({ kind: "observed", source_ref: "   ", note: "" }),
    ).toBe(false);
    expect(
      hasValidProvenance({ kind: "invented", source_ref: "test", note: "" }),
    ).toBe(false);
  });
  it("classifies evidence from every actually provided field, ignoring orphan provenance", () => {
    const record = support();
    for (const field of providedInputFields(record))
      record.provenance[field] = {
        kind: "observed",
        source_ref: "confirmed-source",
        note: "comparison limitations retained",
      };
    expect(assess(record).states.evidence.status).toBe("observed");
    record.provenance.quality_comparable.kind = "estimated";
    expect(assess(record).states.evidence.status).toBe("mixed");
    for (const field of providedInputFields(record))
      record.provenance[field].kind = "estimated";
    expect(assess(record).states.evidence.status).toBe("estimated");
    const synthetic = support();
    synthetic.provenance.sessions = {
      kind: "observed",
      source_ref: "orphan-unused-source",
      note: "sessions is null",
    };
    expect(assess(synthetic).states.evidence.status).toBe("synthetic");
  });
  it("does not invent JSON or CSV sources during validation", () => {
    const csv = parseCSV(
      "record_id,pilot_id,month,quality_definition_id,quality_comparable\na,sales,2026-11,q1,false",
      {},
      demo(),
    );
    const result = validateRecord(csv.metric_records[0]);
    expect(result.record?.quality_comparable).toBe(false);
    expect(result.record?.provenance.quality_comparable).toBeUndefined();
    expect(
      result.issues.some((i) => i.code === "source_confirmation_required"),
    ).toBe(true);
    const unconfirmed = confirmCSVRecords(csv, {
      source_ref: "",
      source_kind: "",
      note: "",
      confirm_review: false,
    });
    expect(missingInputSources(unconfirmed.metric_records[0])).toContain(
      "quality_comparable",
    );
  });
  it("normalizes whitespace quality definitions to Unknown and defensively refuses quality pass", () => {
    const record = complete({ quality_definition_id: "   " });
    expect(validateRecord(record).record?.quality_definition_id).toBeNull();
    expect(assess(record).states.quality.status).toBe("unknown");
    expect(assess(record).recommendation).toBe("Investigate");
  });
  it.each([
    ["adoption_min_pct", "fraction"],
    ["max_error_rate_pct", "fraction"],
    ["max_error_increase_pp", "%"],
    ["min_checked_per_group", "fraction"],
    ["max_critical_errors", "%"],
  ] as const)(
    "rejects unsupported %s units %s without conversion",
    (key, unit) => {
      const bundle = demo();
      const clause = bundle.charter_clauses.find(
        (c) => c.pilot_id === "sales" && c.rule_key === key,
      )!;
      clause.unit = unit;
      if (key === "max_error_rate_pct") clause.threshold = 0.08;
      expect(validateClauseUnit(key, unit)).toContain(
        "not automatically converted",
      );
      const result = validateBundle(bundle);
      expect(result.bundle).toBeUndefined();
      expect(result.issues.some((i) => i.code === "invalid_rule_unit")).toBe(
        true,
      );
      const evaluation = evaluate(
        bundle.metric_records[2],
        bundle.charter_clauses,
      );
      expect(
        evaluation.states[key === "adoption_min_pct" ? "adoption" : "quality"]
          .status,
      ).toBe("unknown");
      expect(
        evaluation.states[key === "adoption_min_pct" ? "adoption" : "quality"]
          .clause_ids,
      ).toContain(clause.clause_id);
      expect(evaluation.recommendation).toBe("Investigate");
      expect(evaluation.limitations.join(" ")).toContain(
        "Unsupported charter units",
      );
    },
  );
  it("accepts explicit compatible task-count aliases and the canonical percent/pp units", () => {
    const bundle = demo();
    bundle.charter_clauses = bundle.charter_clauses.map((c) =>
      ["min_checked_per_group", "max_critical_errors"].includes(c.rule_key)
        ? { ...c, unit: "tasks" }
        : c,
    );
    expect(validateBundle(bundle).issues).toEqual([]);
    expect(
      evaluate(bundle.metric_records[2], bundle.charter_clauses).states.quality
        .status,
    ).toBe("within_limits");
    expect(validateClauseUnit("adoption_min_pct", "%")).toBeNull();
    expect(validateClauseUnit("max_error_increase_pp", "pp")).toBeNull();
    expect(validateClauseUnit("constructor", "%")).toContain("supported");
  });
  it("versions policy semantics in evaluation fingerprints without changing the mathematical formula version", () => {
    const record = sales(),
      clauses = demo().charter_clauses.filter(
        (c) => c.pilot_id === record.pilot_id,
      );
    const evaluation = evaluate(record, clauses, {
      dataset_version: "same-input",
    });
    const legacyFingerprint = fingerprint({
      record,
      clauses,
      input_version: "same-input",
      formula_version: evaluation.formula_version,
      rules_version: evaluation.rules_version,
      scenario_minutes: null,
    });
    expect(evaluation.formula_version).toBe("productivity-v2.2");
    expect(evaluation.policy_version).toBe(POLICY_ENGINE_VERSION);
    expect(evaluation.fingerprint).not.toBe(legacyFingerprint);
    expect(evaluation.evaluation_id).toContain(evaluation.fingerprint);
  });
});

describe("portfolio aggregation", () => {
  it("reports one present row against three registered pilots as Partial 1/3", () => {
    const result = aggregateEvaluations([assess(sales())], {
      expected_pilot_ids: ["support", "engineering", "sales"],
      month: "2026-11",
    });
    expect(result.total_records).toBe(1);
    expect(result.expected_records).toBe(3);
    expect(result.complete_records).toBe(1);
    expect(result.missing_pilot_ids).toEqual(["support", "engineering"]);
    expect(result.present_pilot_ids).toEqual(["sales"]);
    expect(result.partial).toBe(true);
    expect(result.label).toContain("Partial");
    expect(result.metrics.net_value.value).toBe(-1617);
    expect(result.limitations.join(" ")).toContain("not treated as zero");
    expect(result.limitations.join(" ")).toContain("1 of 3 expected");
  });
  it("keeps a complete single-department scope at 1/1 and deduplicates expected IDs", () => {
    const result = aggregateEvaluations([assess(sales())], {
      expected_pilot_ids: ["sales", "sales"],
      month: "2026-11",
    });
    expect(result.expected_records).toBe(1);
    expect(result.complete_records).toBe(1);
    expect(result.missing_pilot_ids).toEqual([]);
    expect(result.partial).toBe(false);
    expect(result.metrics.net_value.value).toBe(-1617);
  });
  it("does not expect absent future pilots but retains explicit pre-start cost records", () => {
    const bundle = demo();
    const all = bundle.metric_records.map((r) =>
      evaluate(r, bundle.charter_clauses),
    );
    const future = assess({
      ...sales(),
      pilot_id: "future",
      record_id: "future-2026-11",
    });
    const absentFuture = aggregateEvaluations(all, {
      expected_pilot_ids: ["support", "engineering", "sales"],
      month: "2026-11",
    });
    expect(absentFuture.expected_records).toBe(3);
    expect(absentFuture.missing_pilot_ids).toEqual([]);
    expect(absentFuture.partial).toBe(false);
    const result = aggregateEvaluations([...all, future], {
      expected_pilot_ids: ["support", "engineering", "sales"],
      month: "2026-11",
    });
    expect(result.total_records).toBe(4);
    expect(result.expected_records).toBe(4);
    expect(result.complete_records).toBe(4);
    expect(result.missing_pilot_ids).toEqual([]);
    expect(result.partial).toBe(false);
    expect(result.metrics.net_value.value).toBe(-5684);
    expect(result.additional_pilot_ids).toEqual(["future"]);
    expect(result.limitations.join(" ")).toContain(
      "outside the expected coverage list are retained",
    );
  });
  it("treats expected IDs as coverage rather than silently discarding observed departments", () => {
    const result = aggregateEvaluations([assess(engineering())], {
      expected_pilot_ids: ["sales"],
      month: "2026-11",
    });
    expect(result.total_records).toBe(1);
    expect(result.expected_records).toBe(2);
    expect(result.complete_records).toBe(1);
    expect(result.metrics.net_value.value).toBe(-2650);
    expect(result.missing_pilot_ids).toEqual(["sales"]);
    expect(result.additional_pilot_ids).toEqual(["engineering"]);
    expect(result.partial).toBe(true);
  });
  it("shows Unknown and Partial 0/x when every expected monthly row is absent", () => {
    const result = aggregateEvaluations([], {
      expected_pilot_ids: ["support", "engineering", "sales"],
      month: "2026-11",
    });
    expect(result.month).toBe("2026-11");
    expect(result.expected_records).toBe(3);
    expect(result.total_records).toBe(0);
    expect(result.complete_records).toBe(0);
    expect(result.partial).toBe(true);
    expect(result.missing_pilot_ids).toEqual([
      "support",
      "engineering",
      "sales",
    ]);
    for (const metric of Object.values(result.metrics)) {
      expect(metric.value).toBeNull();
      expect(metric.status).toBe("unknown");
      expect(metric.reason_code).toBe("no_complete_compatible_records");
    }
  });
  it("never uses a different month's record to fill a coverage gap", () => {
    const result = aggregateEvaluations(
      [assess({ ...support(), month: "2026-10" }), assess(sales())],
      {
        expected_pilot_ids: ["support", "engineering", "sales"],
        month: "2026-11",
      },
    );
    expect(result.total_records).toBe(1);
    expect(result.complete_records).toBe(1);
    expect(result.expected_records).toBe(3);
    expect(result.missing_pilot_ids).toEqual(["support", "engineering"]);
    expect(result.metrics.net_value.value).toBe(-1617);
    const absent = aggregateEvaluations(
      [assess({ ...sales(), month: "2026-10" })],
      {
        expected_pilot_ids: ["sales"],
        month: "2026-11",
      },
    );
    expect(absent.missing_pilot_ids).toEqual(["sales"]);
    expect(absent.metrics.net_value.value).toBeNull();
    expect(absent.partial).toBe(true);
  });
  it("does not count duplicated pilot/month snapshots as two expected or complete pilots", () => {
    const evaluation = assess(sales());
    const result = aggregateEvaluations([evaluation, evaluation], {
      expected_pilot_ids: ["sales"],
      month: "2026-11",
    });
    expect(result.expected_records).toBe(1);
    expect(result.total_records).toBe(2);
    expect(result.complete_records).toBe(0);
    expect(result.excluded_records).toBe(2);
    expect(result.partial).toBe(true);
    expect(result.missing_pilot_ids).toEqual([]);
    expect(result.metrics.net_value.value).toBeNull();
    expect(result.limitations.join(" ")).toContain("Duplicate");
  });
  it("keeps three valid 1e308 records but marks unrepresentable sums Unknown and Partial", () => {
    const bundle = demo();
    bundle.metric_records = bundle.metric_records.map((record) => ({
      ...record,
      subscription_gbp: 1e308,
      labour_rate_gbp: 1,
      execution_hours_saved: 0,
      review_hours_change: 0,
      rework_hours_change: 0,
      baseline_rework_hours: null,
      current_correction_count: null,
      rework_minutes_scenarios: null,
    }));
    const validated = validateBundle(bundle);
    expect(validated.validRows).toHaveLength(3);
    expect(validated.issues.filter((i) => i.severity === "error")).toEqual([]);
    const evaluations = validated.validRows.map((r) =>
      evaluate(r, bundle.charter_clauses),
    );
    for (const evaluation of evaluations) {
      expect(evaluation.metrics.total_cost.value).toBe(1e308);
      expect(evaluation.metrics.net_value.value).toBe(-1e308);
    }
    const summary = aggregateEvaluations(evaluations);
    for (const id of ["total_cost", "net_value", "ai_cost"] as const) {
      expect(summary.metrics[id].value).toBeNull();
      expect(summary.metrics[id].status).toBe("unknown");
      expect(summary.metrics[id].reason_code).toBe("numeric_overflow");
    }
    expect(summary.partial).toBe(true);
    expect(summary.complete_records).toBe(3);
    expect(summary.label).toContain("Partial");
    expect(summary.limitations.join(" ")).toContain("numeric_overflow");
    expect(summary.metrics.productivity_roi_pct.value).toBe(-100);
    const assertFiniteNumbers = (value: unknown): void => {
      if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
      else if (Array.isArray(value)) value.forEach(assertFiniteNumbers);
      else if (value && typeof value === "object")
        Object.values(value).forEach(assertFiniteNumbers);
    };
    assertFiniteNumbers({ evaluations, summary });
    expect(
      JSON.parse(JSON.stringify(summary)).metrics.total_cost.reason_code,
    ).toBe("numeric_overflow");
    expect(JSON.stringify({ evaluations, summary })).not.toMatch(
      /NaN|Infinity/,
    );
  });
  it("identifies per-record arithmetic overflow instead of claiming inputs are missing", () => {
    const record = complete({
      subscription_gbp: 1e308,
      api_gbp: 1e308,
      execution_hours_saved: 0,
    });
    const result = assess(record);
    for (const id of ["ai_cost", "total_cost", "net_value"] as const) {
      expect(result.metrics[id].value).toBeNull();
      expect(result.metrics[id].reason_code).toBe("numeric_overflow");
    }
    expect(result.states.finance.status).toBe("unknown");
    expect(result.states.finance.reason).toContain("Numeric overflow");
    expect(result.limitations.join(" ")).toContain("numeric_overflow");
    const summary = aggregateEvaluations([result]);
    expect(summary.partial).toBe(true);
    expect(summary.metrics.total_cost.reason_code).toBe("numeric_overflow");
    expect(summary.metrics.ai_cost.reason_code).toBe("numeric_overflow");
    expect(summary.limitations.join(" ")).toContain("numeric_overflow");
    const product = calculateMetrics(
      complete({ labour_rate_gbp: 1e308, execution_hours_saved: 1e308 }),
    );
    expect(product.time_benefit.reason_code).toBe("numeric_overflow");
    expect(product.productivity_roi_pct.reason_code).toBe("numeric_overflow");
    expect(
      Object.values(product).every(
        (m) => m.value === null || Number.isFinite(m.value),
      ),
    ).toBe(true);
  });
  it("does not leak Infinity from derived scenario hours and retains independently computable amounts", () => {
    const record = {
      ...support(),
      current_correction_count: Number.MAX_SAFE_INTEGER,
      labour_rate_gbp: 1e-308,
    };
    const derived = deriveTimeInputs(record, 1e308);
    expect(derived.W).toBeNull();
    expect(derived.limitations.join(" ")).toContain("numeric_overflow");
    const metrics = calculateMetrics(record, 1e308);
    expect(metrics.rework_hours_change.reason_code).toBe("numeric_overflow");
    expect(metrics.net_hours.reason_code).toBe("numeric_overflow");
    expect(metrics.labour_cost.value).not.toBeNull();
    expect(Number.isFinite(metrics.labour_cost.value)).toBe(true);
    expect(
      Object.values(metrics).every(
        (m) => m.value === null || Number.isFinite(m.value),
      ),
    ).toBe(true);
    expect(JSON.stringify({ derived, metrics })).not.toMatch(/NaN|Infinity/);
  });
  it("aggregates adoption with exact Decimal count sums beyond one safe-integer total", () => {
    const bundle = demo();
    bundle.metric_records = bundle.metric_records.map((r, i) => ({
      ...r,
      seats: Number.MAX_SAFE_INTEGER,
      active_users: i === 0 ? Number.MAX_SAFE_INTEGER : 0,
    }));
    expect(validateBundle(bundle).validRows).toHaveLength(3);
    const result = aggregateEvaluations(
      bundle.metric_records.map((r) => evaluate(r, bundle.charter_clauses)),
    );
    expect(result.metrics.adoption_pct.value).toBe(100 / 3);
    expect(result.metrics.adoption_pct.status).not.toBe("unknown");
    expect(Number.isFinite(result.metrics.adoption_pct.value)).toBe(true);
  });
  it("rejects unsafe input counts and count thresholds without limiting legitimate finite money", () => {
    expect(
      validateRecord(complete({ seats: Number.MAX_SAFE_INTEGER })).record,
    ).toBeDefined();
    for (const field of [
      "seats",
      "active_users",
      "sessions",
      "current_correction_count",
    ]) {
      const result = validateRecord({
        ...sales(),
        [field]: Number.MAX_SAFE_INTEGER + 1,
      });
      expect(result.record).toBeUndefined();
      expect(
        result.issues.some(
          (i) => i.field === field && i.code === "invalid_count",
        ),
      ).toBe(true);
    }
    expect(
      validateThreshold("min_checked_per_group", Number.MAX_SAFE_INTEGER + 1),
    ).toContain("safe integers");
    const bundle = demo();
    bundle.teams[0].headcount = Number.MAX_SAFE_INTEGER + 1;
    expect(validateBundle(bundle).bundle).toBeUndefined();
    expect(
      validateRecord(complete({ subscription_gbp: 1e308 })).record
        ?.subscription_gbp,
    ).toBe(1e308);
  });
  it("sums disjoint costs and values and calculates a weighted company ROI", () => {
    const bundle = demo(),
      evals = bundle.metric_records.map((r) =>
        evaluate(r, bundle.charter_clauses),
      );
    const p = aggregateEvaluations(evals);
    expect(p.metrics.time_benefit.value).toBe(7650);
    expect(p.metrics.total_cost.value).toBe(11717);
    expect(p.metrics.net_value.value).toBe(-4067);
    expect(p.metrics.productivity_roi_pct.value).toBeCloseTo(
      (-4067 / 11717) * 100,
      9,
    );
    expect(p.metrics.adoption_pct.value).toBeCloseTo((28 / 60) * 100);
    expect(p.scenario_based).toBe(true);
    expect(p.partial).toBe(false);
    expect(p.quality_warning_count).toBe(2);
  });
  it("marks incomplete, duplicated and mixed-period records Partial", () => {
    const a = assess({ ...support(), api_gbp: null }),
      b = assess(engineering()),
      c = assess(sales());
    const partial = aggregateEvaluations([a, b, c]);
    expect(partial.partial).toBe(true);
    expect(partial.complete_records).toBe(2);
    expect(partial.metrics.net_value.value).toBe(-4267);
    const duplicate = aggregateEvaluations([b, b, c]);
    expect(duplicate.complete_records).toBe(1);
    expect(duplicate.metrics.net_value.value).toBe(-1617);
    const mixed = aggregateEvaluations([
      b,
      assess({ ...sales(), month: "2026-10" }),
    ]);
    expect(mixed.partial).toBe(true);
    expect(mixed.metrics.net_value.value).toBeNull();
    expect(mixed.metrics.ai_cost.value).toBeNull();
    expect(
      aggregateEvaluations([]).metrics.productivity_roi_pct.value,
    ).toBeNull();
  });
});

describe("canonical import quarantine and CSV mapping", () => {
  it("uses the same resolved alias in mapping and import, and explicit Ignore has no hidden effect", () => {
    expect(resolveCSVField("s")).toBe("execution_hours_saved");
    expect(resolveCSVField("s", { s: "" })).toBe("");
    expect(resolveCSVField("unrecognised_units")).toBe("");
    const parsed = parseCSV(
      "record_id,pilot_id,month,s,r,w\na,sales,2026-11,20,-5,-10",
      { s: "" },
      demo(),
    );
    expect(parsed.metric_records[0].execution_hours_saved).toBeNull();
    expect(parsed.metric_records[0].review_hours_change).toBe(-5);
    expect(parsed.metric_records[0].rework_hours_change).toBe(-10);
  });
  it("requires explicit CSV review and fills only missing sources without relabelling evidence", () => {
    const bundle = demo();
    const original = structuredClone(bundle);
    bundle.metric_records[0].provenance.execution_hours_saved.kind =
      "estimated";
    delete bundle.metric_records[0].provenance.api_gbp;
    const pending = confirmCSVRecords(bundle, {
      source_ref: "",
      source_kind: "",
      note: "",
      confirm_review: false,
    });
    expect(pending.metric_records[0].review_status).toBe("unreviewed");
    expect(pending.metric_records[0].provenance.api_gbp).toBeUndefined();
    const confirmed = confirmCSVRecords(bundle, {
      source_ref: "Explicit user source",
      source_kind: "assumed",
      note: "User-approved range",
      confirm_review: true,
    });
    expect(confirmed.metric_records[0].review_status).toBe("confirmed");
    expect(
      confirmed.metric_records[0].provenance.execution_hours_saved.kind,
    ).toBe("estimated");
    expect(confirmed.metric_records[0].provenance.subscription_gbp.kind).toBe(
      "synthetic",
    );
    expect(confirmed.metric_records[0].provenance.api_gbp).toEqual({
      kind: "assumed",
      source_ref: "Explicit user source",
      note: "User-approved range",
    });
    expect(original.metric_records[0].provenance.api_gbp.kind).toBe(
      "synthetic",
    );
    expect(bundle.metric_records[0].provenance.api_gbp).toBeUndefined();
  });
  it("validates integer policy counts and bounded percentages consistently", () => {
    expect(validateThreshold("min_checked_per_group", 100.5)).toContain(
      "integers",
    );
    expect(validateThreshold("max_critical_errors", 0.5)).toContain("integers");
    expect(validateThreshold("max_error_rate_pct", 101)).toContain("100");
    expect(validateThreshold("adoption_min_pct", 100)).toBeNull();
    expect(validateThreshold("min_checked_per_group", null)).toBeNull();
    const bundle = demo();
    bundle.charter_clauses[0].threshold = 101;
    expect(validateBundle(bundle).bundle).toBeUndefined();
  });
  it("supports choosing a single direct or scenario rework source and normalizes missing input", () => {
    const direct = {
      ...support(),
      rework_hours_change: 10,
      rework_minutes_scenarios: null,
      baseline_rework_hours: null,
      current_correction_count: null,
    };
    expect(validateRecord(direct).record?.rework_hours_change).toBe(10);
    const scenarios = {
      ...direct,
      rework_hours_change: null,
      baseline_rework_hours: 20,
      current_correction_count: 100,
      rework_minutes_scenarios: { low: 20, base: 35, high: 50 },
    };
    expect(validateRecord(scenarios).record?.rework_hours_change).toBeNull();
    expect(calculateMetrics(scenarios, 35).net_value.value).toBe(200);
    const normalized = validateRecord({
      ...sales(),
      sessions: "",
      quality_definition_id: "",
    }).record;
    expect(normalized?.sessions).toBeNull();
    expect(normalized?.quality_definition_id).toBeNull();
  });
  it("accepts a complete synthetic canonical bundle", () => {
    const result = validateBundle(demo());
    expect(result.issues).toEqual([]);
    expect(result.validRows).toHaveLength(3);
    expect(result.coverage.partial).toBe(false);
  });
  it.each([
    ["active_users", 31],
    ["current_errors", 1001],
    ["seats", 2.5],
    ["subscription_gbp", -1],
    ["api_gbp", Infinity],
    ["labour_rate_gbp", 0],
    ["month", "2026-13"],
    ["quality_comparable", "false"],
  ])("quarantines invalid %s=%s without losing valid rows", (field, value) => {
    const bundle = demo();
    (bundle.metric_records[2] as unknown as Record<string, unknown>)[field] =
      value;
    const result = validateBundle(bundle);
    expect(result.validRows).toHaveLength(2);
    expect(result.coverage.partial).toBe(true);
    expect(
      result.issues.some((i) => i.field === field && i.severity === "error"),
    ).toBe(true);
  });
  it("quarantines both duplicate pilot/month rows instead of selecting arbitrarily", () => {
    const bundle = demo();
    bundle.metric_records.push({
      ...bundle.metric_records[0],
      record_id: "duplicate",
    });
    const result = validateBundle(bundle);
    expect(result.validRows).toHaveLength(2);
    expect(
      result.issues.filter((i) => i.code === "duplicate_record"),
    ).toHaveLength(2);
  });
  it("rejects missing keys, invalid entity dates and inconsistent scenario groups", () => {
    const bad = demo();
    bad.pilots[0].start_date = "2026-02-31";
    expect(validateBundle(bad).bundle).toBeUndefined();
    expect(validateRecord({ ...sales(), pilot_id: "" }).record).toBeUndefined();
    expect(
      validateRecord({
        ...support(),
        rework_minutes_scenarios: { low: 40, base: 35, high: 50 },
      }).record,
    ).toBeUndefined();
    expect(
      validateRecord({ ...sales(), net_hours_saved: 10 }).issues.some(
        (i) => i.code === "net_hours_not_stage_input",
      ),
    ).toBe(true);
  });
  it("round-trips the demo CSV with explicit context, preserving missing W and known zero", () => {
    const context = demo(),
      text = exportCSV(context);
    const parsed = parseCSV(text, {}, context),
      result = validateBundle(parsed);
    expect(result.validRows).toHaveLength(3);
    expect(result.validRows[0].rework_hours_change).toBeNull();
    expect(result.validRows[0].api_gbp).toBe(0);
    expect(result.validRows[0].rework_minutes_scenarios).toEqual({
      low: 20,
      base: 35,
      high: 50,
    });
    expect(result.validRows[0].quality_comparable).toBe(true);
    expect(result.validRows[0].provenance.rework_minutes_scenarios.kind).toBe(
      "synthetic",
    );
    expect("rework_minutes_low" in result.validRows[0]).toBe(false);
    const evaluation = evaluate(result.validRows[0], context.charter_clauses);
    expect(evaluation.states.evidence.reason).not.toContain("Missing sources");
  });
  it("strictly parses false and never treats arbitrary text as true", () => {
    const context = demo();
    const head =
      "record_id,pilot_id,month,quality_comparable,seats,active_users";
    const parsed = parseCSV(`${head}\na,sales,2026-11,false,0,0`, {}, context);
    expect(parsed.metric_records[0].quality_comparable).toBe(false);
    expect(parsed.metric_records[0].seats).toBe(0);
    expect(validateBundle(parsed).validRows).toHaveLength(1);
    const wrong = parseCSV(`${head}\na,sales,2026-11,FALSE,0,0`, {}, context);
    expect(validateBundle(wrong).validRows).toHaveLength(0);
  });
  it("supports visible manual mapping and refuses collisions or malformed CSV", () => {
    const parsed = parseCSV(
      "ID,Project,Period,Saved\na,sales,2026-11,12",
      {
        ID: "record_id",
        Project: "pilot_id",
        Period: "month",
        Saved: "execution_hours_saved",
      },
      demo(),
    );
    expect(parsed.metric_records[0].execution_hours_saved).toBe(12);
    expect(() =>
      parseCSV("a,b\n1,2", { a: "seats", b: "seats" }, demo()),
    ).toThrow(/same target/);
    expect(readCSV('a,b\n"line, one","a ""quote"""').rows).toEqual([
      ["line, one", 'a "quote"'],
    ]);
    expect(() => readCSV('a,b\n"unclosed,2')).toThrow(/Unclosed/);
    expect(() => readCSV("a,b\n1")).toThrow(/same number/);
  });
});
