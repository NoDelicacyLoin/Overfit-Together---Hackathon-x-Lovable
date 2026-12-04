/*
  Design C only: the top of the investment review, laid out as three questions over one ledger.
  What did AI cost, what did it give back, is it paying back. Each department sits on the same
  line in all three panels, so a row can be read across.

  Display only: every figure comes from the portfolio summary and the evaluations.
*/
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import type {
  Bundle,
  Evaluation,
  MetricId,
  PortfolioSummary,
} from "../../shared/domain";
import { decisionPlan, pilotContext } from "../../shared/domain/product";
import { money, percent } from "../../shared/format";
import { Fig, typo } from "./display";

/** A department keeps one colour wherever it is drawn. Past three, departments share the neutral slot. */
export function departmentSlot(evaluations: Evaluation[], e: Evaluation) {
  const i = evaluations.findIndex((x) => x.pilot_id === e.pilot_id);
  return i >= 0 && i < 3 ? i + 1 : 0;
}

type Part = { key: string; name: string; slot: number; value: number | null };

function ShareBar({
  parts,
  scale,
  label,
}: {
  parts: Part[];
  scale: number;
  label: string;
}) {
  return (
    <div className="share-bar" role="img" aria-label={label}>
      {parts
        .filter((p) => (p.value ?? 0) > 0)
        .map((p) => (
          <i
            key={p.key}
            className={"s" + p.slot}
            style={{ width: `${(100 * (p.value ?? 0)) / scale}%` }}
            title={`${p.name}: ${money(p.value)}`}
          />
        ))}
    </div>
  );
}

function Rows({
  parts,
  render,
}: {
  parts: Part[];
  render: (p: Part) => ReactNode;
}) {
  return (
    <ul className="answer-rows">
      {parts.map((p) => (
        <li key={p.key}>
          <i className={"dept-dot s" + p.slot} aria-hidden="true" />
          <span>{p.name}</span>
          {render(p)}
        </li>
      ))}
    </ul>
  );
}

export function AnswerBoard({
  bundle,
  evaluations,
  ranked,
  summary,
  partial,
  onOpen,
  onPolicy,
  onInspect,
}: {
  bundle: Bundle;
  evaluations: Evaluation[];
  ranked: Evaluation[];
  summary: PortfolioSummary;
  partial: boolean;
  onOpen: (id: string) => void;
  onPolicy: (id: string) => void;
  onInspect: (id: MetricId) => void;
}) {
  const cost = summary.metrics.total_cost.value,
    benefit = summary.metrics.time_benefit.value,
    net = summary.metrics.net_value.value,
    roi = summary.metrics.productivity_roi_pct.value,
    aiSpend = summary.metrics.ai_cost.value,
    labour =
      !partial && cost !== null && aiSpend !== null ? cost - aiSpend : null,
    scale = Math.max(cost ?? 0, benefit ?? 0, 1);
  const rows = (pick: (e: Evaluation) => number | null): Part[] =>
    ranked.map((e) => ({
      key: e.evaluation_id,
      name: pilotContext(bundle, e).name,
      slot: departmentSlot(evaluations, e),
      value: pick(e),
    }));
  const costs = rows((e) => e.metrics.total_cost.value),
    benefits = rows((e) => e.metrics.time_benefit.value),
    nets = rows((e) => e.metrics.net_value.value);
  const first = ranked[0],
    plan = first ? decisionPlan(first) : null;

  return (
    <section className="answer-board" aria-label="Portfolio answers">
      {first && plan && (
        <button
          className="decide-first"
          onClick={() =>
            plan.action === "Review company policy"
              ? onPolicy(first.pilot_id)
              : onOpen(first.pilot_id)
          }
        >
          <span>Decide first</span>
          <strong>
            <i
              className={"dept-dot s" + departmentSlot(evaluations, first)}
              aria-hidden="true"
            />
            {pilotContext(bundle, first).name}: {plan.title}
          </strong>
          <em>
            {plan.action}
            <ArrowUpRight size={15} />
          </em>
        </button>
      )}
      <div className="answers">
        <article className="answer">
          <h2>What did AI cost?</h2>
          <p className="answer-figure">
            <Fig>{money(cost)}</Fig>
          </p>
          <p className="answer-basis">
            Total accounted cost this month
            {labour !== null &&
              `: ${money(aiSpend)} AI tool spend and ${money(labour)} additional labour valuation`}
            .{" "}
            <button
              className="text-button"
              onClick={() => onInspect("total_cost")}
            >
              How this is worked out
            </button>
          </p>
          <ShareBar
            parts={costs}
            scale={scale}
            label="Total accounted cost by department"
          />
          <Rows
            parts={costs}
            render={(p) => (
              <b>
                <Fig>{money(p.value)}</Fig>
              </b>
            )}
          />
        </article>
        <article className="answer">
          <h2>What did it give back?</h2>
          <p className="answer-figure">
            <Fig>{money(benefit)}</Fig>
          </p>
          <p className="answer-basis">
            Estimated time benefit this month. Capacity, not cash savings.{" "}
            <button
              className="text-button"
              onClick={() => onInspect("time_benefit")}
            >
              How this is worked out
            </button>
          </p>
          <ShareBar
            parts={benefits}
            scale={scale}
            label="Time benefit by department, on the same scale as cost"
          />
          <Rows
            parts={benefits}
            render={(p) => (
              <b>
                <Fig>{money(p.value)}</Fig>
              </b>
            )}
          />
        </article>
        <article className="answer">
          <h2>Is it paying back?</h2>
          <p
            className={
              "answer-figure " + ((net ?? 0) < 0 ? "negative" : "positive")
            }
          >
            <Fig>{money(net)}</Fig>
            {roi !== null && <small>{typo(percent(roi))} ROI</small>}
          </p>
          <p className="answer-basis">
            Estimated net capacity value this month.{" "}
            <button
              className="text-button"
              onClick={() => onInspect("net_value")}
            >
              How this is worked out
            </button>
          </p>
          <div className="answer-sum">
            {!partial && benefit !== null && cost !== null && net !== null && (
              <>
                <span>
                  {typo(`${money(benefit)} − ${money(cost)} = ${money(net)}`)}
                </span>
                {roi !== null && (
                  <span>
                    {typo(`${money(net)} ÷ ${money(cost)} = ${percent(roi)}`)}
                  </span>
                )}
              </>
            )}
          </div>
          <Rows
            parts={nets}
            render={(p) => (
              <b className={(p.value ?? 0) < 0 ? "negative" : "positive"}>
                <Fig>{money(p.value)}</Fig>
              </b>
            )}
          />
        </article>
      </div>
      <p className="answer-foot">
        {summary.total_records}/{summary.expected_records} monthly records
        available.{" "}
        {partial
          ? "Partial evidence or allocation."
          : summary.scenario_based
            ? "Assumptions need validation."
            : "Inputs still require review."}
      </p>
    </section>
  );
}
