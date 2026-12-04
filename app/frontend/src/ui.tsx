import { relevantEvidenceReviews } from "./evidence-workflow";
import { useState, type ReactNode } from "react";
import { MoneyBridge, ReworkBasis } from "./DecisionExplanation";
import {
  fieldNames,
  clauseNames,
  inputDisplay,
  type EvidenceReview,
} from "../../shared/domain/product";
import { dateTime } from "../../shared/format";
import { ArrowUpRight, Info, X } from "lucide-react";
import { useDialogFocus } from "./useDialogFocus";
import { Fig } from "./display";
import type { Evaluation, Metric, MetricId, Bundle, State } from "../../shared/domain";
export const money = (n: number | null) =>
  n === null
    ? "Unknown"
    : new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: "GBP",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(n);
export const number = (n: number | null, digits = 2) =>
  n === null
    ? "Unknown"
    : new Intl.NumberFormat("en-GB", {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      }).format(n);
export const metricNames: Record<MetricId, string> = {
  ai_cost: "AI spend",
  execution_hours_saved: "Execution hours saved",
  review_hours_change: "Additional review",
  rework_hours_change: "Additional rework",
  net_hours: "Net capacity released",
  time_benefit: "Time benefit",
  labour_cost: "Additional labour cost",
  total_cost: "Total accounted cost",
  net_value: "Net capacity value",
  productivity_roi_pct: "Estimated Productivity ROI",
  cost_per_net_hour: "AI spend per net hour",
  adoption_pct: "Tool-seat adoption",
  baseline_error_rate_pct: "Baseline error rate",
  current_error_rate_pct: "Current error rate",
  error_change_pp: "Error rate change",
  error_relative_change_pct: "Relative error change",
  rework_break_even_hours: "Extra rework at break-even",
  total_rework_break_even_hours: "Total rework at break-even",
  minutes_break_even: "Correction time at break-even",
  idle_seats: "Idle seats",
  idle_subscription_cost: "Allocated idle seat cost",
  payback_months: "Payback",
};
export function metricValue(metric: Metric) {
  if (metric.value === null)
    return metric.reason_code === "not_calculated"
      ? "Not calculated"
      : "Unknown";
  if (metric.unit.startsWith("GBP"))
    return money(metric.value) + (metric.unit === "GBP/hour" ? " / h" : "");
  if (metric.unit.startsWith("%")) return number(metric.value) + "%";
  return (
    number(metric.value) +
    (metric.unit.includes("hours")
      ? " h"
      : metric.unit.includes("minutes")
        ? " min"
        : metric.unit === "pp"
          ? " pp"
          : "")
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function tone(status: string) {
  return ["warning", "negative", "Fix"].includes(status)
    ? "red"
    : ["positive", "within_limits", "Scale candidate"].includes(status)
      ? "green"
      : ["Investigate", "break_even"].includes(status)
        ? "amber"
        : "neutral";
}
export function MetricTile({
  id,
  metric,
  onInspect,
  label,
  subtitle,
}: {
  id: MetricId;
  metric: Metric;
  onInspect: (id: MetricId) => void;
  label?: string;
  subtitle?: string;
}) {
  return (
    <button className="metric-tile" onClick={() => onInspect(id)}>
      <span className="metric-label">
        {label ?? metricNames[id]}
        <Info size={14} />
      </span>
      <strong
        className={
          id === "net_value" && metric.value !== null
            ? metric.value < 0
              ? "negative"
              : "positive"
            : ""
        }
      >
        <Fig>{metricValue(metric)}</Fig>
      </strong>
      <span className="muted small">
        {subtitle ??
          (metric.status === "scenario"
            ? "Scenario estimate"
            : metric.value === null
              ? (metric.reason_code ?? "Missing input").replaceAll("_", " ")
              : "Per month")}
      </span>
    </button>
  );
}
export function StateCard({
  name,
  state,
  onClick,
}: {
  name: string;
  state: State;
  onClick: () => void;
}) {
  return (
    <button className="state-card" onClick={onClick}>
      <div className="row between">
        <span>{name}</span>
        <ArrowUpRight size={15} />
      </div>
      <Badge tone={tone(state.status)}>{state.label}</Badge>
      <p>{state.reason}</p>
    </button>
  );
}
const formulas: Partial<Record<MetricId, string>> = {
  ai_cost: "A = subscription + API + other AI + allocated setup/training",
  net_hours: "H = S − R − W",
  time_benefit: "B = [max(S,0) + max(−R,0) + max(−W,0)] × L",
  labour_cost: "C_labour = [max(−S,0) + max(R,0) + max(W,0)] × L",
  total_cost: "C = A + C_labour",
  net_value: "N = B − C = (S − R − W) × L − A",
  productivity_roi_pct: "100 × N / C, only when C > 0",
  adoption_pct: "100 × active users / seats, only when seats > 0",
  minutes_break_even:
    "60 × (S − R − A/L + baseline rework hours) / correction tasks",
  rework_break_even_hours: "S − R − A/L",
  error_change_pp:
    "100 × (current errors/current checked − baseline errors/baseline checked)",
  cost_per_net_hour: "A / H, only when H > 0",
};
export function EvidenceDrawer({
  evaluation: e,
  bundle,
  metricId,
  stateName,
  clauseId,
  reviews = [],
  onClose,
}: {
  evaluation: Evaluation;
  bundle: Bundle;
  metricId?: MetricId;
  stateName?: keyof Evaluation["states"];
  clauseId?: string;
  reviews?: EvidenceReview[];
  onClose: () => void;
}) {
  const dialogRef = useDialogFocus(),
    [focused, setFocused] = useState<MetricId | undefined>(metricId);
  const state = stateName ? e.states[stateName] : null;
  const ids = focused
    ? [focused]
    : stateName === "evidence"
      ? (Object.keys(e.metrics) as MetricId[])
      : (state?.metric_ids ?? []);
  const clauses = bundle.charter_clauses.filter(
    (c) =>
      c.pilot_id === e.pilot_id &&
      (clauseId
        ? c.clause_id === clauseId
        : !state || state.clause_ids.includes(c.clause_id)),
  );
  const roleReviews = (["time", "quality", "finance"] as const).flatMap(
    (group) => {
      const info = relevantEvidenceReviews(
        reviews,
        e,
        bundle.company_name,
        group,
        bundle.charter_clauses,
      );
      return info.current ? [info.current] : info.openDisputes.slice(-1);
    },
  );
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        ref={dialogRef}
        tabIndex={-1}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Evidence and calculation"
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="row between">
          <h2>
            {focused
              ? metricNames[focused]
              : stateName
                ? stateName[0].toUpperCase() + stateName.slice(1) + " evidence"
                : "Policy evidence"}
          </h2>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close evidence"
          >
            <X />
          </button>
        </div>
        <p className="muted">
          {bundle.company_name} / {e.month} · preserved evidence version
        </p>
        {state && (
          <div className="callout">
            <Badge tone={tone(state.status)}>{state.label}</Badge>
            <p>{state.reason}</p>
          </div>
        )}
        {(focused === "net_value" || focused === "productivity_roi_pct") && (
          <>
            <MoneyBridge evaluation={e} onInspect={setFocused} compact />
            <ReworkBasis evaluation={e} />
          </>
        )}
        {ids.map((id) => {
          const m = e.metrics[id];
          return (
            <section className="evidence-item" key={id}>
              <h3>
                {metricNames[id]} <span>{metricValue(m)}</span>
              </h3>
              <p>
                {m.status === "scenario"
                  ? "Scenario estimate"
                  : m.status === "unknown"
                    ? "Unknown: " + m.reason_code?.replaceAll("_", " ")
                    : "Calculated from supplied inputs"}
              </p>
              <div className="source-cards">
                {m.input_refs.map((ref) => {
                  const key = ref.split(".").at(-1) ?? ref,
                    sourceKey =
                      key === "scenario_minutes"
                        ? "rework_minutes_scenarios"
                        : key,
                    prov = e.record.provenance[sourceKey],
                    v =
                      key === "scenario_minutes"
                        ? e.scenario_minutes
                        : (e.record as unknown as Record<string, unknown>)[key];
                  return (
                    <div key={ref} className="source-card">
                      <div className="row between wrap">
                        <strong>
                          {fieldNames[key] ?? key.replaceAll("_", " ")}
                        </strong>
                        <span>{inputDisplay(key, v)}</span>
                      </div>
                      <Badge>
                        {key === "scenario_minutes"
                          ? "Assumed selection"
                          : (prov?.kind ??
                            (v === null || v === undefined
                              ? "Not supplied"
                              : "Source missing"))}
                      </Badge>
                      <p>
                        {prov?.kind === "synthetic"
                          ? "Synthetic demonstration input"
                          : (prov?.source_ref ?? "No source supplied")}
                      </p>
                      <p className="small">
                        {key === "scenario_minutes"
                          ? "Selected from the documented range; not a direct observation. "
                          : ""}
                        {prov?.note ??
                          "Missing provenance is not confirmation."}
                      </p>
                      <small>
                        Coverage: {e.month}. Collection date / original
                        collector: not provided.
                      </small>
                      <details>
                        <summary>Original source reference</summary>
                        <p>{prov?.source_ref ?? "Not provided"}</p>
                        <code>{ref}</code>
                      </details>
                    </div>
                  );
                })}
              </div>
              <details className="technical-audit">
                <summary>Calculation formula and raw references</summary>
                <p>{formulas[id] ?? m.formula_id}</p>
                <code>
                  {id} / {m.formula_id}
                </code>
                <p>Input references: {m.input_refs.join(", ")}</p>
              </details>
            </section>
          );
        })}
        <section className="evidence-item">
          <h3>Responsibility and local review</h3>
          {roleReviews.length ? (
            roleReviews.map((r) => (
              <p key={r.id}>
                <strong>
                  {r.group}: {r.status}
                </strong>{" "}
                by {r.actor.name} · {r.actor.role} · {dateTime(r.created_at)}.{" "}
                {r.note}
              </p>
            ))
          ) : (
            <p>
              No identity-bound role review was recorded for this version.
              Dataset input declaration: {e.record.review_status}. This does not
              certify the sources.
            </p>
          )}
          <p className="small muted">
            Reviews use explicit demo personas on this device. Source collection
            time is separate from calculation or review time.
          </p>
        </section>
        <section>
          <h3>Applicable policy</h3>
          {clauses.length ? (
            clauses.map((c) => (
              <div className="evidence-item" key={c.clause_id}>
                <h4>{clauseNames[c.rule_key]}</h4>
                <p>{c.text}</p>
                <p>
                  <strong>
                    Required{" "}
                    {c.rule_key === "adoption_min_pct" ||
                    c.rule_key === "min_checked_per_group"
                      ? "≥"
                      : "≤"}{" "}
                    {c.threshold ?? "Unknown"} {c.unit}
                  </strong>
                </p>
                <p>
                  Actual:{" "}
                  {c.rule_key === "adoption_min_pct"
                    ? number(e.metrics.adoption_pct.value)
                    : c.rule_key === "max_error_rate_pct"
                      ? number(e.metrics.current_error_rate_pct.value)
                      : c.rule_key === "max_error_increase_pp"
                        ? number(e.metrics.error_change_pp.value)
                        : c.rule_key === "max_critical_errors"
                          ? (e.record.critical_errors ?? "Unknown")
                          : `${e.record.baseline_checked ?? "Unknown"} baseline / ${e.record.current_checked ?? "Unknown"} current`}{" "}
                  {c.unit}.
                </p>
                <details>
                  <summary>Policy version and identifier</summary>
                  <code>
                    {c.clause_id} / {c.version} / {c.rule_key}
                  </code>
                </details>
              </div>
            ))
          ) : (
            <p>No configured clause. Threshold is Unknown.</p>
          )}
        </section>
        <details className="technical-audit">
          <summary>Full evaluation audit and limitations</summary>
          {[...e.assumptions, ...e.limitations].map((text, i) => (
            <p key={i}>{text}</p>
          ))}
          <p>Evaluation {e.evaluation_id}</p>
          <p>
            Input {e.input_version} / formula {e.formula_version} / rules{" "}
            {e.rules_version} / policy engine {e.policy_version}
          </p>
          <p>Fingerprint {e.fingerprint}</p>
          <p>
            Calculation snapshot created {dateTime(e.created_at)}; this is not a
            data collection date.
          </p>
        </details>
      </aside>
    </div>
  );
}
