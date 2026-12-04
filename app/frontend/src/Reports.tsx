import { FileText, Download, Printer, ArrowUpRight } from "lucide-react";
import type { Brief } from "./api/brief";
import { buildBriefPayload, templateSections } from "./api/brief";
import type {
  Bundle,
  CharterClause,
  Evaluation,
  MetricId,
  PortfolioSummary,
} from "../../shared/domain";
import { aggregateEvaluations } from "../../shared/domain";
import type { PortfolioReport } from "../../shared/domain/product";
import { decisionPlan, pilotContext, clauseNames } from "../../shared/domain/product";
import { money, percent, dateTime } from "../../shared/format";
import { Fig } from "./display";
import { metricNames, Badge } from "./ui";
import { MoneyBridge } from "./DecisionExplanation";
import { download } from "./state";

export function briefModeLabel(brief: Brief) {
  return brief.mode === "template"
    ? brief.reason?.startsWith("Template mode selected")
      ? "Offline template"
      : "Template fallback"
    : brief.mode === "cached"
      ? "Cached AI brief"
      : "Live AI brief";
}
export function HumanReview({
  actor,
  stale,
  onReview,
}: {
  actor: { name: string; role: string };
  stale: boolean;
  onReview: (status: string, note: string) => void;
}) {
  return (
    <section className="panel human-review no-print">
      <h2>Record your review of this analysis</h2>
      <p>
        Reviewer:{" "}
        <strong>
          {actor.name} · {actor.role}
        </strong>{" "}
        <Badge>Demo persona</Badge>
      </p>
      <p className="small muted">
        Accepting the analysis is separate from approving expansion or
        completing a follow-up. No subscription or budget action is executed.
      </p>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          const form = ev.currentTarget;
          const status =
            (ev.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ??
            "Accepted";
          onReview(status, String(new FormData(form).get("note") ?? ""));
          form.reset();
        }}
      >
        <label className="field">
          Review note
          <input name="note" aria-label="Review note" maxLength={500} />
        </label>
        <div className="row wrap">
          <button
            className="button primary"
            disabled={stale}
            type="submit"
            value="Accepted"
          >
            Accept analysis
          </button>
          <button
            className="button secondary"
            disabled={stale}
            type="submit"
            value="Needs investigation"
          >
            Needs investigation
          </button>
        </div>
        {stale && (
          <p className="error">
            Regenerate the report before reviewing the current evidence.
          </p>
        )}
      </form>
    </section>
  );
}
export function DepartmentReport({
  bundle,
  evaluation: e,
  clauses,
  brief,
  stale,
  actor,
  onInspect,
  onPrint,
  textExport,
  recordedReviews = [],
  followUps = [],
  children,
}: {
  bundle: Bundle;
  evaluation: Evaluation;
  clauses: CharterClause[];
  brief: Brief;
  stale: boolean;
  actor: { name: string; role: string };
  onInspect: (metric?: MetricId, clause?: string) => void;
  onPrint: () => void;
  textExport: () => void;
  recordedReviews?: string[];
  followUps?: string[];
  children?: React.ReactNode;
}) {
  const context = pilotContext(bundle, e),
    plan = decisionPlan(e),
    base = templateSections(buildBriefPayload(e, clauses));
  const facts = brief.sections.map((s, i) =>
    s.text.startsWith(base[i].text) ? base[i].text : s.text,
  );
  const commentary = brief.sections
    .slice(0, 2)
    .map((s, i) =>
      s.text.startsWith(base[i].text)
        ? s.text.slice(base[i].text.length).trim()
        : "",
    )
    .filter(Boolean);
  return (
    <>
      <article className={"memo-paper " + (stale ? "stale" : "")}>
        <header className="memo-head">
          <div>
            <span className="report-brand">Clarity · investment review</span>
            <h2>Department decision brief</h2>
            <p>
              {bundle.company_name} / {context.name} / {e.month} · GBP per month
            </p>
            <p className="small">
              Prepared by {actor.name} · {actor.role} ·{" "}
              {dateTime(brief.created_at)}
            </p>
          </div>
          <Badge
            tone={
              stale ? "amber" : brief.mode === "template" ? "neutral" : "blue"
            }
          >
            {stale ? "Stale brief" : briefModeLabel(brief)}
          </Badge>
        </header>
        {stale && (
          <div className="notice amber" role="alert">
            This report preserves earlier evidence. Inputs or policy changed;
            regenerate before current review. Citations below remain bound to
            this report.
          </div>
        )}
        <div className="report-takeaway">
          <h3>{plan.title}</h3>
          <p>{plan.why}</p>
          <p>
            <strong>Next evidence:</strong> {plan.evidence}
          </p>
        </div>
        <MoneyBridge evaluation={e} onInspect={(id) => onInspect(id)} compact />
        {brief.sections.map((section, i) => (
          <section className="memo-section" key={section.title}>
            <h3>{section.title}</h3>
            <p>{facts[i]}</p>
            <div className="citation-row no-print">
              {(i === 0
                ? ["net_value", "current_error_rate_pct", "adoption_pct"]
                : i === 1
                  ? [
                      "total_cost",
                      ...(e.scenarios ? ["minutes_break_even"] : []),
                    ]
                  : ["error_change_pp", "net_value"]
              ).map((id) => (
                <button key={id} onClick={() => onInspect(id as MetricId)}>
                  {metricNames[id as MetricId]}
                  <ArrowUpRight size={13} />
                </button>
              ))}
              {i === 0 &&
                clauses
                  .filter((c) =>
                    ["max_error_rate_pct", "max_error_increase_pp"].includes(
                      c.rule_key,
                    ),
                  )
                  .map((c) => (
                    <button
                      key={c.clause_id}
                      onClick={() => onInspect(undefined, c.clause_id)}
                    >
                      {clauseNames[c.rule_key]}
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
            </div>
          </section>
        ))}
        <section className="ai-contribution">
          <h3>
            {brief.measurement_plan
              ? "Calculated facts and practical evidence plan"
              : brief.mode === "template"
                ? "Offline explanation"
                : "Earlier AI commentary"}
          </h3>
          {brief.measurement_plan ? (
            <p>
              The financial facts and policy checks above are calculated
              locally.{" "}
              {brief.measurement_plan.origin === "model"
                ? "The AI-proposed evidence plan below supplies practical collection methods, owner questions and measurement cautions. Review it before use."
                : "The local guidance below provides practical collection methods and questions without an external request."}
            </p>
          ) : commentary.length ? (
            commentary.map((c, i) => <p key={i}>{c}</p>)
          ) : (
            <p>
              No separately attributable model commentary was saved for this
              earlier report.
            </p>
          )}
        </section>
        <section className="report-responsibility">
          <h3>Human review and linked follow-up</h3>
          {recordedReviews.length ? (
            recordedReviews.map((text, i) => <p key={i}>{text}</p>)
          ) : (
            <p>No human review recorded for this report.</p>
          )}
          {followUps.length ? (
            followUps.map((text, i) => <p key={i}>{text}</p>)
          ) : (
            <p>No follow-up linked to this evidence yet.</p>
          )}
        </section>
        <footer className="memo-footer">
          <strong>
            {e.states.evidence.label} · estimated capacity, not realised cash or
            causal ROI.
          </strong>
          <p>
            Revenue and unpriced non-labour quality losses are excluded. QA
            remains independent of the financial estimate. Local demo identities
            are not authenticated approvals.
          </p>
          <p>
            Evaluation reference: {e.evaluation_id}. Evidence period: {e.month}.
            Formula {e.formula_version}; policy {e.rules_version}.
          </p>
        </footer>
        <details className="no-print report-audit">
          <summary>Advanced calculation, source and generation audit</summary>
          <p>{brief.reason}</p>
          {brief.sections.map((s) => (
            <div key={s.title}>
              <h4>{s.title}</h4>
              <p>{s.text}</p>
              <p>Metric references: {s.metric_ids.join(", ")}</p>
              <p>Policy references: {s.clause_ids.join(", ")}</p>
            </div>
          ))}
          <p>
            Request {brief.request_id}; prompt {brief.prompt_version};
            fingerprint {brief.fingerprint}
          </p>
        </details>
      </article>
      <div className="row wrap no-print">
        <button className="button secondary" onClick={textExport}>
          <Download size={16} />
          Download text
        </button>
        <button className="button secondary" onClick={onPrint}>
          <Printer size={16} />
          Print brief
        </button>
        <button
          className="button secondary"
          onClick={() =>
            download(
              "department-evaluation.json",
              JSON.stringify(
                {
                  company: bundle.company_name,
                  department: context.name,
                  evaluation: e,
                  clauses,
                  brief,
                  stale,
                },
                null,
                2,
              ),
              "application/json",
            )
          }
        >
          Export evaluation
        </button>
      </div>
      {children}
    </>
  );
}
export function PortfolioReportView({
  bundle,
  evaluations,
  summary,
  missing,
  partial,
  report,
  reportEvaluations,
  stale,
  actor,
  onGenerate,
  onOpen,
  onPrint,
  onInspect,
  recordedReviews = [],
  followUps = [],
  children,
}: {
  bundle: Bundle;
  evaluations: Evaluation[];
  summary: PortfolioSummary;
  missing: string[];
  partial: boolean;
  report?: PortfolioReport;
  reportEvaluations: Evaluation[];
  stale: boolean;
  actor: { name: string; role: string };
  onGenerate: () => void;
  onOpen: (id: string) => void;
  onPrint: () => void;
  onInspect: (evaluation: string, metric: MetricId) => void;
  recordedReviews?: string[];
  followUps?: string[];
  children?: React.ReactNode;
}) {
  const entries = report ? reportEvaluations : evaluations;
  const reportBundle = report?.bundle ?? bundle;
  const reportQualityCount = entries.filter(
    (e) => e.states.quality.status === "warning",
  ).length;
  const savedSummary = aggregateEvaluations(entries, {
    month: report?.month ?? summary.month ?? undefined,
    expected_pilot_ids: reportBundle.pilots
      .filter(
        (p) =>
          p.start_date.slice(0, 7) <= (report?.month ?? summary.month ?? ""),
      )
      .map((p) => p.pilot_id),
  });
  const financialScope = `${savedSummary.complete_records}/${savedSummary.expected_records} investments with calculable finance`;
  const toText = () =>
    `Clarity — portfolio investment review\n${reportBundle.company_name} / ${report?.month ?? summary.month} / All departments\nPrepared by ${report?.prepared_by.name ?? actor.name}; ${dateTime(report?.created_at)}\n${stale ? "STALE: earlier evidence\n" : ""}${report?.partial ? "Partial portfolio — known financial subset" : "Portfolio estimate"}\nFinancial scope: ${financialScope}.\n${report?.partial ? "Known financial subset: " : ""}Net capacity value ${money(savedSummary.metrics.net_value.value)}; accounted cost ${money(savedSummary.metrics.total_cost.value)}; productivity ROI ${percent(savedSummary.metrics.productivity_roi_pct.value)}.\n${entries.map((e) => `${pilotContext(reportBundle, e).name}: ${money(e.metrics.net_value.value)} net capacity value; ${percent(e.metrics.adoption_pct.value)} adoption; quality ${e.states.quality.label}\n${decisionPlan(e).why}\nNext evidence: ${decisionPlan(e).evidence}\nEvaluation: ${e.evaluation_id}`).join("\n\n")}\nEstimated capacity is not cash savings or causal ROI. Human review required.\nHuman reviews: ${recordedReviews.join(" | ") || "Not reviewed"}\nFollow-up: ${followUps.join(" | ") || "Not assigned"}\n`;
  return (
    <div className="stack memo-view">
      <div className="page-title no-print">
        <div>
          <h1>Portfolio decision report</h1>
          <p>
            {bundle.company_name} / {summary.month} / All departments ·{" "}
            {evaluations.length} supplied pilot records
          </p>
        </div>
        <button className="button primary" onClick={onGenerate}>
          <FileText size={16} />
          {report ? "Regenerate portfolio report" : "Generate portfolio report"}
        </button>
      </div>
      <p className="small muted no-print">
        Company scope stays selected. This local report connects department
        decisions; optional AI commentary belongs to a chosen department brief.
      </p>
      {report ? (
        <>
          <article className="memo-paper">
            <header className="memo-head">
              <div>
                <span className="report-brand">
                  Clarity · investment review
                </span>
                <h2>{reportBundle.company_name}</h2>
                <p>
                  Portfolio decision report / {report.month} / All departments
                </p>
                <p className="small">
                  Prepared by {report.prepared_by.name} ·{" "}
                  {report.prepared_by.role} · {dateTime(report.created_at)}
                </p>
              </div>
              <Badge tone={stale || report.partial ? "amber" : "blue"}>
                {stale
                  ? "Stale report"
                  : report.partial
                    ? "Partial portfolio"
                    : "Local portfolio report"}
              </Badge>
            </header>
            {stale && (
              <div className="notice amber" role="alert">
                Current inputs, assumptions or policies differ. This report
                preserves its earlier department evidence; regenerate before
                review.
              </div>
            )}
            <div className="report-takeaway">
              <h3>
                {reportQualityCount} known quality exceptions in this saved
                report
              </h3>
              <p>
                {report.partial
                  ? `Financial totals cover ${financialScope}. `
                  : "The saved report covers the registered scope. "}
                Capacity valuation does not establish realised cash savings.
                There is no combined quality score.
              </p>
              {report.missing_pilots.length > 0 && (
                <p>
                  Missing monthly records: {report.missing_pilots.join(", ")}.
                </p>
              )}
            </div>
            <div className="review-summary report-summary">
              <div>
                <span>
                  {report.partial
                    ? "Known financial subset value"
                    : "Estimated net capacity value"}
                </span>
                <strong>
                  <Fig>{money(savedSummary.metrics.net_value.value)}</Fig>
                </strong>
              </div>
              <div>
                <span>
                  {report.partial
                    ? "Accounted cost of subset"
                    : "Total accounted cost"}
                </span>
                <strong>
                  <Fig>{money(savedSummary.metrics.total_cost.value)}</Fig>
                </strong>
              </div>
              <div>
                <span>
                  {report.partial
                    ? `ROI of financial subset · ${savedSummary.complete_records}/${savedSummary.expected_records}`
                    : "Productivity ROI"}
                </span>
                <strong>
                  <Fig>
                    {percent(savedSummary.metrics.productivity_roi_pct.value)}
                  </Fig>
                </strong>
              </div>
              <div>
                <span>Financial coverage</span>
                <strong>
                  {savedSummary.complete_records}/
                  {savedSummary.expected_records} complete
                </strong>
                <small>
                  {report.partial
                    ? "Partial: only covered financial subset"
                    : "Scenario conditions apply"}
                </small>
              </div>
            </div>
            <div className="portfolio-report-entries">
              {entries.map((e) => {
                const p = decisionPlan(e);
                return (
                  <section key={e.evaluation_id}>
                    <div className="row between wrap">
                      <h3>{pilotContext(reportBundle, e).name}</h3>
                      <button
                        className="inline-value no-print"
                        onClick={() => onInspect(e.evaluation_id, "net_value")}
                      >
                        <Fig>{money(e.metrics.net_value.value)}</Fig>
                      </button>
                      <strong className="print-only">
                        <Fig>{money(e.metrics.net_value.value)}</Fig>
                      </strong>
                    </div>
                    <p>
                      <strong>{p.title}.</strong> {p.why}
                    </p>
                    <p>
                      Adoption {percent(e.metrics.adoption_pct.value)}; quality{" "}
                      {e.states.quality.label}; evidence{" "}
                      {e.states.evidence.label}.{" "}
                      {e.scenario_minutes !== null
                        ? `Correction assumption ${e.scenario_minutes} min/task; range ${e.scenarios?.low.minutes}–${e.scenarios?.high.minutes} min.`
                        : ""}
                    </p>
                    <p>
                      <strong>Next evidence · {p.owner}:</strong> {p.evidence}
                    </p>
                    <div className="citation-row no-print">
                      <button
                        onClick={() =>
                          onInspect(e.evaluation_id, "current_error_rate_pct")
                        }
                      >
                        Quality sample
                      </button>
                      <button onClick={() => onOpen(e.pilot_id)}>
                        Open department brief
                        <ArrowUpRight size={13} />
                      </button>
                    </div>
                    <small>Evaluation {e.evaluation_id}</small>
                  </section>
                );
              })}
            </div>
            <section className="report-responsibility">
              <h3>Human review and follow-up</h3>
              {recordedReviews.length ? (
                recordedReviews.map((text, i) => <p key={i}>{text}</p>)
              ) : (
                <p>No human review recorded for this report.</p>
              )}
              {followUps.map((text, i) => (
                <p key={i}>{text}</p>
              ))}
            </section>
            <footer className="memo-footer">
              <strong>
                Code prepares the facts and policy checks. People own the
                investment decision.
              </strong>
              <p>
                Local template report. No external model request. Estimates
                exclude revenue and unpriced non-labour quality losses; sources
                and coverage require review.{" "}
                {report.partial
                  ? "Cost allocation or data coverage is incomplete."
                  : ""}
              </p>
              <p>Report {report.id}</p>
            </footer>
          </article>
          <div className="row wrap no-print">
            <button
              className="button secondary"
              onClick={() =>
                download("portfolio-investment-review.txt", toText())
              }
            >
              <Download size={16} />
              Download portfolio text
            </button>
            <button className="button secondary" onClick={onPrint}>
              <Printer size={16} />
              Print portfolio report
            </button>
          </div>
          {children}
        </>
      ) : (
        <div className="panel empty">
          <FileText size={36} />
          <h2>Prepare one review across the company</h2>
          <p>
            {money(summary.metrics.net_value.value)} current estimated net
            capacity value; {partial ? "Partial scope" : "all supplied records"}
            . {missing.length ? "Missing: " + missing.join(", ") : ""} Generate
            to save an immutable set of department references.
          </p>
        </div>
      )}
    </div>
  );
}
