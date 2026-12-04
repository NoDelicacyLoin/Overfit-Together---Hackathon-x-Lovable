import { useState } from "react";
import { Save } from "lucide-react";
import { validateBundle, validateThreshold } from "../../shared/domain";
import type {
  Bundle,
  MetricRecord,
  CharterClause,
  ProvenanceKind,
  ReworkMinutes,
} from "../../shared/domain";
import { Badge } from "./ui";

const numericFields: Array<[keyof MetricRecord, string, string]> = [
  ["seats", "Licensed seats", "seats"],
  ["active_users", "Active users", "users"],
  ["sessions", "Sessions", "sessions"],
  ["subscription_gbp", "Subscription", "GBP/month"],
  ["api_gbp", "API cost", "GBP/month"],
  ["other_ai_gbp", "Other AI cost", "GBP/month"],
  ["setup_training_allocated_gbp", "Allocated setup / training", "GBP/month"],
  ["labour_rate_gbp", "Labour cost rate", "GBP/h"],
  ["execution_hours_saved", "Execution hours saved (S)", "hours"],
  ["review_hours_change", "Additional review (R)", "hours"],
  ["rework_hours_change", "Additional rework (W)", "hours"],
  ["baseline_rework_hours", "Baseline rework", "hours"],
  ["current_correction_count", "Current correction tasks", "distinct tasks"],
  ["baseline_errors", "Baseline errors", "tasks"],
  ["baseline_checked", "Baseline checked", "tasks"],
  ["current_errors", "Current errors", "tasks"],
  ["current_checked", "Current checked", "tasks"],
  ["critical_errors", "Confirmed critical errors", "tasks"],
];
type ReworkMode = "direct" | "scenario" | "unknown";

