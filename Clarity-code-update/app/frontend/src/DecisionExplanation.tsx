import { ArrowUpRight, AlertTriangle } from "lucide-react";
import type { CharterClause, Evaluation, MetricId } from "../../shared/domain";
import { valueBridge } from "../../shared/domain";
import { money, number, percent } from "../../shared/format";
import { qualityGate } from "../../shared/domain/product";
import { Fig } from "./display";

/** Actual value against its configured limit, on one scale. Decorative: the figures are in the text. */
function GateMeter({
  value,
  limit,
}: {
  value: number | null;
  limit: number | null;
}) {
  if (value === null || limit === null || limit <= 0) return null;
  const scale = Math.max(value, limit) * 1.25;
  return (
    <span
      className={"gate-meter " + (value > limit ? "over" : "")}
      aria-hidden="true"
    >
      <i style={{ width: `${(100 * Math.max(value, 0)) / scale}%` }} />
      <b style={{ left: `${(100 * limit) / scale}%` }} />
    </span>
  );
}

export function MoneyBridge({
  evaluation: e,
  onInspect,
  compact = false,
}: {
  evaluation: Evaluation;
  onInspect?: (id: MetricId) => void;
  compact?: boolean;
}) {
  const parts = valueBridge(e),
    net = e.metrics.net_value.value;
  const spans: (readonly [number, number] | null)[] = [];
  for (let i = 0, running: number | null = 0; i < parts.length; i++) {
    const value = parts[i].value;
    if (running === null || value === null) {
      running = null;
      spans.push(null);
    } else {
      spans.push([
        Math.min(running, running + value),
        Math.max(running, running + value),
      ]);
      running += value;
    }
  }
  const points = [0, net ?? 0, ...spans.flatMap((span) => span ?? [])],
    low = Math.min(...points),
    range = Math.max(...points) - low || 1,
    at = (value: number) => `${(100 * (value - low)) / range}%`,
    bar = (span: readonly [number, number] | null) => (
      <span className="bridge-bar" aria-hidden="true">
        <b style={{ left: at(0) }} />
        {span && span[1] > span[0] && (
          <i
            style={{
              left: at(span[0]),
              width: `${(100 * (span[1] - span[0])) / range}%`,
            }}
          />
        )}
      </span>
    );
  return (
    <section
      className={"money-bridge " + (compact ? "compact" : "")}
      aria-label="How net capacity value is calculated"
    >
      <div className="section-heading">
        <h2>Where the value goes</h2>
        <span>
          GBP / month · time valued at {money(e.record.labour_rate_gbp)}/h
        </span>
      </div>
      <div className="bridge-parts">
        {parts.map((part, i) => (
          <button
            key={part.id}
            className={
              "bridge-part " +
              (part.value === null
                ? "unknown"
                : part.value < 0
                  ? "deduction"
                  : "benefit")
            }
            onClick={() => onInspect?.(part.id)}
            disabled={!onInspect}
          >
            <span>
              {part.label}
              {onInspect && <ArrowUpRight size={13} />}
            </span>
            {bar(spans[i])}
            <strong>
              <Fig>
                {part.value === null
                  ? "Unknown"
                  : (i > 0 && part.value >= 0 ? "+" : "") + money(part.value)}
              </Fig>
            </strong>
            <small>
              {part.hours === null
                ? part.id === "ai_cost"
                  ? "Monthly, allocated tool costs"
                  : "Hours or valuation missing"
                : `${number(Math.abs(part.hours))} h ${part.id === "execution_hours_saved" ? "execution difference" : part.hours < 0 ? "less than baseline" : "more than baseline"}`}
            </small>
          </button>
        ))}
        <button
          className="bridge-result"
          onClick={() => onInspect?.("net_value")}
          disabled={!onInspect}
        >
          <span>Net capacity value</span>
          {bar(net === null ? null : [Math.min(0, net), Math.max(0, net)])}
          <strong
            className={net === null ? "" : net < 0 ? "negative" : "positive"}
          >
            <Fig>{money(net)}</Fig>
          </strong>
          <small>
            {e.scenario_minutes !== null
              ? "Scenario estimate"
              : "Time comparison estimate"}{" "}
            · not cash
          </small>
        </button>
      </div>
      {e.metrics.net_value.value === null && (
        <p className="small">
          This bridge is incomplete. Known components remain visible; missing
          values are not zero.
        </p>
      )}
    </section>
  );
}
export function ReworkBasis({ evaluation: e }: { evaluation: Evaluation }) {
  const r = e.record;
  return (
    <div className="rework-basis">
      <div>
        <span className="small muted">Directly supplied rework change</span>
        <strong>
          {r.rework_hours_change === null
            ? "Unknown · not supplied"
            : `${number(r.rework_hours_change)} h`}
        </strong>
      </div>
      <div>
        <span className="small muted">Basis used for this result</span>
        {e.scenario_minutes !== null ? (
          <>
            <strong>
              Scenario estimate:{" "}
              {number(
                e.metrics.rework_hours_change.value === null
                  ? null
                  : Math.abs(e.metrics.rework_hours_change.value),
              )}{" "}
              h{" "}
              {e.metrics.rework_hours_change.value === null
                ? "Unknown"
                : e.metrics.rework_hours_change.value < 0
                  ? "less than baseline"
                  : "more than baseline"}
            </strong>
            <p>
              {r.current_correction_count} distinct tasks ×{" "}
              {number(e.scenario_minutes, 1)} min ÷ 60 −{" "}
              {number(r.baseline_rework_hours)} baseline hours
            </p>
            <small>
              Approved range{" "}
              {number(r.rework_minutes_scenarios?.low ?? null, 0)}–
              {number(r.rework_minutes_scenarios?.high ?? null, 0)} min/task.
              Total hands-on correction time per task, including repeated edits.
            </small>
          </>
        ) : (
          <>
            <strong>
              {r.rework_hours_change === null
                ? "No current estimate is used"
                : "Direct input is used"}
            </strong>
            <p>
              {r.rework_hours_change === null
                ? "Provide direct comparable rework hours or a documented correction-time estimate. Known spend and computable break-even points remain available."
                : "Classification and source are specific to this input; see its evidence."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
export function DecisionGates({
  evaluation: e,
  clauses,
  onInspect,
}: {
  evaluation: Evaluation;
  clauses: CharterClause[];
  onInspect?: (id: MetricId) => void;
}) {
  const q = qualityGate(e, clauses),
    be = e.metrics.minutes_break_even,
    current = e.scenario_minutes;
  const margin =
    current !== null && be.value !== null ? be.value - current : null;
  return (
    <div className="decision-gates">
      <section className="financial-gate">
        <div className="row between">
          <h3>Financial condition</h3>
          <span
            className={
              "badge " +
              (e.states.finance.status === "negative"
                ? "red"
                : e.states.finance.status === "positive"
                  ? "green"
                  : "neutral")
            }
          >
            {e.states.finance.label}
          </span>
        </div>
        {be.value !== null ? (
          <>
            <p>
              <button
                className="inline-value"
                onClick={() => onInspect?.("minutes_break_even")}
                disabled={!onInspect}
              >
                {number(be.value, 1)} min
              </button>{" "}
              per correction task is the financial break-even point.
            </p>
            {current !== null && (
              <p>
                Current assumption <strong>{number(current, 1)} min</strong>.{" "}
                {margin !== null && margin > 0
                  ? `${number(margin, 1)} min below break-even.`
                  : margin === 0
                    ? "Exactly at break-even."
                    : `${number(Math.abs(margin ?? 0), 1)} min above break-even.`}
              </p>
            )}
          </>
        ) : (
          <p>
            {be.reason_code === "no_nonnegative_break_even"
              ? "Even zero current correction time cannot break even with these costs."
              : `Minute threshold unavailable: ${be.reason_code?.replaceAll("_", " ") ?? "missing comparison inputs"}.`}
          </p>
        )}
        <small>
          Extra rework threshold{" "}
          {number(e.metrics.rework_break_even_hours.value)} h. This is a
          financial assumption test, separate from quality.
        </small>
      </section>
      <section
        className={
          "quality-gate " +
          (e.states.quality.status === "warning" ? "breached" : "")
        }
      >
        <div className="row between">
          <h3>Independent quality condition</h3>
          <span
            className={
              "badge " +
              (e.states.quality.status === "warning"
                ? "red"
                : e.states.quality.status === "within_limits"
                  ? "green"
                  : "neutral")
            }
          >
            {e.states.quality.label}
          </span>
        </div>
        {(e.states.quality.status === "unknown" ||
          (q.critical !== null &&
            q.criticalMax !== null &&
            q.critical > q.criticalMax)) && (
          <p className="quality-rule-explanation">
            <strong>{e.states.quality.reason}</strong>
          </p>
        )}
        {(q.critical === null ||
          q.criticalMax === null ||
          (q.critical !== null &&
            q.criticalMax !== null &&
            q.critical > q.criticalMax)) && (
          <p>
            Confirmed critical errors <strong>{q.critical ?? "Unknown"}</strong>{" "}
            / configured limit <strong>{q.criticalMax ?? "Unknown"}</strong>.
          </p>
        )}
        <p>
          Current error rate <strong>{percent(q.actual)}</strong> / configured
          limit <strong>{percent(q.max)}</strong>.
          <GateMeter value={q.actual} limit={q.max} />
        </p>
        <p>
          Change <strong>{number(q.change)} pp</strong> / limit{" "}
          <strong>{number(q.delta)} pp</strong>.
          <GateMeter value={q.change} limit={q.delta} />
        </p>
        {q.sourceGaps.length > 0 && (
          <p className="small">
            Source confirmation missing for quality evidence. Numerical checks
            alone do not certify the comparison.
          </p>
        )}
        <small>
          {e.states.quality.status === "warning"
            ? "Financial improvement does not remove this warning."
            : e.states.quality.status === "unknown"
              ? "Missing definitions, samples or policy do not count as a pass."
              : "Checks apply only to the supplied comparable sample."}{" "}
          Limits come from the selected policy.
        </small>
      </section>
    </div>
  );
}
export function ScenarioExplorer({
  evaluation: e,
  onChange,
}: {
  evaluation: Evaluation;
  onChange: (minutes: number) => void;
}) {
  if (!e.scenarios)
    return (
      <section className="panel">
        <h2>Rework sensitivity</h2>
        <p>
          No approved correction-time range is supplied.{" "}
          {e.record.rework_hours_change === null
            ? "Current rework and net value remain Unknown."
            : "The direct rework input is used; a scenario range is not invented."}{" "}
          Any computable break-even threshold is shown separately.
        </p>
      </section>
    );
  const min = e.scenarios.low.minutes,
    max = e.scenarios.high.minutes,
    top = Math.max(80, max),
    breakEven = e.metrics.minutes_break_even.value,
    mark = (minutes: number) => `${(100 * minutes) / top}%`;
  return (
    <section className="panel scenario-panel">
      <div className="section-heading">
        <div>
          <h2>What would change the financial result?</h2>
          <p className="small muted">
            Test a correction-time assumption. Independent QA counts stay
            unchanged.
          </p>
        </div>
        <span className="badge amber">{e.scenario_sensitivity}</span>
      </div>
      <div className="scenario-cards">
        {(["low", "base", "high"] as const).map((k) => {
          const s = e.scenarios![k];
          return (
            <button
              key={k}
              aria-pressed={e.scenario_minutes === s.minutes}
              className={
                "scenario-card " +
                (e.scenario_minutes === s.minutes ? "selected" : "")
              }
              onClick={() => onChange(s.minutes)}
            >
              <span>{s.label}</span>
              <strong>
                {number(s.minutes, 0)} <small>min / task</small>
              </strong>
              <b
                className={
                  (s.metrics.net_value.value ?? 0) < 0 ? "negative" : "positive"
                }
              >
                <Fig>{money(s.metrics.net_value.value)}</Fig>
              </b>
              <small>
                {percent(s.metrics.productivity_roi_pct.value)} productivity ROI
              </small>
            </button>
          );
        })}
      </div>
      <label className="scenario-slider">
        Correction minutes scenario:{" "}
        <strong>{number(e.scenario_minutes, 1)} min / distinct task</strong>
        <span className="scenario-scale">
          <span className="scale-track" aria-hidden="true">
            <i
              className="scale-range"
              style={{ left: mark(min), width: mark(max - min) }}
            />
            {breakEven !== null && breakEven >= 0 && breakEven <= top && (
              <i className="scale-break-even" style={{ left: mark(breakEven) }} />
            )}
          </span>
          <input
            aria-label="Correction minutes scenario"
            type="range"
            min={0}
            max={top}
            step={0.5}
            value={e.scenario_minutes ?? e.scenarios.base.minutes}
            onChange={(ev) => onChange(Number(ev.target.value))}
          />
          <span className="scale-labels" aria-hidden="true">
            <span style={{ left: 0 }}>0</span>
            <span style={{ left: mark((min + max) / 2) }}>
              approved range {number(min, 0)} to {number(max, 0)}
            </span>
            {breakEven !== null && breakEven >= 0 && breakEven <= top && (
              <span className="at-break-even" style={{ left: mark(breakEven) }}>
                break-even {number(breakEven, 1)}
              </span>
            )}
            <span style={{ left: "100%" }}>{number(top, 0)} min</span>
          </span>
        </span>
      </label>
      <div className="row wrap">
        <label className="field">
          Exact correction minutes
          <input
            aria-label="Exact correction minutes"
            type="number"
            min="0"
            step="0.5"
            value={e.scenario_minutes ?? ""}
            onChange={(ev) => {
              if (
                ev.target.value !== "" &&
                Number.isFinite(ev.target.valueAsNumber) &&
                ev.target.valueAsNumber >= 0
              )
                onChange(ev.target.valueAsNumber);
            }}
          />
        </label>
        {e.metrics.minutes_break_even.value !== null && (
          <button
            className="button secondary"
            onClick={() => onChange(e.metrics.minutes_break_even.value!)}
          >
            Test break-even {number(e.metrics.minutes_break_even.value, 1)} min
          </button>
        )}
      </div>
      <p className="small muted">
        <AlertTriangle size={14} /> Approved range {min}–{max} min; values
        outside it are an exploratory assumption. These are scenarios, not
        probabilities or confidence intervals. Original direct rework remains{" "}
        {e.record.rework_hours_change === null
          ? "Unknown"
          : `${e.record.rework_hours_change} h`}
        .
      </p>
    </section>
  );
}
