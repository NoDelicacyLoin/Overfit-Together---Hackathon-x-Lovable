import { X } from "lucide-react";
import { useDialogFocus } from "./useDialogFocus";
import type { Evaluation, Bundle, MetricId, PortfolioSummary } from "../../shared/domain";
import { metricNames, metricValue, money } from "./ui";
export function PortfolioEvidence({
  id,
  summary,
  evaluations,
  bundle,
  onClose,
  onPilot,
}: {
  id: MetricId;
  summary: PortfolioSummary;
  evaluations: Evaluation[];
  bundle: Bundle;
  onClose: () => void;
  onPilot: (pilot: string) => void;
}) {
  const dialogRef = useDialogFocus();
  const metric = summary.metrics[id as keyof PortfolioSummary["metrics"]];
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        ref={dialogRef}
        tabIndex={-1}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Portfolio calculation"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row between">
          <h2>Portfolio calculation</h2>
          <button
            className="icon-button"
            aria-label="Close portfolio calculation"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <section className="evidence-item">
          <h3>
            {metricNames[id]} <span>{metricValue(metric)}</span>
          </h3>
          <code>
            {id} / {metric.formula_id}
          </code>
          <p>
            {id === "productivity_roi_pct"
              ? "100 × sum(net capacity value) / sum(total accounted cost)"
              : "Sum of the included compatible monthly records."}
          </p>
          <p>
            {summary.label}: {summary.complete_records}/
            {summary.expected_records} complete pilot records.
          </p>
        </section>
        <h3>Contribution by pilot</h3>
        {evaluations.map((e) => (
          <div className="evidence-item" key={e.evaluation_id}>
            <button className="text-button" onClick={() => onPilot(e.pilot_id)}>
              {
                bundle.teams.find(
                  (t) =>
                    t.team_id ===
                    bundle.pilots.find((p) => p.pilot_id === e.pilot_id)
                      ?.team_id,
                )?.department
              }{" "}
              — inspect evidence
            </button>
            <p>
              {id === "productivity_roi_pct"
                ? `N ${money(e.metrics.net_value.value)} / C ${money(e.metrics.total_cost.value)}`
                : metricValue(e.metrics[id])}
            </p>
            <small>
              {e.metrics.net_value.value === null ||
              e.metrics.total_cost.value === null ||
              e.record.review_status !== "confirmed"
                ? "Excluded from complete financial totals"
                : "Included in financial totals"}
            </small>
            <code>{e.evaluation_id}</code>
          </div>
        ))}
        <h3>Limits</h3>
        {summary.limitations.map((x, i) => (
          <p key={i}>{x}</p>
        ))}
      </aside>
    </div>
  );
}