export function InputsEditor({
  bundle,
  record,
  onSave,
}: {
  bundle: Bundle;
  record: MetricRecord;
  onSave: (record: MetricRecord) => void;
}) {
  const [draft, setDraft] = useState<MetricRecord>(() =>
    structuredClone(record),
  );
  const [errors, setErrors] = useState<string[]>([]),
    [saved, setSaved] = useState(false);
  const [reworkMode, setReworkMode] = useState<ReworkMode>(
    record.rework_hours_change !== null
      ? "direct"
      : record.baseline_rework_hours !== null ||
          record.current_correction_count !== null
        ? "scenario"
        : "unknown",
  );
  const [rangeEnabled, setRangeEnabled] = useState(
    record.rework_minutes_scenarios !== null,
  );
  const [range, setRange] = useState<{
    low: number | null;
    base: number | null;
    high: number | null;
  }>(record.rework_minutes_scenarios ?? { low: null, base: null, high: null });
  const [approvedRange, setApprovedRange] = useState(
    record.rework_minutes_scenarios !== null,
  );
  const [sourceRef, setSourceRef] = useState(
      "Local decision-support adjustment",
    ),
    [sourceKind, setSourceKind] = useState<ProvenanceKind>("assumed");
  function changeMode(mode: ReworkMode) {
    setReworkMode(mode);
    setSaved(false);
    setDraft((d) => ({
      ...d,
      rework_hours_change: mode === "direct" ? d.rework_hours_change : null,
      baseline_rework_hours:
        mode === "scenario" ? d.baseline_rework_hours : null,
      current_correction_count:
        mode === "scenario" ? d.current_correction_count : null,
      rework_minutes_scenarios: null,
    }));
  }
  function save() {
    if (reworkMode === "scenario" && rangeEnabled && !approvedRange) {
      setErrors([
        "Confirm the correction-time range after reviewing its source.",
      ]);
      return;
    }
    if (!sourceRef.trim()) {
      setErrors(["Supply a source reference for changed evidence."]);
      return;
    }
    const updated: MetricRecord = {
      ...draft,
      rework_minutes_scenarios:
        reworkMode === "scenario" && rangeEnabled
          ? (range as ReworkMinutes)
          : null,
      provenance: { ...draft.provenance },
    };
    for (const field of Object.keys(updated)) {
      if (
        ![
          "provenance",
          "review_status",
          "record_id",
          "pilot_id",
          "month",
        ].includes(field) &&
        JSON.stringify(updated[field as keyof MetricRecord]) !==
          JSON.stringify(record[field as keyof MetricRecord])
      )
        updated.provenance[field] = {
          kind: sourceKind,
          source_ref: sourceRef.trim(),
          note: "User-entered local adjustment; prior input snapshot retained. Confirmation does not certify the data.",
        };
    }
    const result = validateBundle({
      ...bundle,
      metric_records: bundle.metric_records.map((r) =>
        r.record_id === record.record_id ? updated : r,
      ),
    });
    const issues = result.issues.filter((i) => i.severity === "error");
    const normalized = result.validRows.find(
      (r) => r.record_id === record.record_id,
    );
    if (issues.length || !normalized) {
      setErrors(issues.map((i) => `${i.field}: ${i.message}`));
      return;
    }
    setErrors([]);
    onSave(normalized);
    setSaved(true);
  }
  return (
    <details className="panel edit-panel">
      <summary>
        Edit inputs & evidence{" "}
        <span className="muted small">
          Blank means Unknown. Signed time changes are allowed.
        </span>
      </summary>
      <p className="muted">
        Time stages must not overlap. S is baseline minus current execution
        time. R/W are current minus baseline; negative values represent
        improvements. Changing assumptions never changes independent QA counts.
      </p>
      <label className="field">
        Rework input source
        <select
          aria-label="Rework input source"
          value={reworkMode}
          onChange={(e) => changeMode(e.target.value as ReworkMode)}
        >
          <option value="direct">Direct additional rework hours (W)</option>
          <option value="scenario">
            Correction-count basis / approved scenarios
          </option>
          <option value="unknown">
            Unknown — keep W and estimation basis empty
          </option>
        </select>
      </label>
      <p className="small muted">
        {reworkMode === "scenario"
          ? "Raw W stays Unknown. The count and baseline support break-even analysis; an approved minute range enables separate scenario results."
          : reworkMode === "direct"
            ? "Direct W is the single time source. Correction-count estimation fields and scenario ranges are cleared when saved."
            : "No rework value is invented. Known spend, adoption and any computable break-even inputs remain available."}
      </p>
      <div className="form-grid">
        {numericFields
          .filter(([field]) =>
            field === "rework_hours_change"
              ? reworkMode === "direct"
              : ["baseline_rework_hours", "current_correction_count"].includes(
                    field,
                  )
                ? reworkMode === "scenario"
                : true,
          )
          .map(([field, label, unit]) => (
            <label className="field" key={field}>
              {label}
              <div className="input-unit">
                <input
                  type="number"
                  aria-label={label}
                  step="any"
                  value={
                    typeof draft[field] === "number"
                      ? (draft[field] as number)
                      : ""
                  }
                  placeholder="Unknown"
                  onChange={(e) => {
                    const value =
                      e.target.value === "" ? null : Number(e.target.value);
                    setDraft((d) => ({ ...d, [field]: value }));
                    setSaved(false);
                    if (
                      field === "baseline_rework_hours" ||
                      field === "current_correction_count"
                    )
                      setApprovedRange(false);
                  }}
                />
                <span>{unit}</span>
              </div>
            </label>
          ))}
      </div>
      {reworkMode === "scenario" && (
        <div className="callout">
          <label>
            <input
              type="checkbox"
              aria-label="Use approved correction-time range"
              checked={rangeEnabled}
              onChange={(e) => {
                setRangeEnabled(e.target.checked);
                setApprovedRange(false);
                setSaved(false);
              }}
            />
            Use a user-approved correction-time range
          </label>
          {rangeEnabled && (
            <>
              <div className="form-grid">
                {(["low", "base", "high"] as const).map((key) => (
                  <label className="field" key={key}>
                    {key[0].toUpperCase() + key.slice(1)} rework minutes
                    <div className="input-unit">
                      <input
                        aria-label={`${key} rework minutes`}
                        type="number"
                        min="0"
                        step="any"
                        value={range[key] ?? ""}
                        placeholder="Unknown"
                        onChange={(e) => {
                          setRange((r) => ({
                            ...r,
                            [key]:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          }));
                          setApprovedRange(false);
                          setSaved(false);
                        }}
                      />
                      <span>min / task</span>
                    </div>
                  </label>
                ))}
              </div>
              <label>
                <input
                  type="checkbox"
                  aria-label="Approve correction-time range"
                  checked={approvedRange}
                  onChange={(e) => setApprovedRange(e.target.checked)}
                />
                I approve low ≤ base ≤ high total correction minutes per
                distinct task and the stated correction-count basis.
              </label>
              <p className="small muted">
                These are assumptions from the stated source, not an industry
                prediction or confidence interval. Baseline rework is subtracted
                once. QA denominators do not change.
              </p>
            </>
          )}
        </div>
      )}
      <div className="form-grid">
        <label className="field">
          Quality definition
          <input
            aria-label="Quality definition"
            value={draft.quality_definition_id ?? ""}
            placeholder="Unknown"
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                quality_definition_id: e.target.value || null,
              }))
            }
          />
        </label>
        <label className="field">
          Comparable quality samples
          <select
            aria-label="Comparable quality samples"
            value={
              draft.quality_comparable === null
                ? "unknown"
                : String(draft.quality_comparable)
            }
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                quality_comparable:
                  e.target.value === "unknown"
                    ? null
                    : e.target.value === "true",
              }))
            }
          >
            <option value="unknown">Unknown</option>
            <option value="true">Comparable</option>
            <option value="false">Not comparable</option>
          </select>
        </label>
        <label className="field">
          Input review status
          <select
            aria-label="Input review status"
            value={draft.review_status}
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                review_status: e.target.value as MetricRecord["review_status"],
              }))
            }
          >
            <option value="unreviewed">Unreviewed</option>
            <option value="confirmed">Confirmed</option>
            <option value="disputed">Disputed</option>
          </select>
        </label>
        <label className="field">
          Source for changed evidence
          <input
            aria-label="Source for changed evidence"
            value={sourceRef}
            onChange={(e) => setSourceRef(e.target.value)}
          />
        </label>
        <label className="field">
          Changed evidence kind
          <select
            aria-label="Changed evidence kind"
            value={sourceKind}
            onChange={(e) => setSourceKind(e.target.value as ProvenanceKind)}
          >
            <option value="assumed">Assumed</option>
            <option value="estimated">Estimated</option>
            <option value="observed">Observed</option>
            <option value="synthetic">Synthetic demo</option>
          </select>
        </label>
      </div>
      <div className="row wrap">
        <button
          className="button secondary"
          onClick={() => {
            setDraft((d) => ({
              ...d,
              baseline_errors: null,
              baseline_checked: null,
              current_errors: null,
              current_checked: null,
              quality_definition_id: null,
              quality_comparable: null,
              critical_errors: null,
            }));
            setSaved(false);
          }}
        >
          Mark quality evidence missing
        </button>
        <button
          className="button secondary"
          onClick={() => changeMode("unknown")}
        >
          Remove rework estimate
        </button>
      </div>
      {errors.map((error, i) => (
        <p className="error" role="alert" key={i}>
          {error}
        </p>
      ))}
      <div className="row">
        <button className="button primary" onClick={save}>
          <Save size={16} />
          Save inputs
        </button>
        {saved && <Badge tone="green">Saved as a new evaluation</Badge>}
      </div>
    </details>
  );
}

