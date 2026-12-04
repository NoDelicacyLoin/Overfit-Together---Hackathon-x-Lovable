import Decimal from "decimal.js";
import type { DerivedTimeInputs, Metric, MetricRecord, Metrics } from "./types";

export const FORMULA_VERSION = "productivity-v2.2";
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const all = (values: (number | null | undefined)[]): values is number[] =>
  values.every(finite);
const d = (value: number) => new Decimal(value);
const sum = (values: number[]) => values.reduce((a, b) => a.plus(b), d(0));
/** Decimal results remain available internally; unrepresentable public numbers stay explicit. */
export const metricResult = (
  value: number | Decimal | null,
  unit: string,
  formula: string,
  fields: string[],
  scenario = false,
  reason = "missing_input",
): Metric => {
  const number = value instanceof Decimal ? value.toNumber() : value;
  return {
    value: finite(number) ? number : null,
    unit,
    status: finite(number) ? (scenario ? "scenario" : "known") : "unknown",
    reason_code: finite(number)
      ? null
      : value !== null
        ? "numeric_overflow"
        : reason,
    formula_id: formula,
    input_refs: fields,
  };
};
const known = metricResult;

function scenarioRework(record: MetricRecord, minutes: number): Decimal | null {
  return record.rework_hours_change === null &&
    finite(minutes) &&
    minutes >= 0 &&
    Number.isSafeInteger(record.current_correction_count) &&
    record.current_correction_count! >= 0 &&
    finite(record.baseline_rework_hours) &&
    record.baseline_rework_hours >= 0
    ? d(record.current_correction_count!)
        .times(minutes)
        .div(60)
        .minus(record.baseline_rework_hours)
    : null;
}

/** A scenario never mutates the source record or turns missing W into observed data. */
export function deriveTimeInputs(
  record: MetricRecord,
  assumptions?: number | { minutes?: number },
): DerivedTimeInputs {
  const minutes =
    typeof assumptions === "number" ? assumptions : assumptions?.minutes;
  const limitations: string[] = [];
  let W: number | null = finite(record.rework_hours_change)
    ? record.rework_hours_change
    : null;
  if (minutes !== undefined) {
    if (W !== null) {
      W = null;
      limitations.push(
        "conflicting_rework_sources: choose direct W or the rework estimation group.",
      );
    } else if (scenarioRework(record, minutes) !== null) {
      const derived = scenarioRework(record, minutes)!.toNumber();
      W = finite(derived) ? derived : null;
      if (!finite(derived))
        limitations.push(
          "numeric_overflow: scenario rework exceeds the supported number range.",
        );
      limitations.push(
        "scenario_rework: user-supplied minutes are assumptions, not measured AI-caused rework.",
      );
    } else limitations.push("missing_rework_scenario_inputs");
  }
  if (record.time_sample_sizes)
    limitations.push(
      "Time comparison is descriptive; sample sizes do not establish causality or statistical confidence.",
    );
  return {
    S: finite(record.execution_hours_saved)
      ? record.execution_hours_saved
      : null,
    R: finite(record.review_hours_change) ? record.review_hours_change : null,
    W,
    provenance:
      minutes !== undefined
        ? "assumed"
        : (record.provenance?.execution_hours_saved?.kind ?? "estimated"),
    limitations,
    scenario_minutes: minutes ?? null,
  };
}

