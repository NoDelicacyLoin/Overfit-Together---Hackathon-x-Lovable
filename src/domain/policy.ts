import Decimal from "decimal.js";
import {
  calculateMetrics,
  FORMULA_VERSION,
  fingerprint,
  metricResult,
} from "./metrics";
import type {
  CharterClause,
  Evaluation,
  EvaluationContext,
  Metric,
  MetricId,
  MetricRecord,
  PortfolioCoverageContext,
  PortfolioSummary,
  RuleKey,
  ScenarioResult,
  State,
} from "./types";
import {
  providedInputFields,
  missingInputSources,
  hasValidProvenance,
  validateClauseUnit,
  validateThreshold,
} from "./validation";

/** Policy semantics are independently versioned so old decisions and briefs become stale. */
export const POLICY_ENGINE_VERSION = "policy-v2.4-independent-adoption";

const state = (
  status: string,
  label: string,
  reason: string,
  metric_ids: MetricId[],
  clause_ids: string[] = [],
  extra: Partial<State> = {},
): State => ({ status, label, reason, metric_ids, clause_ids, ...extra });
const clone = <T>(input: T): T => JSON.parse(JSON.stringify(input)) as T;

export function evaluate(
  record: MetricRecord,
  clauses: CharterClause[],
  context: EvaluationContext = {},
): Evaluation {
  const relevant = clauses.filter((c) => c.pilot_id === record.pilot_id);
  const versions = [...new Set(relevant.map((c) => c.version))].sort();
  const rules_version =
    context.rules_version ??
    (versions.length === 1
      ? versions[0]
      : versions.join("+") || "unconfigured");
  // A supplied rule version selects an immutable configuration snapshot.
  const selected = context.rules_version
    ? relevant.filter((c) => c.version === context.rules_version)
    : relevant;
  const rule = (key: RuleKey) => {
    const matches = selected.filter((c) => c.rule_key === key);
    return matches.length === 1 &&
      typeof matches[0].threshold === "number" &&
      Number.isFinite(matches[0].threshold) &&
      validateThreshold(key, matches[0].threshold) === null &&
      validateClauseUnit(key, matches[0].unit) === null
      ? matches[0]
      : undefined;
  };
  const range =
    record.rework_hours_change === null
      ? record.rework_minutes_scenarios
      : null;
  const scenario_minutes = context.scenarioMinutes ?? range?.base ?? null;
  const metrics = calculateMetrics(record, scenario_minutes ?? undefined);
  const scenarios = range
    ? (Object.fromEntries(
        (["low", "base", "high"] as const).map((key) => [
          key,
          {
            label: `${key === "low" ? "Low" : key === "base" ? "Base" : "High"} rework`,
            minutes: range[key],
            W: calculateMetrics(record, range[key]).rework_hours_change.value,
            metrics: calculateMetrics(record, range[key]),
          },
        ]),
      ) as unknown as {
        low: ScenarioResult;
        base: ScenarioResult;
        high: ScenarioResult;
      })
    : null;
  let scenario_sensitivity: Evaluation["scenario_sensitivity"] = "Not assessed";
  if (scenarios) {
    const values = Object.values(scenarios).map(
      (s) => s.metrics.net_value.value,
    );
    scenario_sensitivity = values.some((v) => v === null)
      ? "Unknown"
      : values.some((v) => v! < 0) && values.some((v) => v! > 0)
        ? "Assumption-sensitive"
        : values.some((v) => v === 0)
          ? "Break-even in tested range"
          : values.every((v) => v! > 0)
            ? "Positive across tested range"
            : "Negative across tested range";
  }
  const N = metrics.net_value.value;
  const finance = state(
    N === null
      ? "unknown"
      : N > 0
        ? "positive"
        : N < 0
          ? "negative"
          : "break_even",
    N === null
      ? "Unknown"
      : N > 0
        ? "Positive"
        : N < 0
          ? "Negative"
          : "Break-even",
    N === null
      ? metrics.net_value.reason_code === "numeric_overflow"
        ? "Numeric overflow: the result exceeds the supported finite number range; original inputs are retained."
        : "Required cost, time or labour inputs are missing."
      : "Estimated net capacity value; it is not cash return or a causal effect.",
    ["net_value", "total_cost", "productivity_roi_pct"],
    [],
    { actual: N, threshold: 0, operator: ">", unit: "GBP/month" },
  );
  const adoptionRule = rule("adoption_min_pct");
  const invalidUnits = selected.filter(
    (c) => validateClauseUnit(c.rule_key, c.unit) !== null,
  );
  const adoptionValue = metrics.adoption_pct.value;
  const adoption = state(
    !adoptionRule || adoptionValue === null
      ? "unknown"
      : adoptionValue < adoptionRule.threshold!
        ? "low"
        : "above_minimum",
    !adoptionRule || adoptionValue === null
      ? "Unknown"
      : adoptionValue < adoptionRule.threshold!
        ? "Low adoption"
        : "Above minimum",
    !adoptionRule
      ? invalidUnits.some((c) => c.rule_key === "adoption_min_pct")
        ? "Adoption threshold has an unsupported unit; units are not automatically converted."
        : "Adoption threshold is not configured."
      : adoptionValue === null
        ? "A positive seat denominator and active-user count are required."
        : "Tool-seat adoption measures use, not value.",
    ["adoption_pct", "idle_seats"],
    selected
      .filter((c) => c.rule_key === "adoption_min_pct")
      .map((c) => c.clause_id),
    {
      actual: adoptionValue,
      threshold: adoptionRule?.threshold ?? null,
      operator: ">=",
      unit: "%",
    },
  );
  const criticalRule = rule("max_critical_errors");
  const absoluteRule = rule("max_error_rate_pct");
  const changeRule = rule("max_error_increase_pp");
  const sampleRule = rule("min_checked_per_group");
  const qualityClauses = selected
    .filter((c) => c.rule_key !== "adoption_min_pct")
    .map((c) => c.clause_id);
  const hasQualityDefinition =
    typeof record.quality_definition_id === "string" &&
    record.quality_definition_id.trim() !== "";
  let quality: State;
  if (
    criticalRule &&
    record.critical_errors !== null &&
    record.critical_errors > criticalRule.threshold!
  ) {
    quality = state(
      "warning",
      "Warning",
      `Confirmed critical errors exceed the configured limit (${record.critical_errors} > ${criticalRule.threshold}).`,
      ["current_error_rate_pct", "error_change_pp"],
      [criticalRule.clause_id],
      {
        actual: record.critical_errors,
        threshold: criticalRule.threshold,
        operator: "<=",
        unit: "critical tasks",
      },
    );
  } else {
    const complete =
      !!criticalRule &&
      !!absoluteRule &&
      !!changeRule &&
      !!sampleRule &&
      record.critical_errors !== null &&
      hasQualityDefinition &&
      record.quality_comparable === true &&
      record.baseline_checked !== null &&
      record.current_checked !== null &&
      record.baseline_checked >= sampleRule.threshold! &&
      record.current_checked >= sampleRule.threshold! &&
      metrics.current_error_rate_pct.value !== null &&
      metrics.error_change_pp.value !== null;
    if (!complete) {
      const reason =
        !criticalRule || !absoluteRule || !changeRule || !sampleRule
          ? invalidUnits.some((c) => c.rule_key !== "adoption_min_pct")
            ? "Quality thresholds have unsupported units; units are not automatically converted."
            : "Quality thresholds are unconfigured or ambiguous."
          : !hasQualityDefinition || record.quality_comparable !== true
            ? "Comparable tasks and a shared quality definition are required."
            : record.baseline_checked === null ||
                record.current_checked === null ||
                record.baseline_checked < sampleRule.threshold! ||
                record.current_checked < sampleRule.threshold!
              ? "Insufficient quality sample: both groups must meet the configured minimum."
              : "Quality counts, denominators or critical-error evidence are missing.";
      quality = state(
        "unknown",
        "Unknown",
        reason,
        [
          "baseline_error_rate_pct",
          "current_error_rate_pct",
          "error_change_pp",
        ],
        qualityClauses,
      );
    } else {
      const absoluteFailed =
        metrics.current_error_rate_pct.value! > absoluteRule.threshold!;
      const changeFailed =
        metrics.error_change_pp.value! > changeRule.threshold!;
      const failed = absoluteFailed || changeFailed;
      quality = state(
        failed ? "warning" : "within_limits",
        failed ? "Warning" : "Within limits",
        failed
          ? [
              absoluteFailed
                ? `Current error rate exceeds ${absoluteRule.threshold}%.`
                : "",
              changeFailed
                ? `Error-rate increase exceeds ${changeRule.threshold}pp.`
                : "",
            ]
              .filter(Boolean)
              .join(" ")
          : "All configured quality checks pass for the stated definition and checked samples.",
        [
          "baseline_error_rate_pct",
          "current_error_rate_pct",
          "error_change_pp",
        ],
        qualityClauses,
      );
    }
  }
  const provided = providedInputFields(record);
  const kinds = new Set(
    provided.flatMap((k) =>
      hasValidProvenance(record.provenance?.[k])
        ? [record.provenance[k].kind]
        : [],
    ),
  );
  const missingSources = missingInputSources(record);
  const evidenceMode =
    missingSources.length > 0
      ? "mixed"
      : kinds.size === 1 && kinds.has("synthetic")
        ? "synthetic"
        : kinds.size === 1 && kinds.has("observed")
          ? "observed"
          : kinds.size > 0 &&
              [...kinds].every((k) => k === "estimated" || k === "assumed")
            ? "estimated"
            : "mixed";
  const evidence = state(
    evidenceMode,
    evidenceMode === "synthetic"
      ? "Synthetic demo"
      : evidenceMode.charAt(0).toUpperCase() + evidenceMode.slice(1),
    `${record.review_status === "confirmed" ? "Input review marked Confirmed" : `Inputs ${record.review_status}`}; confirmation does not certify data or change its provenance.${missingSources.length ? ` Source coverage incomplete. Missing sources: ${missingSources.join(", ")}.` : ""}`,
    [],
    [],
  );
  const limitations = [
    "Estimated productivity value excludes revenue effects and unpriced non-labour quality losses.",
    "A shared labour rate is used across execution, review and rework.",
    "Comparison is descriptive; no causal effect or statistical confidence has been established.",
    "Payback is not calculated without initial investment and periodic cash-flow inputs.",
    ...(Object.values(metrics).some(
      (metric) => metric.reason_code === "numeric_overflow",
    )
      ? [
          "numeric_overflow: one or more computed results exceed the supported finite number range and remain Unknown; inputs are not replaced with zero.",
        ]
      : []),
    ...(evidenceMode === "synthetic"
      ? [
          "Synthetic demonstration data: confirmation means accepting the demonstration settings, not real audit evidence.",
        ]
      : []),
    ...(scenario_minutes !== null
      ? [
          "Rework is scenario-based; the original missing W remains unknown. Tested ranges are not probabilities or confidence intervals.",
        ]
      : []),
    ...(scenario_sensitivity === "Not assessed"
      ? ["Sensitivity not assessed: the point estimate is provisional."]
      : []),
    ...(record.review_status !== "confirmed"
      ? [`Input review status is ${record.review_status}.`]
      : []),
    ...(missingSources.length
      ? [`Missing provenance: ${missingSources.join(", ")}.`]
      : []),
    ...(invalidUnits.length
      ? [
          `Unsupported charter units: ${invalidUnits.map((c) => c.clause_id).join(", ")}; affected policy checks remain Unknown.`,
        ]
      : []),
    ...(record.seats === 0 &&
    metrics.ai_cost.value !== null &&
    metrics.ai_cost.value > 0
      ? [
          "Paid AI costs exist with zero configured seats; confirm the billing basis.",
        ]
      : []),
    ...(metrics.minutes_break_even.reason_code === "no_nonnegative_break_even"
      ? [
          "Even zero current rework cannot break even under these fixed assumptions.",
        ]
      : []),
    ...(record.time_comparability_note ? [record.time_comparability_note] : []),
  ];
  let recommendation: Evaluation["recommendation"];
  let recommendation_reason: string;
  if (quality.status === "warning") {
    recommendation = "Fix";
    recommendation_reason = `Address the quality warning before expansion. ${quality.reason} ${N === null ? "Financial value remains unknown." : N < 0 ? "The selected financial result is also negative." : N === 0 ? "The selected financial result is at break-even; this does not override quality risk." : "A positive financial estimate does not override quality risk."}`;
  } else if (
    N === null ||
    adoption.status === "unknown" ||
    quality.status === "unknown" ||
    record.review_status !== "confirmed" ||
    missingSources.length > 0
  ) {
    recommendation = "Investigate";
    recommendation_reason =
      "Confirm missing finance, adoption, quality or source evidence before a scale decision. Measure comparable execution/review time, distinct correction work and quality samples as needed.";
  } else if (
    scenario_sensitivity === "Assumption-sensitive" ||
    scenario_sensitivity === "Unknown"
  ) {
    recommendation = "Investigate";
    recommendation_reason =
      "Tested rework assumptions change the sign of value. Measure total correction minutes per distinct task and compare them with the break-even threshold.";
  } else if (
    N <= 0 ||
    (scenarios !== null &&
      Object.values(scenarios).some((s) => s.metrics.net_value.value! <= 0))
  ) {
    recommendation = "Fix";
    recommendation_reason =
      adoption.status === "low"
        ? "The selected value is non-positive. Review actual workflow demand and seat allocation alongside costs; low adoption alone does not establish waste or cash savings; no subscription is automatically cancelled."
        : "Reduce avoidable review/rework or cost, then reassess the financial gap. No budget or account action is executed.";
  } else if (adoption.status === "low") {
    recommendation = "Investigate";
    recommendation_reason =
      "The financial estimate is positive and quality is within configured limits. Confirm actual demand, seat allocation and any low-frequency high-value use before an expansion decision. Low adoption alone does not establish a financial gap or justify reducing investment.";
  } else {
    recommendation = "Scale candidate";
    recommendation_reason = `Positive value, configured adoption and quality checks support human review for expansion.${scenarios ? " Value stays positive across the tested range." : " This point estimate is provisional; sensitivity has not been assessed."}`;
  }
  const assumptions = [
    "Costs and time stages are disjoint, monthly and in GBP.",
    ...(scenario_minutes !== null
      ? [
          `Selected scenario: ${scenario_minutes} minutes of total correction work per distinct corrected task.`,
        ]
      : []),
  ];
  const input_version = context.dataset_version ?? "import-v1";
  const inputFingerprint = fingerprint({
    record,
    clauses: selected,
    input_version,
    formula_version: FORMULA_VERSION,
    policy_version: POLICY_ENGINE_VERSION,
    rules_version,
    scenario_minutes,
  });
  const created_at = context.created_at ?? new Date().toISOString();
  return clone({
    evaluation_id: `ev-${record.pilot_id}-${record.month}-${inputFingerprint}`,
    pilot_id: record.pilot_id,
    month: record.month,
    record,
    input_version,
    formula_version: FORMULA_VERSION,
    policy_version: POLICY_ENGINE_VERSION,
    rules_version,
    fingerprint: inputFingerprint,
    metrics,
    states: { finance, adoption, quality, evidence },
    scenario_minutes,
    recommendation,
    recommendation_reason,
    scenarios,
    scenario_sensitivity,
    assumptions,
    limitations,
    created_at,
    clause_ids: selected.map((c) => c.clause_id),
  });
}