function ruleText(clause: CharterClause, threshold: number | null): string {
  const value =
    threshold === null
      ? "Unknown (not configured)"
      : `${threshold} ${clause.unit}`;
  const descriptions = {
    adoption_min_pct: "Minimum tool-seat adoption",
    max_error_increase_pp: "Maximum error-rate increase",
    max_error_rate_pct: "Maximum current error rate",
    min_checked_per_group:
      "Minimum checked distinct tasks in each comparable group",
    max_critical_errors: "Maximum confirmed critical-error tasks",
  };
  const criticalDefinition =
    clause.rule_key === "max_critical_errors"
      ? clause.text
          .match(
            /In this demo, critical means ([\s\S]*?)(?: Demo policy|$)/,
          )?.[1]
          ?.trim()
      : undefined;
  return `${descriptions[clause.rule_key]}: ${value}.${criticalDefinition ? ` In this demo, critical means ${criticalDefinition}` : ""} Demo policy, not an industry benchmark.`;
}

export function CharterEditor({
  clauses,
  onSave,
}: {
  clauses: CharterClause[];
  onSave: (clauses: CharterClause[]) => void;
}) {
  const [draft, setDraft] = useState(() => clauses.map((c) => ({ ...c }))),
    [message, setMessage] = useState("");
  function save() {
    const errors = draft.flatMap((c) => {
      const error = validateThreshold(c.rule_key, c.threshold);
      return error ? [`${c.rule_key}: ${error}`] : [];
    });
    if (errors.length) {
      setMessage(errors.join(" "));
      return;
    }
    if (draft.some((c) => !c.text.trim())) {
      setMessage(
        "Each clause needs rule text and any applicable quality definition.",
      );
      return;
    }
    const version = `local-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const next = draft.map((c) => ({
      ...c,
      version,
      clause_id: `${c.pilot_id}:${version}:${c.rule_key}`,
    }));
    onSave(next);
    setDraft(next);
    setMessage("Saved a new rules version. Existing reports are stale.");
  }
  return (
    <details id="pilot-policy" className="panel edit-panel">
      <summary>
        Charter thresholds & rule history{" "}
        <Badge>Demo policy, not an industry benchmark</Badge>
      </summary>
      <p className="muted">
        Thresholds are read by deterministic code. Blank values remain Unknown.
        Counts must be integers and percentages cannot exceed 100. Saving
        creates unique clause IDs and a new rules version.
      </p>
      <div className="form-grid">
        {draft.map((clause, i) => (
          <label className="field" key={clause.clause_id}>
            {clause.rule_key.replaceAll("_", " ")}
            <div className="input-unit">
              <input
                aria-label={clause.rule_key}
                type="number"
                step={
                  ["min_checked_per_group", "max_critical_errors"].includes(
                    clause.rule_key,
                  )
                    ? "1"
                    : "any"
                }
                min="0"
                max={
                  [
                    "adoption_min_pct",
                    "max_error_increase_pp",
                    "max_error_rate_pct",
                  ].includes(clause.rule_key)
                    ? "100"
                    : undefined
                }
                value={clause.threshold ?? ""}
                placeholder="Unknown"
                onChange={(e) => {
                  const threshold =
                    e.target.value === "" ? null : Number(e.target.value);
                  setDraft((list) =>
                    list.map((c, j) =>
                      j === i
                        ? { ...c, threshold, text: ruleText(c, threshold) }
                        : c,
                    ),
                  );
                  setMessage("");
                }}
              />
              <span>{clause.unit}</span>
            </div>
            <small>
              {clause.clause_id} / {clause.version}
            </small>
            <textarea
              aria-label={`Rule text ${clause.rule_key}`}
              value={clause.text}
              onChange={(e) =>
                setDraft((list) =>
                  list.map((c, j) =>
                    j === i ? { ...c, text: e.target.value } : c,
                  ),
                )
              }
            />
          </label>
        ))}
      </div>
      {draft.length === 0 && (
        <p>
          No charter is configured for this pilot. Import clauses with the JSON
          bundle to set policy.
        </p>
      )}
      <div className="row">
        <button
          className="button primary"
          disabled={!draft.length}
          onClick={save}
        >
          Save rules version
        </button>
        <span role="status" className="small">
          {message}
        </span>
      </div>
    </details>
  );
}