/** Shared stage values for both the accounting engine and its explanation bridge. */
function stageValues(record: MetricRecord, scenarioMinutes?: number) {
  const { S, R, W } = deriveTimeInputs(record, scenarioMinutes);
  const L =
    finite(record.labour_rate_gbp) && record.labour_rate_gbp > 0
      ? record.labour_rate_gbp
      : null;
  const decimalW =
    scenarioMinutes !== undefined
      ? scenarioRework(record, scenarioMinutes)
      : W !== null
        ? d(W)
        : null;
  return {
    execution: S !== null && L !== null ? d(S).times(L) : null,
    review: R !== null && L !== null ? d(R).times(L) : null,
    rework:
      decimalW !== null && L !== null
        ? scenarioMinutes !== undefined
          ? d(record.current_correction_count!)
              .times(scenarioMinutes)
              .times(L)
              .div(60)
              .minus(d(record.baseline_rework_hours!).times(L))
          : decimalW.times(L)
        : null,
  };
}
export function valueBridge(
  evaluation: Pick<
    import("./types").Evaluation,
    "record" | "scenario_minutes" | "metrics"
  >,
) {
  const stages = stageValues(
    evaluation.record,
    evaluation.scenario_minutes ?? undefined,
  );
  const finitePublic = (v: Decimal | null) =>
    v !== null && Number.isFinite(v.toNumber())
      ? v.isZero()
        ? 0
        : v.toNumber()
      : null;
  return [
    {
      id: "execution_hours_saved" as const,
      label: stages.execution?.isNegative()
        ? "Execution deterioration"
        : "Execution time value",
      value: finitePublic(stages.execution),
      hours: evaluation.metrics.execution_hours_saved.value,
    },
    {
      id: "review_hours_change" as const,
      label: stages.review?.isNegative()
        ? "Review improvement"
        : "Additional review",
      value: finitePublic(stages.review?.negated() ?? null),
      hours: evaluation.metrics.review_hours_change.value,
    },
    {
      id: "rework_hours_change" as const,
      label: stages.rework?.isNegative()
        ? "Rework improvement"
        : "Additional rework",
      value: finitePublic(stages.rework?.negated() ?? null),
      hours: evaluation.metrics.rework_hours_change.value,
    },
    {
      id: "ai_cost" as const,
      label: "AI tool costs",
      value:
        evaluation.metrics.ai_cost.value === null
          ? null
          : evaluation.metrics.ai_cost.value === 0
            ? 0
            : -evaluation.metrics.ai_cost.value,
      hours: null,
    },
  ];
}

