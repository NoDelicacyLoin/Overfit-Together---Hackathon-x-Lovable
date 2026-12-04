import { useState } from "react";
import { relevantEvidenceReviews } from "./evidence-workflow";
import { ArrowUpRight, ArrowLeft, FileText, CheckCircle2 } from "lucide-react";
import type {
  Bundle,
  CharterClause,
  Evaluation,
  MetricId,
  PortfolioSummary,
} from "../../shared/domain";
import type { EvidenceReview } from "../../shared/domain/product";
import { decisionPlan, pilotContext } from "../../shared/domain/product";
import { money, number, percent, dateTime } from "../../shared/format";
import { Badge, MetricTile, StateCard, tone } from "./ui";
import { Fig, typo, useDesign } from "./display";
import { AnswerBoard, departmentSlot } from "./AnswerBoard";
import {
  MoneyBridge,
  ReworkBasis,
  DecisionGates,
  ScenarioExplorer,
} from "./DecisionExplanation";
import { InputsEditor, CharterEditor } from "./InputsEditor";

export function DecisionBoard({
  bundle,
  evaluations,
  summary,
  partial,
  missing,
  onOpen,
  onPolicy,
  onReport,
  onInspect,
  actorRole,
  actionCount,
  reportScope,
  onActions,
}: {
  bundle: Bundle;
  evaluations: Evaluation[];
  summary: PortfolioSummary;
  partial: boolean;
  missing: string[];
  onOpen: (id: string) => void;
  onPolicy: (id: string) => void;
  onReport: () => void;
  onInspect: (id: MetricId) => void;
  actorRole: string;
  actionCount: number;
  reportScope: "portfolio" | "department";
  onActions: () => void;
}) {
  const ranked = [...evaluations].sort(
    (a, b) =>
      decisionPlan(a).priority - decisionPlan(b).priority ||
      (a.metrics.net_value.value ?? Infinity) -
        (b.metrics.net_value.value ?? Infinity),
  );
  const design = useDesign();
  // Portfolio benefit against cost, drawn on one scale under the headline figure (complete records only).
  const benefitAll = partial ? null : summary.metrics.time_benefit.value,
    costAll = partial ? null : summary.metrics.total_cost.value,
    scaleAll = Math.max(benefitAll ?? 0, costAll ?? 0, 1),
    coveredAll = Math.min(benefitAll ?? 0, costAll ?? 0),
    shareAll = (n: number) => `${(100 * Math.max(n, 0)) / scaleAll}%`;
  return (
    <div className="stack decision-board">
      <div className="page-title">
        <div>
          <h1>Investment review</h1>
          <p>
            {summary.quality_warning_count > 0
              ? `${summary.quality_warning_count} quality exceptions need review before expansion.`
              : partial
                ? "Complete the missing evidence before a company decision."
                : "Review the evidence before the next investment decision."}{" "}
            {partial
              ? "Available records only."
              : "Every department has a different next question."}
          </p>
        </div>
        <button className="button secondary" onClick={onReport}>
          <FileText size={16} />
          Prepare{" "}
          {reportScope === "department"
            ? "department brief"
            : "portfolio report"}
        </button>
      </div>
      {design === "c" ? (
        <AnswerBoard
          bundle={bundle}
          evaluations={evaluations}
          ranked={ranked}
          summary={summary}
          partial={partial}
          onOpen={onOpen}
          onPolicy={onPolicy}
          onInspect={onInspect}
        />
      ) : (
        <div className="review-summary">
          <button onClick={() => onInspect("net_value")}>
            <span>
              {partial
                ? "Known financial subset value"
                : "Estimated net capacity value"}
            </span>
            <strong
              className={
                (summary.metrics.net_value.value ?? 0) < 0 ? "negative" : ""
              }
            >
              <Fig>{money(summary.metrics.net_value.value)}</Fig>
            </strong>
            {benefitAll !== null && costAll !== null && (
              <span className="benefit-cost summary-bars">
                <span>
                  <span className="bc-track">
                    <i
                      className="covered"
                      style={{ width: shareAll(coveredAll) }}
                    />
                    <i
                      className="gain"
                      style={{ width: shareAll(benefitAll - coveredAll) }}
                    />
                  </span>
                  <em>{money(benefitAll)} benefit</em>
                </span>
                <span>
                  <span className="bc-track">
                    <i
                      className="cost"
                      style={{ width: shareAll(coveredAll) }}
                    />
                    <i
                      className="loss"
                      style={{ width: shareAll(costAll - coveredAll) }}
                    />
                  </span>
                  <em>{money(costAll)} cost</em>
                </span>
              </span>
            )}
          </button>
          <div>
            <span>
              Known AI spend
              {partial
                ? ` · ${evaluations.filter((e) => e.metrics.ai_cost.value !== null).length} records`
                : ""}
            </span>
            <strong>
              <Fig>{money(summary.metrics.ai_cost.value)}</Fig>
            </strong>
            {costAll !== null && summary.metrics.ai_cost.value !== null && (
              <small>of {money(costAll)} total accounted cost</small>
            )}
          </div>
          <div>
            <span>
              {partial
                ? `ROI of financial subset · ${summary.complete_records}/${summary.expected_records}`
                : "Productivity ROI"}
            </span>
            <strong
              className={
                (summary.metrics.productivity_roi_pct.value ?? 0) < 0
                  ? "negative"
                  : ""
              }
            >
              <Fig>{percent(summary.metrics.productivity_roi_pct.value)}</Fig>
            </strong>
            {!partial &&
              summary.metrics.productivity_roi_pct.value !== null && (
                <small>Net value ÷ total accounted cost</small>
              )}
          </div>
          <div>
            <span>Monthly records</span>
            <strong>
              {summary.total_records}/{summary.expected_records} available
            </strong>
            <small>
              {partial
                ? "Partial evidence or allocation"
                : summary.scenario_based
                  ? "Assumptions need validation"
                  : "Inputs still require review"}
            </small>
          </div>
        </div>
      )}
      {missing.length > 0 && (
        <div className="notice amber">
          <strong>Missing monthly evidence: {missing.join(", ")}</strong>
          <p>
            Totals cover available records; this is not a complete company
            verdict.
          </p>
        </div>
      )}
      {partial && (
        <div className="notice amber financial-coverage">
          <p>
            <strong>
              Financial coverage: {summary.complete_records}/
              {summary.expected_records} investments have complete, reviewed
              financial inputs.
            </strong>{" "}
            Net value, accounted cost and ROI use this financial subset. Known
            AI spend covers{" "}
            {evaluations.filter((e) => e.metrics.ai_cost.value !== null).length}{" "}
            available records. Missing or unconfirmed allocation prevents a full
            company conclusion.
          </p>
        </div>
      )}
      <section
        className="decision-queue"
        aria-label="Investment decisions to review"
      >
        <div className="section-heading">
          <h2>Decisions requiring attention</h2>
          <details className="ranking-note">
            <summary>Why this order?</summary>
            <p>
              Known quality warnings first; negative value with labour exceeding
              benefit first within those warnings. Next, evidence gaps, negative
              value and demand questions. No weighted risk score.
            </p>
          </details>
        </div>
        <div className="decision-columns" aria-hidden="true">
          <span>Department</span>
          <span>Finding and conditions</span>
          <span>Net capacity value</span>
        </div>
        {ranked.map((e) => {
          const p = decisionPlan(e),
            c = pilotContext(bundle, e);
          return (
            <article className="decision-row" key={e.evaluation_id}>
              <div className="decision-department">
                <strong>
                  {design === "c" && (
                    <i
                      className={"dept-dot s" + departmentSlot(evaluations, e)}
                      aria-hidden="true"
                    />
                  )}
                  {c.name}
                </strong>
                <span>{c.tool?.name}</span>
              </div>
              <div className="decision-why">
                <h3>{p.title}</h3>
                <p>{typo(p.why)}</p>
                <div className="row wrap dimension-pills">
                  <span>
                    Finance{" "}
                    <Badge tone={tone(e.states.finance.status)}>
                      {e.states.finance.label}
                    </Badge>
                  </span>
                  <span>
                    Quality{" "}
                    <Badge tone={tone(e.states.quality.status)}>
                      {e.states.quality.label}
                    </Badge>
                  </span>
                  <span>
                    Adoption{" "}
                    <Badge tone={tone(e.states.adoption.status)}>
                      {percent(e.metrics.adoption_pct.value)} ·{" "}
                      {e.states.adoption.status === "unknown" &&
                      e.metrics.adoption_pct.value !== null &&
                      e.states.adoption.threshold === null
                        ? "threshold not set"
                        : e.states.adoption.label}
                    </Badge>
                  </span>
                  <span>
                    Evidence <Badge>{e.states.evidence.label}</Badge>
                  </span>
                </div>
                <button
                  className="text-button decision-action"
                  onClick={() =>
                    p.action === "Review company policy"
                      ? onPolicy(e.pilot_id)
                      : onOpen(e.pilot_id)
                  }
                >
                  {p.action}
                  <ArrowUpRight size={15} />
                </button>
              </div>
              <div className="decision-value">
                <b
                  className={
                    (e.metrics.net_value.value ?? 0) < 0
                      ? "negative"
                      : "positive"
                  }
                >
                  <Fig>{money(e.metrics.net_value.value)}</Fig>
                </b>
                <span>a month</span>
              </div>
            </article>
          );
        })}
      </section>
      <div className="responsibility-strip">
        <div>
          <strong>
            {actorRole.includes("Operations")
              ? "Your next contribution: comparable time and correction evidence"
              : actorRole.includes("Quality")
                ? "Your next contribution: independent quality samples and definitions"
                : "Your next contribution: review the investment evidence and assign follow-up"}
          </strong>
          <p>
            Same financial and quality facts for every role. Use the follow-up
            desk to hand work to the person who can supply it.
          </p>
        </div>
        <button className="button secondary" onClick={onActions}>
          {actionCount} active follow-ups
        </button>
      </div>
      {design !== "c" && (
        <section className="panel use-value">
          <h2>Adoption alongside value</h2>
          <p className="small muted">
            Use is a separate signal. Bars compare the selected monthly time
            benefit with total accounted cost on one scale; no trend is
            inferred.
          </p>
          <div className="net-chart">
            <div className="net-chart-head" aria-hidden="true">
              <span>Department</span>
              <span>Seats in use</span>
              <span>Time benefit against accounted cost</span>
              <span>Net capacity value</span>
            </div>
            {evaluations.map((e) => {
              const value = e.metrics.net_value.value,
                benefit = e.metrics.time_benefit.value,
                cost = e.metrics.total_cost.value,
                adoption = e.metrics.adoption_pct.value,
                max = Math.max(
                  ...evaluations.flatMap((v) => [
                    v.metrics.time_benefit.value ?? 0,
                    v.metrics.total_cost.value ?? 0,
                  ]),
                  1,
                ),
                share = (n: number) => `${(100 * Math.max(n, 0)) / max}%`,
                covered = Math.min(benefit ?? 0, cost ?? 0);
              return (
                <button
                  key={e.evaluation_id}
                  className="net-chart-row"
                  onClick={() => onOpen(e.pilot_id)}
                >
                  <strong>{pilotContext(bundle, e).name}</strong>
                  <span className="use-meter">
                    <i>
                      <i
                        style={{
                          width: `${Math.min(Math.max(adoption ?? 0, 0), 100)}%`,
                        }}
                      />
                    </i>
                    {percent(adoption)} use
                  </span>
                  <span className="benefit-cost">
                    <span>
                      <span className="bc-track">
                        <i
                          className="covered"
                          style={{ width: share(covered) }}
                        />
                        <i
                          className="gain"
                          style={{ width: share((benefit ?? 0) - covered) }}
                        />
                      </span>
                      <em>{money(benefit)} benefit</em>
                    </span>
                    <span>
                      <span className="bc-track">
                        <i className="cost" style={{ width: share(covered) }} />
                        <i
                          className="loss"
                          style={{ width: share((cost ?? 0) - covered) }}
                        />
                      </span>
                      <em>{money(cost)} cost</em>
                    </span>
                  </span>
                  <b
                    className={
                      value !== null && value < 0 ? "negative" : "positive"
                    }
                  >
                    <Fig>{money(value)}</Fig>
                  </b>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <details className="panel">
        <summary>Financial totals and accounting scope</summary>
        <div className="metric-grid four">
          {(
            [
              "ai_cost",
              "time_benefit",
              "total_cost",
              "productivity_roi_pct",
            ] as const
          ).map((id) => (
            <MetricTile
              key={id}
              id={id}
              metric={summary.metrics[id]}
              onInspect={onInspect}
            />
          ))}
        </div>
        <p>
          ROI = sum of net capacity value ÷ sum of accounted costs, not the mean
          of department ROI. Tool-seat adoption is not unique employee adoption.
          Quality definitions are not pooled.
        </p>
        <p>
          Only monthly, disjoint and explicitly allocated costs belong in a
          complete portfolio. Unconfirmed shared-bill allocation keeps the
          company result Partial. Recoverable cash savings and unpriced quality
          losses are Unknown.
        </p>
      </details>
    </div>
  );
}
export function EvidenceResponsibilities({
  evaluation: e,
  reviews,
  actor,
  onRecord,
  companyName,
  clauses,
}: {
  evaluation: Evaluation;
  reviews: EvidenceReview[];
  actor: { id: string; name: string; role: string };
  onRecord: (
    group: EvidenceReview["group"],
    status: EvidenceReview["status"],
    note: string,
  ) => string | null;
  companyName: string;
  clauses: CharterClause[];
}) {
  const [notes, setNotes] = useState<Record<string, string>>({}),
    [error, setError] = useState("");
  function record(
    group: EvidenceReview["group"],
    status: EvidenceReview["status"],
  ) {
    const problem = onRecord(group, status, notes[group] ?? "");
    setError(problem ?? "");
    if (!problem) setNotes((v) => ({ ...v, [group]: "" }));
  }
  return (
    <section className="panel responsibility-panel">
      <div className="section-heading">
        <div>
          <h2>Evidence responsibilities</h2>
          <p className="small muted">
            Submit, clarify and review each evidence group separately. A review
            keeps its source type and prior history.
          </p>
        </div>
        <Badge>Demo workflow</Badge>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {e.record.review_status === "disputed" && (
        <div className="notice amber">
          <p>
            Evidence is disputed. Its responsible role must submit a
            clarification below, then the designated reviewer confirms that
            group. Other open disputes stay unresolved. Independent quality
            checks still apply.
          </p>
        </div>
      )}
      <div className="evidence-responsibilities">
        {(["time", "quality", "finance"] as const).map((group) => {
          const info = relevantEvidenceReviews(
              reviews,
              e,
              companyName,
              group,
              clauses,
            ),
            last = info.current,
            owner =
              group === "time"
                ? "Operations"
                : group === "quality"
                  ? "Quality"
                  : "Finance",
            reviewer = group === "quality" ? "Quality" : "Finance or CFO";
          const canSubmit = actor.role === owner,
            canReview =
              group === "quality"
                ? actor.role === "Quality"
                : ["Finance", "CFO"].includes(actor.role);
          return (
            <div className="evidence-role-card" key={group}>
              <h3>
                {group === "time"
                  ? "Time and correction effort"
                  : group === "quality"
                    ? "Independent QA sample"
                    : "Monthly cost and allocation"}
              </h3>
              <p className="small muted">
                Provided by {owner} · reviewed by {reviewer}
              </p>
              <Badge
                tone={
                  info.openDisputes.length
                    ? "red"
                    : info.currentStatus === "confirmed"
                      ? "green"
                      : info.currentStatus === "submitted"
                        ? "blue"
                        : "neutral"
                }
              >
                {info.openDisputes.length
                  ? info.canConfirm
                    ? "Clarification awaiting review"
                    : "Needs clarification"
                  : info.currentStatus === "confirmed"
                    ? "Locally reviewed"
                    : info.currentStatus === "submitted"
                      ? "Submitted for review"
                      : "Not yet submitted"}
              </Badge>
              {last && (
                <p>
                  {last.actor.name} · {last.actor.role}
                  <br />
                  {dateTime(last.created_at)}
                  <br />
                  {last.note}
                </p>
              )}
              {info.openDisputes.map((d) => (
                <p className="dispute-note" key={d.id}>
                  <strong>Open concern · {d.actor.name}:</strong> {d.note}
                </p>
              ))}
              <label className="field">
                {group === "time"
                  ? "Time"
                  : group === "quality"
                    ? "Quality"
                    : "Finance"}{" "}
                evidence note
                <textarea
                  aria-label={group + " evidence note"}
                  rows={2}
                  value={notes[group] ?? ""}
                  onChange={(ev) =>
                    setNotes((v) => ({ ...v, [group]: ev.target.value }))
                  }
                  placeholder={
                    info.openDisputes.length
                      ? "Describe the clarification and its source."
                      : "Describe the evidence or review."
                  }
                  maxLength={1000}
                />
              </label>
              <div className="row wrap">
                <button
                  className="text-button"
                  disabled={!canSubmit || !notes[group]?.trim()}
                  onClick={() => record(group, "submitted")}
                >
                  {info.openDisputes.length
                    ? "Submit clarification"
                    : "Submit evidence"}
                </button>
                <button
                  className="text-button"
                  disabled={
                    !canReview || !info.canConfirm || !notes[group]?.trim()
                  }
                  onClick={() => record(group, "confirmed")}
                >
                  Confirm review
                </button>
                <button
                  className="text-button"
                  disabled={!notes[group]?.trim()}
                  onClick={() => record(group, "disputed")}
                >
                  Request evidence
                </button>
              </div>
              <small className="muted">
                Switch to {owner} to submit. {reviewer} can confirm a submitted
                group. These are demo responsibilities, not secure access
                controls.
              </small>
            </div>
          );
        })}
      </div>
      <details>
        <summary>Submission and review history</summary>
        {reviews
          .filter(
            (r) =>
              r.company_name === companyName &&
              r.pilot_id === e.pilot_id &&
              r.month === e.month,
          )
          .slice()
          .reverse()
          .map((r) => (
            <div className="activity-item" key={r.id}>
              <CheckCircle2 size={15} />
              <p>
                <strong>{r.actor.name}</strong> {r.status} {r.group} evidence ·{" "}
                {dateTime(r.created_at)}
                <small>{r.note}</small>
                <small>Original evidence version: {r.evaluation_id}</small>
              </p>
            </div>
          ))}
      </details>
    </section>
  );
}
export function PilotReview({
  bundle,
  evaluation: e,
  clauses,
  onInspect,
  onState,
  onScenario,
  onReport,
  onBack,
  role,
  onRole,
  children,
}: {
  bundle: Bundle;
  evaluation: Evaluation;
  clauses: CharterClause[];
  onInspect: (id: MetricId) => void;
  onState: (key: keyof Evaluation["states"]) => void;
  onScenario: (minutes: number) => void;
  onReport: () => void;
  onBack: () => void;
  role: string;
  onRole: (role: string) => void;
  children: React.ReactNode;
}) {
  const c = pilotContext(bundle, e),
    p = decisionPlan(e);
  return (
    <div className="stack pilot-review">
      <div className="page-title">
        <div>
          <div className="department-title-line">
            <button
              className="icon-button"
              aria-label="Back to investment review"
              onClick={onBack}
            >
              <ArrowLeft size={18} />
            </button>
            <h1>{c.name}</h1>
          </div>
          <p>
            {c.tool?.name} · {c.pilot?.name}
          </p>
        </div>
        <button className="button secondary" onClick={onReport}>
          <FileText size={16} />
          Prepare department brief
        </button>
      </div>
      <div className="decision-statement">
        <div>
          <h2>{p.title}</h2>
          <p>{typo(p.why)}</p>
        </div>
        <Badge tone={tone(e.recommendation)}>
          {e.recommendation} · human review
        </Badge>
      </div>
      <div className="explanation-grid">
        <div className="explanation-value">
          <MoneyBridge evaluation={e} onInspect={onInspect} />
          <ReworkBasis evaluation={e} />
        </div>
        <DecisionGates evaluation={e} clauses={clauses} onInspect={onInspect} />
      </div>
      <ScenarioExplorer evaluation={e} onChange={onScenario} />
      <div
        className="role-tabs no-print"
        role="tablist"
        aria-label="Evidence lens"
      >
        {["CFO / Finance", "Operations", "Quality & Compliance"].map((r) => (
          <button
            role="tab"
            aria-selected={role === r}
            key={r}
            className={r === role ? "active" : ""}
            onClick={() => onRole(r)}
          >
            {r}
          </button>
        ))}
      </div>
      <div className="metric-grid four">
        {(role === "Operations"
          ? [
              "execution_hours_saved",
              "review_hours_change",
              "rework_hours_change",
              "net_hours",
            ]
          : role === "Quality & Compliance"
            ? [
                "baseline_error_rate_pct",
                "current_error_rate_pct",
                "error_change_pp",
                "error_relative_change_pct",
              ]
            : [
                "time_benefit",
                "total_cost",
                "net_value",
                "productivity_roi_pct",
              ]
        ).map((id) => (
          <MetricTile
            key={id}
            id={id as MetricId}
            metric={e.metrics[id as MetricId]}
            onInspect={onInspect}
          />
        ))}
      </div>
      {role === "Quality & Compliance" && (
        <section className="panel">
          <h2>Quality comparison basis</h2>
          <p>
            Baseline: {e.record.baseline_errors ?? "Unknown"} /{" "}
            {e.record.baseline_checked ?? "Unknown"} checked tasks. Current:{" "}
            {e.record.current_errors ?? "Unknown"} /{" "}
            {e.record.current_checked ?? "Unknown"} checked tasks. Confirmed
            critical errors: {e.record.critical_errors ?? "Unknown"}.
          </p>
          <p>
            Definition: {e.record.quality_definition_id ?? "Not provided"}.
            Samples comparable:{" "}
            {e.record.quality_comparable === null
              ? "Unknown"
              : e.record.quality_comparable
                ? "Yes"
                : "No"}
            .
          </p>
          <p className="small muted">
            QA uses distinct checked tasks, separate from correction tasks.
            Reopened tickets are not automatically errors or AI-caused; repeated
            edits are counted once per corrected task.
          </p>
        </section>
      )}
      {role === "Operations" && (
        <section className="panel">
          <h2>Time measurement basis</h2>
          <p>
            {e.record.time_comparability_note ??
              "A comparable timing basis has not been documented."}
          </p>
          <p>
            Timing samples: baseline{" "}
            {e.record.time_sample_sizes?.baseline ?? "Unknown"}, current{" "}
            {e.record.time_sample_sizes?.current ?? "Unknown"}. Execution
            savings exclude review and rework. Open-to-close elapsed time is not
            hands-on labour.
          </p>
        </section>
      )}
      <div className="state-grid">
        {(["finance", "adoption", "quality", "evidence"] as const).map(
          (key) => (
            <StateCard
              key={key}
              name={key[0].toUpperCase() + key.slice(1)}
              state={e.states[key]}
              onClick={() => onState(key)}
            />
          ),
        )}
      </div>
      {children}
    </div>
  );
}
export function CostReview({
  bundle,
  evaluation: e,
  onInspect,
  onScenario,
  onSave,
  onClauses,
  clauses,
}: {
  bundle: Bundle;
  evaluation: Evaluation;
  onInspect: (id: MetricId) => void;
  onScenario: (minutes: number) => void;
  onSave: (record: Evaluation["record"]) => void;
  onClauses: (clauses: CharterClause[]) => void;
  clauses: CharterClause[];
}) {
  return (
    <div className="stack">
      <div className="page-title">
        <div>
          <h1>Costs and assumptions</h1>
          <p>
            {pilotContext(bundle, e).name} · explain the result, then test its
            boundary.
          </p>
        </div>
      </div>
      <MoneyBridge evaluation={e} onInspect={onInspect} />
      <DecisionGates evaluation={e} clauses={clauses} onInspect={onInspect} />
      <ScenarioExplorer evaluation={e} onChange={onScenario} />
      <ReworkBasis evaluation={e} />
      <div className="comparison-grid">
        <section className="panel">
          <h2>Monthly cost reconciliation</h2>
          <dl className="cost-list">
            {[
              ["Subscription", e.record.subscription_gbp],
              ["API usage", e.record.api_gbp],
              ["Other AI", e.record.other_ai_gbp],
              [
                "Setup / training allocated to this month",
                e.record.setup_training_allocated_gbp,
              ],
              ["AI spend subtotal", e.metrics.ai_cost.value],
              ["Additional labour valuation", e.metrics.labour_cost.value],
              ["Total accounted cost", e.metrics.total_cost.value],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt>{label}</dt>
                <dd>{money(value as number | null)}</dd>
              </div>
            ))}
          </dl>
          <p className="small muted">
            Monthly allocations supplied by Finance. A one-off setup total is
            not added again. Additional labour is valued time, not an additional
            vendor invoice.
          </p>
        </section>
        <section className="panel">
          <h2>Capacity and seat context</h2>
          <dl className="cost-list">
            <div>
              <dt>Net capacity released</dt>
              <dd>{number(e.metrics.net_hours.value)} h</dd>
            </div>
            <div>
              <dt>Inactive licensed seats</dt>
              <dd>{number(e.metrics.idle_seats.value, 0)}</dd>
            </div>
            <div>
              <dt>Allocated idle subscription</dt>
              <dd>{money(e.metrics.idle_subscription_cost.value)}</dd>
            </div>
            <div>
              <dt>Recoverable cash savings</dt>
              <dd>Unknown</dd>
            </div>
            <div>
              <dt>AI spend per positive net hour</dt>
              <dd>{money(e.metrics.cost_per_net_hour.value)}</dd>
            </div>
            <div>
              <dt>Payback</dt>
              <dd>Not calculated</dd>
            </div>
          </dl>
          <p className="small muted">
            Idle allocation is included in subscription, never added again.
            Fixed contracts can prevent any current saving. Check actual demand,
            redistribution and renewal terms. Revenue and unpriced non-labour
            quality losses are excluded.
          </p>
        </section>
      </div>
      <InputsEditor
        key={e.fingerprint}
        bundle={bundle}
        record={e.record}
        onSave={onSave}
      />
      <CharterEditor
        key={e.rules_version + e.pilot_id}
        clauses={clauses}
        onSave={onClauses}
      />
    </div>
  );
}
