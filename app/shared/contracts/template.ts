import { decisionPlan } from "../domain/product";
import type { Evaluation, MetricId } from "../domain/types";
import { localMeasurementPlan } from "./measurement-plan";
import {
  providedInputFields,
  missingInputSources,
  hasValidProvenance,
  validateClauseUnit,
} from "../domain/validation";
import {
  PROMPT_VERSION,
  type Brief,
  type BriefInput,
  type BriefSection,
} from "./types";

export function stableStringify(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(",")}}`;
}

/** A deterministic browser identity; the server additionally hashes the cache key with SHA-256. */
export function briefCacheMaterial(payload: BriefInput) {
  // Snapshot time describes when it was viewed, not a change in inputs or policy.
  const { created_at: _snapshotTime, ...evaluation } = payload.evaluation;
  void _snapshotTime;
  return { evaluation, clauses: payload.clauses };
}

export function briefFingerprint(
  payload: BriefInput,
  model = "template",
): string {
  const text = stableStringify({
    payload: briefCacheMaterial(payload),
    model,
    prompt: PROMPT_VERSION,
  });
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `brief-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function buildBriefPayload(
  evaluation: Evaluation,
  clauses: BriefInput["clauses"],
): BriefInput {
  return structuredClone({
    evaluation,
    clauses: clauses.filter(
      (c) =>
        c.pilot_id === evaluation.pilot_id &&
        evaluation.clause_ids.includes(c.clause_id),
    ),
  });
}

export function formatMetric(evaluation: Evaluation, id: MetricId): string {
  const metric = evaluation.metrics[id];
  if (!metric || metric.value === null || !Number.isFinite(metric.value))
    return "Unknown";
  const value = metric.value.toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (metric.unit.startsWith("GBP"))
    return metric.value < 0 ? `-£${value.slice(1)}` : `£${value}`;
  return metric.unit.startsWith("%")
    ? `${value}%`
    : `${value}${metric.unit ? ` ${metric.unit}` : ""}`;
}

export function recommendedNextStep(evaluation: Evaluation): string {
  const plan = decisionPlan(evaluation);
  return `${evaluation.recommendation}: ${plan.action}. ${plan.evidence} Record a human review before expansion.`;
}

const unique = (ids: string[]) => [...new Set(ids)];