export function calculateMetrics(
  record: MetricRecord,
  scenarioMinutes?: number,
): Metrics {
  const time = deriveTimeInputs(record, scenarioMinutes);
  const { S, R, W } = time;
  const decimalW =
    scenarioMinutes !== undefined
      ? scenarioRework(record, scenarioMinutes)
      : W !== null
        ? d(W)
        : null;
  const L =
    finite(record.labour_rate_gbp) && record.labour_rate_gbp > 0
      ? record.labour_rate_gbp
      : null;
  const costInputs = [
    record.subscription_gbp,
    record.api_gbp,
    record.other_ai_gbp,
    record.setup_training_allocated_gbp,
  ];
  const A =
    all(costInputs) && costInputs.every((n) => n >= 0) ? sum(costInputs) : null;
  const H =
    S !== null && R !== null && decimalW !== null
      ? d(S).minus(R).minus(decimalW)
      : null;
  // Multiply the scenario numerator by the labour rate before dividing by 60.
  // This avoids a repeating-hour number round-trip (35/60) distorting a penny
  // amount or an exact break-even threshold. Nothing is rounded for policy tests.
  const {
    execution: Svalue,
    review: Rvalue,
    rework: Wvalue,
  } = stageValues(record, scenarioMinutes);
  const positive = (value: Decimal) => Decimal.max(value, 0);
  const B =
    Svalue !== null && Rvalue !== null && Wvalue !== null
      ? positive(Svalue)
          .plus(positive(Rvalue.negated()))
          .plus(positive(Wvalue.negated()))
      : null;
  const labour =
    Svalue !== null && Rvalue !== null && Wvalue !== null
      ? positive(Svalue.negated()).plus(positive(Rvalue)).plus(positive(Wvalue))
      : null;
  const C = A !== null && labour !== null ? A.plus(labour) : null;
  const N = B !== null && C !== null ? B.minus(C) : null;
  const stages = [
    "execution_hours_saved",
    "review_hours_change",
    "rework_hours_change",
  ];
  const costs = [
    "subscription_gbp",
    "api_gbp",
    "other_ai_gbp",
    "setup_training_allocated_gbp",
  ];
  const labourRefs = [
    ...stages,
    "labour_rate_gbp",
    ...(scenarioMinutes === undefined
      ? []
      : [
          "current_correction_count",
          "baseline_rework_hours",
          "scenario_minutes",
        ]),
  ];
  const fullRefs = [...costs, ...labourRefs];
  const scenario = scenarioMinutes !== undefined;
  const validRate = (errors: number | null, checked: number | null) =>
    Number.isSafeInteger(errors) &&
    errors !== null &&
    errors >= 0 &&
    Number.isSafeInteger(checked) &&
    checked !== null &&
    checked > 0 &&
    errors <= checked
      ? d(errors).div(checked)
      : null;
  const e0 = validRate(record.baseline_errors, record.baseline_checked);
  const e1 = validRate(record.current_errors, record.current_checked);
  const delta = e0 !== null && e1 !== null ? e1.minus(e0) : null;
  const wb =
    all([S, R, L]) && A !== null ? d(S!).minus(R!).minus(A.div(L!)) : null;
  const totalWb =
    wb !== null && finite(record.baseline_rework_hours)
      ? wb.plus(record.baseline_rework_hours)
      : null;
  const minBreak =
    totalWb !== null &&
    Number.isSafeInteger(record.current_correction_count) &&
    record.current_correction_count !== null &&
    record.current_correction_count > 0
      ? totalWb.times(60).div(record.current_correction_count)
      : null;
  const seatsValid =
    Number.isSafeInteger(record.seats) &&
    record.seats !== null &&
    record.seats > 0;
  const activeValid =
    Number.isSafeInteger(record.active_users) &&
    record.active_users !== null &&
    record.active_users >= 0 &&
    seatsValid &&
    record.active_users <= record.seats!;
  const idle = activeValid
    ? d(record.seats!).minus(record.active_users!)
    : null;
  return {
    ai_cost: known(A, "GBP/month", "A=sum(disjoint_monthly_ai_costs)", costs),
    execution_hours_saved: known(
      S,
      "hours/month",
      "S=baseline_execution-current_execution",
      ["execution_hours_saved"],
    ),
    review_hours_change: known(
      R,
      "hours/month",
      "R=current_review-baseline_review",
      ["review_hours_change"],
    ),
    rework_hours_change: known(
      decimalW,
      "hours/month",
      scenario
        ? "W=count*scenario_minutes/60-baseline_rework_hours"
        : "W=current_rework-baseline_rework",
      scenario
        ? [
            "current_correction_count",
            "scenario_minutes",
            "baseline_rework_hours",
          ]
        : ["rework_hours_change"],
      scenario,
    ),
    net_hours: known(H, "hours/month", "H=S-R-W", labourRefs, scenario),
    time_benefit: known(
      B,
      "GBP/month",
      "B=(max(S,0)+max(-R,0)+max(-W,0))*L",
      labourRefs,
      scenario,
    ),
    labour_cost: known(
      labour,
      "GBP/month",
      "C_labour=(max(-S,0)+max(R,0)+max(W,0))*L",
      labourRefs,
      scenario,
    ),
    total_cost: known(C, "GBP/month", "C=A+C_labour", fullRefs, scenario),
    net_value: known(N, "GBP/month", "N=B-C=H*L-A", fullRefs, scenario),
    productivity_roi_pct: known(
      C !== null && C.gt(0) && N !== null ? N.div(C).times(100) : null,
      "%",
      "ROI=100*N/C",
      fullRefs,
      scenario,
      C?.eq(0) ? "zero_cost" : "missing_input",
    ),
    cost_per_net_hour: known(
      A !== null && H !== null && H.gt(0) ? A.div(H) : null,
      "GBP/hour",
      "A/H where H>0",
      [...costs, ...labourRefs],
      scenario,
      H !== null && H.lte(0) ? "no_positive_hours" : "missing_input",
    ),
    adoption_pct: known(
      activeValid
        ? d(record.active_users!).div(record.seats!).times(100)
        : null,
      "% tool-seat adoption",
      "100*active_users/seats",
      ["active_users", "seats"],
      false,
      record.seats === 0 ? "no_seats" : "missing_input",
    ),
    baseline_error_rate_pct: known(
      e0?.times(100) ?? null,
      "%",
      "100*baseline_errors/baseline_checked",
      ["baseline_errors", "baseline_checked"],
      false,
      record.baseline_checked === 0 ? "zero_denominator" : "missing_input",
    ),
    current_error_rate_pct: known(
      e1?.times(100) ?? null,
      "%",
      "100*current_errors/current_checked",
      ["current_errors", "current_checked"],
      false,
      record.current_checked === 0 ? "zero_denominator" : "missing_input",
    ),
    error_change_pp: known(
      delta?.times(100) ?? null,
      "pp",
      "100*(current_error_rate-baseline_error_rate)",
      [
        "baseline_errors",
        "baseline_checked",
        "current_errors",
        "current_checked",
      ],
    ),
    error_relative_change_pct: known(
      e0 !== null && e0.gt(0) && delta !== null
        ? delta.div(e0).times(100)
        : null,
      "% relative",
      "100*(e1-e0)/e0",
      [
        "baseline_errors",
        "baseline_checked",
        "current_errors",
        "current_checked",
      ],
      false,
      e0?.eq(0) ? "zero_baseline_error_rate" : "missing_input",
    ),
    rework_break_even_hours: known(
      wb,
      "extra hours/month",
      "W_break_even=S-R-A/L",
      [
        "execution_hours_saved",
        "review_hours_change",
        "labour_rate_gbp",
        ...costs,
      ],
    ),
    total_rework_break_even_hours: known(
      totalWb,
      "hours/month",
      "current_rework_break_even=W_break_even+baseline_rework_hours",
      [
        "baseline_rework_hours",
        "execution_hours_saved",
        "review_hours_change",
        "labour_rate_gbp",
        ...costs,
      ],
    ),
    minutes_break_even: known(
      minBreak !== null && minBreak.gte(0) ? minBreak : null,
      "minutes/correction",
      "60*(W_break_even+baseline_rework_hours)/current_correction_count",
      [
        "baseline_rework_hours",
        "current_correction_count",
        "execution_hours_saved",
        "review_hours_change",
        "labour_rate_gbp",
        ...costs,
      ],
      false,
      minBreak !== null && minBreak.lt(0)
        ? "no_nonnegative_break_even"
        : record.current_correction_count === 0
          ? "zero_correction_count"
          : "missing_input",
    ),
    idle_seats: known(
      idle,
      "seats",
      "seats-active_users",
      ["seats", "active_users"],
      false,
      record.seats === 0 ? "no_seats" : "missing_input",
    ),
    idle_subscription_cost: known(
      idle !== null &&
        finite(record.subscription_gbp) &&
        record.subscription_gbp >= 0
        ? idle.div(record.seats!).times(record.subscription_gbp)
        : null,
      "GBP/month allocated",
      "subscription*(seats-active_users)/seats",
      ["subscription_gbp", "seats", "active_users"],
      false,
      record.seats === 0 ? "no_seats" : "missing_input",
    ),
    payback_months: known(
      null,
      "months",
      "initial_investment/periodic_cashflow",
      [],
      false,
      "no_cashflow_basis",
    ),
  };
}

/** Deterministic identifier for snapshot/cache invalidation; it is not a security hash. */
export function fingerprint(value: unknown): string {
  const stable = (v: unknown): string =>
    v === null || typeof v !== "object"
      ? (JSON.stringify(v) ?? "null")
      : Array.isArray(v)
        ? `[${v.map(stable).join(",")}]`
        : `{${Object.keys(v)
            .sort()
            .map(
              (k) =>
                `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`,
            )
            .join(",")}}`;
  const str = stable(value);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++)
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}
