import type { Bundle, CharterClause, Evaluation } from "./domain";
import { missingInputSources, valueBridge, validateClauseUnit } from "./domain";
import { money, number, percent } from "./format";

export const fieldNames: Record<string, string> = {
  subscription_gbp: "Subscription cost",
  api_gbp: "API usage cost",
  other_ai_gbp: "Other AI costs",
  setup_training_allocated_gbp: "Allocated setup and training",
  labour_rate_gbp: "Hourly labour valuation",
  execution_hours_saved: "Execution time saved",
  review_hours_change: "Change in review hours",
  rework_hours_change: "Direct change in rework hours",
  baseline_rework_hours: "Baseline rework hours",
  current_correction_count: "Distinct correction tasks",
  scenario_minutes: "Selected correction time",
  rework_minutes_scenarios: "Approved correction-time range",
  seats: "Licensed seats",
  active_users: "Active seats",
  sessions: "Sessions",
  baseline_errors: "Baseline tasks with errors",
  baseline_checked: "Baseline tasks checked",
  current_errors: "Current tasks with errors",
  current_checked: "Current tasks checked",
  quality_definition_id: "Quality definition",
  quality_comparable: "Comparable quality samples",
  critical_errors: "Confirmed critical errors",
  time_sample_sizes: "Timing sample sizes",
  time_comparability_note: "Time comparison basis",
};
export const clauseNames: Record<string, string> = {
  adoption_min_pct: "Adoption review threshold",
  max_error_increase_pp: "Error deterioration limit",
  max_error_rate_pct: "Absolute error-rate limit",
  min_checked_per_group: "Required QA sample",
  max_critical_errors: "Critical error limit",
};
export function inputDisplay(key: string, value: unknown): string {
  if (value === null || value === undefined) return "Unknown";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number")
    return key === "labour_rate_gbp"
      ? money(value) + " / h"
      : key.endsWith("_gbp")
        ? money(value) + " / month"
        : key.includes("hours")
          ? number(value) + " h"
          : key === "scenario_minutes"
            ? number(value, 1) + " min / task"
            : String(value);
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (key === "rework_minutes_scenarios")
      return `Low ${v.low}, base ${v.base}, high ${v.high} min / distinct task`;
    if (key === "time_sample_sizes")
      return `Baseline ${v.baseline}, current ${v.current} timed tasks`;
    return "Structured evidence; see original source";
  }
  return String(value);
}
export function pilotContext(bundle: Bundle, e: Evaluation) {
  const pilot = bundle.pilots.find((p) => p.pilot_id === e.pilot_id);
  const team = bundle.teams.find((t) => t.team_id === pilot?.team_id);
  const tool = bundle.tools.find((t) => t.tool_id === pilot?.tool_id);
  return {
    pilot,
    team,
    tool,
    name: team?.department ?? pilot?.name ?? e.pilot_id,
  };
}
export function decisionPlan(e: Evaluation) {
  const n = e.metrics.net_value.value,
    q = e.states.quality.status === "warning",
    low = e.states.adoption.status === "low";
  const labour = e.metrics.labour_cost.value,
    benefit = e.metrics.time_benefit.value;
  const largestBurden = valueBridge(e)
    .filter((p) => p.id !== "ai_cost" && p.value !== null && p.value < 0)
    .sort((a, b) => a.value! - b.value!)[0];
  const burdenTitle =
    largestBurden?.id === "rework_hours_change"
      ? "Review the rework burden"
      : largestBurden?.id === "review_hours_change"
        ? "Review the review burden"
        : "Review execution deterioration";
  if (
    q &&
    n !== null &&
    n < 0 &&
    labour !== null &&
    benefit !== null &&
    labour > benefit
  )
    return {
      priority: 0,
      title: burdenTitle,
      why: `${percent(e.metrics.adoption_pct.value)} adoption, yet ${money(labour)} additional labour exceeds ${money(benefit)} time benefit. Quality also breaches policy.`,
      action: "Inspect workflow costs",
      evidence:
        "Separate execution, review and rework for comparable tasks; Quality must also review the independent sample.",
      owner: "Operations + Quality",
    };
  if (q)
    return {
      priority: 1,
      title: "Resolve quality before expansion",
      why: `${money(n)} selected net value does not clear the quality warning.${e.scenarios ? " Correction-time assumptions also change financial value." : ""}`,
      action: e.scenarios
        ? "Review quality and assumptions"
        : "Review quality evidence",
      evidence: e.scenarios
        ? "Record total correction minutes per distinct task and review the independent QA sample."
        : "Review the QA sample, definition and confirmed critical incidents against the agreed limits.",
      owner: "Quality + Operations",
    };
  const policyMissing=(e.states.adoption.threshold===null&&e.metrics.adoption_pct.value!==null)||/unconfigured|unsupported units/.test(e.states.quality.reason);
  if(n!==null&&e.record.review_status==='confirmed'&&missingInputSources(e.record).length===0&&policyMissing)
    return {priority:2,title:'Agree the company review policy',why:`${money(n)} estimated net capacity value is available. Adoption or quality review criteria are not configured or have invalid units; this is a policy gap, not evidence that the result failed.`,action:'Review company policy',evidence:'Finance and Quality should agree explicit adoption and quality limits, sample requirements and units. Keep known task counts and financial inputs; do not recollect them merely because policy is not set.',owner:'Finance + Quality'};
  if (
    n === null ||
    e.record.review_status !== "confirmed" ||
    missingInputSources(e.record).length ||
    e.states.quality.status === "unknown" ||
    e.states.adoption.status === "unknown"
  )
    return {
      priority: 2,
      title: "Complete the decision evidence",
      why: "Known spend and activity remain visible; missing or unreviewed evidence prevents a complete investment decision.",
      action: "Review evidence gaps",
      evidence: `Confirm ${
        Object.entries(e.metrics)
          .filter(
            ([id, m]) =>
              m.value === null &&
              ["net_value", "adoption_pct", "current_error_rate_pct"].includes(
                id,
              ),
          )
          .map(([id]) => id.replaceAll("_", " "))
          .join(", ") || "source coverage and comparison basis"
      }.`,
      owner: "Operations + Finance",
    };
  if (low)
    return {
      priority: 3,
      title:
        n > 0
          ? "Validate demand for a profitable pilot"
          : "Check demand and seat allocation",
      why: `${e.record.active_users} of ${e.record.seats} seats are active; selected net value is ${money(n)}. ${n > 0 ? "Low use alone does not establish waste." : "Confirm demand and costs before changing allocation."}`,
      action: "Review actual seat demand",
      evidence:
        "Document the work requiring access, low-frequency high-value use and renewal terms. Idle allocation is not guaranteed cash savings.",
      owner: "Finance + Department owner",
    };
  if (n <= 0)
    return {
      priority: 2,
      title: "Reassess costs and workflow",
      why: `Selected net value is ${money(n)} after time and tool costs. Adoption alone does not establish value.`,
      action: "Inspect cost drivers",
      evidence:
        "Verify disjoint time stages and monthly fees; test feasible improvements before a human investment decision.",
      owner: "Operations + Finance",
    };
  if (e.scenarios && e.scenario_sensitivity === "Assumption-sensitive")
    return {
      priority: 2,
      title: "Validate the value-changing assumption",
      why: "The tested correction-time range spans positive and negative net value.",
      action: "Measure correction effort",
      evidence:
        "Time distinct corrected tasks and compare the documented result to the financial break-even point.",
      owner: "Operations",
    };
  if (e.recommendation === "Fix")
    return {
      priority: 2,
      title: "Review value across the tested range",
      why: `Selected value is ${money(n)}, but at least one tested scenario is non-positive. The configured policy does not support expansion.`,
      action: "Review boundary scenarios",
      evidence:
        "Inspect the low and high assumptions, including break-even endpoints, and agree the next measurement before a human decision.",
      owner: "Operations + Finance",
    };
  if (e.recommendation === "Investigate")
    return {
      priority: 2,
      title: "Resolve the remaining decision uncertainty",
      why: e.recommendation_reason,
      action: "Review evidence gaps",
      evidence:
        "Document the missing policy or comparison basis and reassess before expansion.",
      owner: "Operations + Finance",
    };
  return {
    priority: 4,
    title: "Review a controlled expansion",
    why: `${money(n)} selected value with quality within configured limits. ${e.scenarios ? "The tested range remains relevant." : "Sensitivity has not been assessed."}`,
    action: "Review the evidence for expansion",
    evidence:
      "Confirm demand and measurement comparability, then record a human decision and review date.",
    owner: "CFO / Finance",
  };
}
export function qualityGate(e: Evaluation, clauses: CharterClause[]) {
  const max = clauses.find(
    (c) =>
      c.rule_key === "max_error_rate_pct" &&
      !validateClauseUnit(c.rule_key, c.unit),
  );
  const delta = clauses.find(
    (c) =>
      c.rule_key === "max_error_increase_pp" &&
      !validateClauseUnit(c.rule_key, c.unit),
  );
  const criticalClause = clauses.find(
    (c) =>
      c.rule_key === "max_critical_errors" &&
      !validateClauseUnit(c.rule_key, c.unit),
  );
  const sourceGaps = missingInputSources(e.record).filter((k) =>
    [
      "baseline_errors",
      "baseline_checked",
      "current_errors",
      "current_checked",
      "quality_definition_id",
      "quality_comparable",
      "critical_errors",
    ].includes(k),
  );
  const actual = e.metrics.current_error_rate_pct.value,
    change = e.metrics.error_change_pp.value;
  return {
    critical: e.record.critical_errors,
    criticalMax: criticalClause?.threshold ?? null,
    sourceGaps,
    actual,
    max: max?.threshold ?? null,
    change,
    delta: delta?.threshold ?? null,
    text: `Current error rate ${number(actual)}% / configured limit ${number(max?.threshold ?? null)}%; change ${number(change)} pp / limit ${number(delta?.threshold ?? null)} pp.`,
  };
}
export interface EvidenceReview {
  id: string;
  company_name: string;
  evaluation_id: string;
  pilot_id: string;
  month: string;
  group: "time" | "quality" | "finance";
  status: "submitted" | "confirmed" | "disputed";
  actor: { id: string; name: string; role: string };
  created_at: string;
  note: string;
}
export interface PortfolioReport {
  id: string;
  company_name: string;
  month: string;
  evaluation_ids: string[];
  created_at: string;
  prepared_by: { id: string; name: string; role: string };
  partial: boolean;
  missing_pilots: string[];
  bundle?: Bundle;
}