export function aggregateEvaluations(
  evaluations: Evaluation[],
  coverage: PortfolioCoverageContext = {},
): PortfolioSummary {
  const expectedIds =
    coverage.expected_pilot_ids === undefined
      ? null
      : [...new Set(coverage.expected_pilot_ids)];
  // Expected IDs define missing-data coverage, never permission to erase observed costs.
  // The caller selects department scope before aggregation; month is explicit here.
  const scoped = evaluations.filter(
    (e) => !coverage.month || e.month === coverage.month,
  );
  const presentIds = [...new Set(scoped.map((e) => e.pilot_id))];
  const missingIds =
    expectedIds?.filter((id) => !presentIds.includes(id)) ?? [];
  const additionalIds =
    expectedIds === null
      ? []
      : presentIds.filter((id) => !expectedIds.includes(id));
  const expectedRecords =
    expectedIds === null
      ? scoped.length
      : new Set([...expectedIds, ...presentIds]).size;
  // Duplicated pilot/month snapshots must never count as separate expenses.
  const counts = new Map<string, number>();
  for (const e of scoped) {
    const key = `${e.pilot_id}/${e.month}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const months = new Set(scoped.map((e) => e.month));
  const compatible = months.size <= 1;
  const unique = scoped.filter(
    (e) => counts.get(`${e.pilot_id}/${e.month}`) === 1,
  );
  const complete = compatible
    ? unique.filter(
        (e) =>
          e.metrics.net_value.value !== null &&
          e.metrics.total_cost.value !== null &&
          e.metrics.time_benefit.value !== null &&
          e.record.review_status === "confirmed",
      )
    : [];
  const sumMetric = (id: MetricId) =>
    complete.reduce(
      (total, e) => total.plus(e.metrics[id].value!),
      new Decimal(0),
    );
  const sumA = unique
    .filter((e) => e.metrics.ai_cost.value !== null)
    .reduce((sum, e) => sum.plus(e.metrics.ai_cost.value!), new Decimal(0));
  const sumB = sumMetric("time_benefit"),
    sumC = sumMetric("total_cost"),
    sumN = sumMetric("net_value");
  const seatRecords = compatible
    ? unique.filter((e) => e.metrics.adoption_pct.value !== null)
    : [];
  const seats = seatRecords.reduce(
      (a, e) => a.plus(e.record.seats!),
      new Decimal(0),
    ),
    active = seatRecords.reduce(
      (a, e) => a.plus(e.record.active_users!),
      new Decimal(0),
    );
  const scenario_based = complete.some((e) => e.scenario_minutes !== null);
  const make = (
    id: MetricId,
    value: Decimal | number | null,
    unit: string,
    formula: string,
  ): Metric =>
    metricResult(
      value,
      unit,
      formula,
      (id === "ai_cost"
        ? unique
        : id === "adoption_pct"
          ? seatRecords
          : complete
      ).map((e) => `${e.evaluation_id}:${id}`),
      scenario_based,
      unique.some((e) => e.metrics[id].reason_code === "numeric_overflow")
        ? "numeric_overflow"
        : id === "productivity_roi_pct" && complete.length && sumC.eq(0)
          ? "zero_cost"
          : "no_complete_compatible_records",
    );
  const metrics: PortfolioSummary["metrics"] = {
    time_benefit: make(
      "time_benefit",
      complete.length ? sumB : null,
      "GBP/month",
      "sum(B)",
    ),
    total_cost: make(
      "total_cost",
      complete.length ? sumC : null,
      "GBP/month",
      "sum(C)",
    ),
    net_value: make(
      "net_value",
      complete.length ? sumN : null,
      "GBP/month",
      "sum(N)",
    ),
    productivity_roi_pct: make(
      "productivity_roi_pct",
      complete.length && sumC.gt(0) ? sumN.div(sumC).times(100) : null,
      "%",
      "100*sum(N)/sum(C)",
    ),
    ai_cost: make(
      "ai_cost",
      compatible && unique.some((e) => e.metrics.ai_cost.value !== null)
        ? sumA
        : null,
      "GBP/month",
      "sum(known A)",
    ),
    adoption_pct: make(
      "adoption_pct",
      seats.gt(0) ? active.div(seats).times(100) : null,
      "% tool-seat adoption",
      "100*sum(active_users)/sum(seats)",
    ),
  };
  const overflowIds = Object.entries(metrics)
    .filter(([, metric]) => metric.reason_code === "numeric_overflow")
    .map(([id]) => id);
  const sourceOverflow = unique.filter((e) =>
    ["time_benefit", "total_cost", "net_value", "ai_cost"].some(
      (id) => e.metrics[id as MetricId].reason_code === "numeric_overflow",
    ),
  );
  const incomplete =
    complete.length !== scoped.length || !compatible || missingIds.length > 0;
  const partial =
    incomplete || overflowIds.length > 0 || sourceOverflow.length > 0;
  return {
    month: coverage.month ?? (months.size === 1 ? scoped[0].month : null),
    metrics,
    total_records: scoped.length,
    expected_records: expectedRecords,
    present_pilot_ids: presentIds,
    missing_pilot_ids: missingIds,
    additional_pilot_ids: additionalIds,
    complete_records: complete.length,
    excluded_records: scoped.length - complete.length,
    partial,
    scenario_based,
    quality_warning_count: unique.filter(
      (e) => e.states.quality.status === "warning",
    ).length,
    label: `${partial ? "Partial portfolio" : "Portfolio"}${scenario_based ? " · scenario-based" : ""}`,
    limitations: [
      "ROI is weighted by total included costs, not an average of individual percentages.",
      "Adoption aggregates tool seats, not deduplicated employees.",
      "Quality definitions are not pooled into a company quality score.",
      ...(incomplete
        ? [
            `Only ${complete.length} of ${expectedRecords} expected records have compatible complete confirmed financial inputs; this is not a complete portfolio verdict.`,
          ]
        : []),
      ...(overflowIds.length
        ? [
            `numeric_overflow: ${overflowIds.join(", ")} exceed the finite number range. Affected totals are Unknown; original inputs are retained. This is not a complete portfolio verdict.`,
          ]
        : []),
      ...(sourceOverflow.length
        ? [
            `numeric_overflow: ${sourceOverflow.length} source evaluation(s) contain unrepresentable financial results; the portfolio remains Partial.`,
          ]
        : []),
      ...(!compatible ? ["Mixed monthly periods cannot be added."] : []),
      ...(missingIds.length
        ? [
            `Missing registered pilot records for ${coverage.month ?? "the selected period"}: ${missingIds.join(", ")}. Missing inputs are not treated as zero.`,
          ]
        : []),
      ...(additionalIds.length
        ? [
            `Additional observed pilot records outside the expected coverage list are retained in financial totals: ${additionalIds.join(", ")}. Confirm any pre-start costs and the coverage scope.`,
          ]
        : []),
      ...(scoped.length !== evaluations.length
        ? [
            `${evaluations.length - scoped.length} supplied snapshot(s) outside the requested month were excluded.`,
          ]
        : []),
      ...(unique.length !== scoped.length
        ? [
            "Duplicate pilot/month snapshots are excluded rather than billed twice.",
          ]
        : []),
    ],
  };
}

export const evaluatePolicy = evaluate;