export function templateSections(payload: BriefInput): BriefSection[] {
  const e = payload.evaluation;
  const quality = e.states.quality;
  const qualityLabel =
    quality.status === "warning"
      ? "Warning"
      : quality.status === "within_limits"
        ? "Within limits"
        : "Unknown";
  const qualityText =
    qualityLabel === "Warning"
      ? "Quality Warning remains independent of the financial result."
      : qualityLabel === "Within limits"
        ? "Quality is within the configured limits for the supplied comparison."
        : /unconfigured/.test(quality.reason)
          ? "Quality review criteria are not configured; known QA counts are retained."
          : /unsupported units/.test(quality.reason)
            ? "Quality policy units need review; known QA counts are retained."
            : `Quality remains Unknown: ${quality.reason} This is not a pass.`;
  const threshold = (key: string, unit: string) => {
    const clause = payload.clauses.find((c) => c.rule_key === key);
    if (clause && validateClauseUnit(clause.rule_key, clause.unit))
      return "not configured (invalid unit)";
    const value = clause?.threshold;
    return typeof value === "number" && Number.isFinite(value)
      ? `${value.toFixed(2)}${unit}`
      : "not configured";
  };
  const count = (value: number | null) =>
    value === null ? "Unknown" : String(value);
  const inputFields = providedInputFields(e.record);
  const fullySynthetic =
    inputFields.length > 0 &&
    inputFields.every(
      (field) =>
        hasValidProvenance(e.record.provenance[field]) &&
        e.record.provenance[field].kind === "synthetic",
    );
  const origin = fullySynthetic
    ? "Synthetic demo. "
    : missingInputSources(e.record).length > 0
      ? "Unconfirmed source coverage. "
      : "Decision-support estimate. ";
  const comparisonLimit = (key: string, unit: string, operator: string) => {
    const value = threshold(key, unit);
    return value.startsWith("not configured") ? value : operator + value;
  };
  const findings = `${origin}Net capacity value is ${formatMetric(e, "net_value")}; Estimated Productivity ROI is ${formatMetric(e, "productivity_roi_pct")}. Tool-seat adoption is ${formatMetric(e, "adoption_pct")} (minimum ${threshold("adoption_min_pct", "%")}). ${qualityText} QA comparison: baseline ${formatMetric(e, "baseline_error_rate_pct")}, current ${formatMetric(e, "current_error_rate_pct")}, change ${formatMetric(e, "error_change_pp")}. Configured limits: rate ${threshold("max_error_rate_pct", "%")}, increase ${threshold("max_error_increase_pp", " pp")}, sample ${comparisonLimit("min_checked_per_group", " tasks/group", "≥")}, critical ${comparisonLimit("max_critical_errors", " tasks", "≤")}; checked ${count(e.record.baseline_checked)}/${count(e.record.current_checked)}, critical ${count(e.record.critical_errors)}.`;
  let uncertainty = `Total included cost is ${formatMetric(e, "total_cost")}, including additional labour valued at ${formatMetric(e, "labour_cost")}. `;
  if (e.scenarios) {
    uncertainty += `Tested low/high rework net values are ${formatMetric({ ...e, metrics: e.scenarios.low.metrics }, "net_value")} / ${formatMetric({ ...e, metrics: e.scenarios.high.metrics }, "net_value")}; break-even is ${formatMetric(e, "minutes_break_even")}. This range is an assumption test, not a probability. `;
  } else
    uncertainty +=
      "Sensitivity is not assessed where no approved rework range exists. ";
  uncertainty +=
    "Capacity value is not cash return or a causal effect; unmeasured non-labour losses are excluded.";
  const clauseIds = payload.clauses.map((c) => c.clause_id);
  const sectionClauses = (ids: string[]) =>
    unique(ids.filter((id) => clauseIds.includes(id)));
  return [
    {
      title: "Findings",
      text: findings,
      metric_ids: unique([
        "net_value",
        "productivity_roi_pct",
        "adoption_pct",
        "baseline_error_rate_pct",
        "current_error_rate_pct",
        "error_change_pp",
        ...quality.metric_ids,
      ]),
      clause_ids: unique(payload.clauses.map((c) => c.clause_id)),
    },
    {
      title: "Hidden costs & uncertainty",
      text: uncertainty,
      metric_ids: [
        "total_cost",
        "labour_cost",
        ...(e.scenarios ? ["net_value", "minutes_break_even"] : []),
      ],
      clause_ids: sectionClauses(quality.clause_ids),
    },
    {
      title: "Recommended next step",
      text: recommendedNextStep(e),
      metric_ids: unique([...quality.metric_ids, "net_value", "adoption_pct"]),
      clause_ids: sectionClauses(
        unique([...quality.clause_ids, ...e.states.adoption.clause_ids]),
      ),
    },
  ];
}

/** Provider prose is method commentary only. All facts, units, states and citations stay code-owned. */
export function renderBriefSections(
  payload: BriefInput,
  commentary?: { findings: string; uncertainty: string },
): BriefSection[] {
  const sections = templateSections(payload);
  if (commentary) {
    sections[0].text += ` ${commentary.findings}`;
    sections[1].text += ` ${commentary.uncertainty}`;
  }
  return sections;
}

export function createTemplateBrief(
  payload: BriefInput,
  reason = "No model key configured; deterministic template used.",
): Brief {
  return {
    sections: templateSections(payload),
    measurement_plan: localMeasurementPlan(payload),
    mode: "template",
    evaluation_id: payload.evaluation.evaluation_id,
    request_id: globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}`,
    fingerprint: briefFingerprint(payload),
    created_at: new Date().toISOString(),
    reason,
    prompt_version: PROMPT_VERSION,
  };
}
