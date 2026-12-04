import { useMemo, useState } from "react";
import {
  Upload,
  FileJson,
  CheckCircle2,
  Database,
  Download,
  AlertTriangle,
} from "lucide-react";
import {
  createDemoBundle,
  validateBundle,
  exportCSV,
  CSV_FIELDS,
  readCSV,
  resolveCSVField,
  confirmCSVRecords,
  missingInputSources,
} from "../../shared/domain";
import type { Bundle, ProvenanceKind } from "../../shared/domain";
import type { AppState } from "./state";
import { download } from "./state";
import { Badge, money } from "./ui";
import { WorkspaceSetup } from "./WorkspaceSetup";
import {
  BUSINESS_FIELD_LABELS,
  WORKSPACE_RULES,
  buildWorkspaceBundle,
  businessCSVTemplate,
  createBlankMonthlyBundle,
  createWorkspaceDraft,
  csvInvestmentLabels,
  parseBusinessCSV,
  suggestedBusinessMappings,
  unknownFieldCount,
  workspaceErrors,
} from "./workspace";
import type { WorkspaceDraft } from "./workspace";
import "./workspace.css";

type SavedSetup = {
  workspaceDraft?: WorkspaceDraft;
  workspaceTarget?: "existing" | "new";
};
export interface ImportConfirmation {
  allocatedCosts: boolean;
  grossExecution: boolean;
  allocationNote: string;
}
export function DataPrep({
  state,
  update,
  onDemo,
  onConfirm,
  actor,
}: {
  state: AppState;
  update: (fn: (s: AppState) => AppState) => void;
  onDemo: () => void;
  onConfirm: (
    bundle: Bundle,
    partial: boolean,
    total: number,
    confirmation?: ImportConfirmation,
  ) => void;
  actor?: { id: string; name: string; role: string };
}) {
  const [initialSetup] = useState(createWorkspaceDraft);
  const setupState = state as AppState & SavedSetup;
  const setup = setupState.workspaceDraft ?? initialSetup;
  const target =
    setupState.workspaceTarget ?? (state.bundle ? "existing" : "new");
  const [blankReview, setBlankReview] = useState(false);
  const [emptyFormat, setEmptyFormat] = useState<"json" | "csv">("csv");
  const [sourceChecked, setSourceChecked] = useState(false),
    [baselineChecked, setBaselineChecked] = useState(false),
    [rulesChecked, setRulesChecked] = useState(false),
    [allowPartial, setAllowPartial] = useState(false),
    [fileError, setFileError] = useState("");
  const [allocatedCosts, setAllocatedCosts] = useState(false),
    [grossExecution, setGrossExecution] = useState(false),
    [allocationNote, setAllocationNote] = useState("");
  const [sourceRef, setSourceRef] = useState(""),
    [sourceKind, setSourceKind] = useState<ProvenanceKind | "">(""),
    [sourceNote, setSourceNote] = useState(""),
    [confirmReview, setConfirmReview] = useState(false);
  const [confirmationActor, setConfirmationActor] = useState(
    actor?.id ?? "local-user",
  );
  const sameActor = confirmationActor === (actor?.id ?? "local-user");
  const format = state.draft ? state.draftFormat : emptyFormat;
  const columns = useMemo(() => {
    if (format !== "csv" || !state.draft) return [];
    try {
      return readCSV(state.draft).headers;
    } catch {
      return [];
    }
  }, [format, state.draft]);
  const mappings = useMemo(
    () => ({ ...suggestedBusinessMappings(columns), ...state.mappings }),
    [columns, state.mappings],
  );
  const csvContext = useMemo(() => {
    if (target === "existing") return state.bundle;
    try {
      return buildWorkspaceBundle(setup);
    } catch {
      return null;
    }
  }, [target, state.bundle, setup]);
  const setupIssues = target === "new" ? workspaceErrors(setup) : [];
  const labels = useMemo(() => {
    if (format !== "csv" || !state.draft) return [];
    try {
      return csvInvestmentLabels(state.draft, mappings);
    } catch {
      return [];
    }
  }, [format, state.draft, mappings]);
  const pilotMappings = useMemo(
    () =>
      Object.fromEntries(
        labels.map((label) => {
          const exact = csvContext?.pilots.find(
            (p) =>
              p.pilot_id === label ||
              p.name.toLowerCase() === label.toLowerCase(),
          );
          return [
            label,
            Object.prototype.hasOwnProperty.call(setup.pilotMappings, label)
              ? setup.pilotMappings[label]
              : (exact?.pilot_id ?? ""),
          ];
        }),
      ),
    [labels, csvContext, setup.pilotMappings],
  );
  const hasPilot = columns.some(
      (c) => resolveCSVField(c, mappings) === "pilot_id",
    ),
    hasMonth = columns.some((c) => resolveCSVField(c, mappings) === "month");
  const preview = useMemo(() => {
    if (!blankReview && !state.draft.trim()) return null;
    try {
      let input: unknown;
      if (blankReview) {
        if (!csvContext)
          throw Error(
            "Complete company setup before preparing a monthly review.",
          );
        input = createBlankMonthlyBundle(csvContext, setup.defaultMonth);
      } else if (format === "json") input = JSON.parse(state.draft);
      else
        input = confirmCSVRecords(
          parseBusinessCSV(state.draft, mappings, csvContext, {
            pilotMappings,
            defaultPilotId: setup.defaultPilotId,
            defaultMonth: setup.defaultMonth,
          }),
          {
            source_ref: sourceRef,
            source_kind: sourceKind,
            note: sourceNote,
            confirm_review: confirmReview && sameActor,
          },
        );
      return validateBundle(input);
    } catch (error) {
      return {
        error:
          error instanceof Error ? error.message : "Unable to parse input.",
      };
    }
  }, [
    blankReview,
    state.draft,
    format,
    mappings,
    csvContext,
    pilotMappings,
    setup.defaultMonth,
    setup.defaultPilotId,
    sourceRef,
    sourceKind,
    sourceNote,
    confirmReview,
    sameActor,
  ]);
  const result = preview && !("error" in preview) ? preview : null;
  const bad = result?.issues.some((i) => i.severity === "error") ?? false;
  const sourceMissing =
    format === "csv" &&
    !blankReview &&
    result?.validRows.some((r) => missingInputSources(r).length > 0);
  const hasTime =
    result?.validRows.some((r) => r.execution_hours_saved !== null) ?? false;
  const ready =
    !!result?.bundle &&
    result.validRows.length > 0 &&
    !sourceMissing &&
    sameActor &&
    sourceChecked &&
    baselineChecked &&
    rulesChecked &&
    (!hasTime || grossExecution) &&
    (!bad || allowPartial);
  function reset() {
    setSourceChecked(false);
    setBaselineChecked(false);
    setRulesChecked(false);
    setAllowPartial(false);
    setConfirmReview(false);
    setAllocatedCosts(false);
    setGrossExecution(false);
    setConfirmationActor(actor?.id ?? "local-user");
  }
  function changeSetup(next: WorkspaceDraft) {
    update((s) => ({ ...s, workspaceDraft: next }));
    reset();
  }
  function check(setter: (v: boolean) => void, value: boolean) {
    if (!sameActor) reset();
    setter(value);
  }
  function targetCompany(next: "existing" | "new") {
    update((s) => ({ ...s, workspaceTarget: next, workspaceDraft: setup }));
    reset();
    setSourceRef("");
    setSourceKind("");
    setSourceNote("");
    setAllocationNote("");
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFileError("File exceeds 2 MB. Choose a smaller file.");
      return;
    }
    try {
      const text = await file.text();
      update((s) => ({
        ...s,
        draft: text,
        draftFormat: file.name.toLowerCase().endsWith(".csv") ? "csv" : "json",
        mappings: {},
      }));
      setBlankReview(false);
      setEmptyFormat(file.name.toLowerCase().endsWith(".csv") ? "csv" : "json");
      setFileError("");
      setSourceRef("");
      setSourceKind("");
      setSourceNote("");
      setAllocationNote("");
      reset();
    } catch {
      setFileError(
        "Could not read this file. Choose a plain UTF-8 CSV or JSON file.",
      );
    }
  }
  return (
    <div className="stack data-preparation">
      <div className="page-title">
        <div>
          <h1>Prepare company evidence</h1>
          <p>
            Connect departments and AI tools, match monthly data, then confirm
            the evidence.
          </p>
        </div>
        <Badge>Data preparation</Badge>
      </div>
      <ol className="import-steps" aria-label="Import steps">
        <li>
          <span>1</span>Choose company
        </li>
        <li>
          <span>2</span>Match data
        </li>
        <li>
          <span>3</span>Review and confirm
        </li>
      </ol>
      <section className="panel">
        <div className="row between wrap">
          <div>
            <h2>Company and investments</h2>
            <p className="muted">
              Choose where records belong. Your data never inherits the demo
              company automatically.
            </p>
          </div>
          <button className="button secondary" onClick={onDemo}>
            <Database size={17} />
            Load Northwind Demo
          </button>
        </div>
        <p className="small muted">
          Northwind is a fictional three-department SaaS example. Loading it
          replaces the active dataset with resettable synthetic data.
        </p>
        <div
          className="import-target"
          role="group"
          aria-label="CSV company target"
        >
          <button
            className="button secondary"
            aria-pressed={target === "existing"}
            disabled={!state.bundle}
            onClick={() => targetCompany("existing")}
          >
            Use {state.bundle?.company_name ?? "active company"}
          </button>
          <button
            className="button secondary"
            aria-pressed={target === "new"}
            onClick={() => targetCompany("new")}
          >
            Set up a new company
          </button>
        </div>
        {target === "new" ? (
          <WorkspaceSetup draft={setup} onChange={changeSetup} />
        ) : (
          state.bundle && (
            <div className="import-scope">
              <strong>Import into {state.bundle.company_name}</strong>
              <p>
                {state.bundle.pilots.map((p) => p.name).join("; ")}. Baselines
                and company thresholds are retained; CSV replaces monthly metric
                records.
              </p>
            </div>
          )
        )}
        {csvContext && (
          <p className="small muted">
            CSV target: <strong>{csvContext.company_name}</strong> /{" "}
            {csvContext.pilots.length} investments. Currency: GBP. Fees are
            monthly; time is hours or minutes per task as labelled. No currency
            or unit conversion is inferred.
          </p>
        )}
      </section>
      <section className="panel">
        <div className="row between wrap">
          <div>
            <h2>Monthly records</h2>
            <p className="muted">
              Use a CSV or begin with Unknown inputs. Data stays local; use
              synthetic or de-identified records.
            </p>
          </div>
          <select
            aria-label="Import format"
            value={blankReview ? "blank" : format}
            onChange={(e) => {
              setBlankReview(e.target.value === "blank");
              if (e.target.value !== "blank")
                setEmptyFormat(e.target.value as "json" | "csv");
              if (e.target.value !== "blank")
                update((s) => ({
                  ...s,
                  draftFormat: e.target.value as "json" | "csv",
                }));
              reset();
            }}
          >
            <option value="csv">Business CSV</option>
            <option value="blank">Blank monthly review</option>
            <option value="json">Advanced: JSON bundle</option>
          </select>
        </div>
        {blankReview ? (
          <div className="callout">
            <strong>Start with what you know</strong>
            <p>
              One record per investment. All numbers and quality evidence start
              Unknown. Add them in the investment evidence editor; no ROI is
              fabricated.
            </p>
            <label className="field">
              Review month
              <input
                type="month"
                aria-label="Blank review month"
                value={setup.defaultMonth}
                onChange={(e) =>
                  changeSetup({ ...setup, defaultMonth: e.target.value })
                }
              />
            </label>
          </div>
        ) : (
          <>
            <label className="upload-box">
              <Upload size={23} />
              <strong>Choose CSV or JSON file</strong>
              <span>Up to 2 MB. Preview before replacing data.</span>
              <input
                aria-label="Upload company dataset"
                type="file"
                accept=".json,.csv,application/json,text/csv"
                onChange={(e) => void upload(e.target.files?.[0])}
              />
            </label>
            {fileError && (
              <p role="alert" className="error">
                {fileError}
              </p>
            )}
            <div className="row wrap">
              <button
                className="text-button"
                disabled={!csvContext}
                onClick={() =>
                  download(
                    "company-monthly-template.csv",
                    businessCSVTemplate(csvContext, setup.defaultMonth),
                    "text/csv",
                  )
                }
              >
                <Download size={16} />
                Download company CSV template
              </button>
              <details>
                <summary>Developer examples</summary>
                <div className="row wrap">
                  <button
                    className="text-button"
                    onClick={() =>
                      download(
                        "northwind-demo.json",
                        JSON.stringify(createDemoBundle(), null, 2),
                        "application/json",
                      )
                    }
                  >
                    <FileJson size={16} />
                    Demo JSON example
                  </button>
                  <button
                    className="text-button"
                    onClick={() =>
                      download(
                        "northwind-metrics-template.csv",
                        exportCSV(createDemoBundle()),
                        "text/csv",
                      )
                    }
                  >
                    <Download size={16} />
                    Northwind CSV example
                  </button>
                </div>
              </details>
            </div>
            <label className="field">
              {format === "csv" ? "Paste monthly CSV" : "Advanced dataset JSON"}
              <textarea
                aria-label="Dataset contents"
                className="data-input"
                spellCheck={false}
                placeholder={
                  format === "csv"
                    ? "investment,month,licensed_seats,active_users,subscription_gbp\nSupport assistant,2026-11,20,12,400"
                    : "Paste a canonical JSON bundle with company, departments, tools, investments and records."
                }
                value={state.draft}
                onChange={(e) => {
                  update((s) => ({
                    ...s,
                    draft: e.target.value,
                    draftFormat: format,
                  }));
                  reset();
                }}
              />
            </label>
          </>
        )}
        {!blankReview && format === "csv" && (
          <>
            {target === "new" && setupIssues.length > 0 && state.draft && (
              <div className="callout">
                <strong>Finish company setup to preview</strong>
                {setupIssues.map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
              </div>
            )}
            {columns.length > 0 && (
              <>
                <h3>Match your columns</h3>
                <p className="muted">
                  Common column names have visible suggestions you can change.
                  Check each meaning and unit; nothing is converted. A blank
                  cell stays Unknown. Use 0 only when you know it is zero.
                </p>
                <div className="table-scroll">
                  <table className="import-mapping-table">
                    <thead>
                      <tr>
                        <th>Your CSV column</th>
                        <th>Business meaning and unit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {columns.map((col) => (
                        <tr key={col}>
                          <td>{col}</td>
                          <td>
                            <select
                              aria-label={`Map ${col}`}
                              value={resolveCSVField(col, mappings)}
                              onChange={(e) => {
                                update((s) => ({
                                  ...s,
                                  mappings: {
                                    ...s.mappings,
                                    [col]: e.target.value,
                                  },
                                }));
                                reset();
                              }}
                            >
                              <option value="">Ignore this column</option>
                              {[...CSV_FIELDS, "source_note"].map((f) => (
                                <option key={f} value={f}>
                                  {BUSINESS_FIELD_LABELS[f] ?? f}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {csvContext && (
                  <div className="callout">
                    <h3>Match investment relationships</h3>
                    <p>
                      Rows must belong to a department and tool in{" "}
                      <strong>{csvContext.company_name}</strong>. Matching names
                      are suggested; review them before confirming.
                    </p>
                    {hasPilot ? (
                      labels.map((label) => (
                        <label className="field" key={label}>
                          CSV label: {label}
                          <select
                            aria-label={`Investment for ${label}`}
                            value={pilotMappings[label]}
                            onChange={(e) =>
                              changeSetup({
                                ...setup,
                                pilotMappings: {
                                  ...setup.pilotMappings,
                                  [label]: e.target.value,
                                },
                              })
                            }
                          >
                            <option value="">
                              Unmatched — isolate this row
                            </option>
                            {csvContext.pilots.map((p) => (
                              <option value={p.pilot_id} key={p.pilot_id}>
                                {p.name} /{" "}
                                {
                                  csvContext.teams.find(
                                    (t) => t.team_id === p.team_id,
                                  )?.department
                                }{" "}
                                /{" "}
                                {
                                  csvContext.tools.find(
                                    (t) => t.tool_id === p.tool_id,
                                  )?.name
                                }
                              </option>
                            ))}
                          </select>
                        </label>
                      ))
                    ) : (
                      <label className="field">
                        Investment for every row (no investment column)
                        <select
                          aria-label="Investment for every CSV row"
                          value={setup.defaultPilotId}
                          onChange={(e) =>
                            changeSetup({
                              ...setup,
                              defaultPilotId: e.target.value,
                            })
                          }
                        >
                          <option value="">Choose explicitly</option>
                          {csvContext.pilots.map((p) => (
                            <option key={p.pilot_id} value={p.pilot_id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {!hasMonth && (
                      <label className="field">
                        Month for every row (no month column)
                        <input
                          type="month"
                          aria-label="Month for every CSV row"
                          value={setup.defaultMonth}
                          onChange={(e) =>
                            changeSetup({
                              ...setup,
                              defaultMonth: e.target.value,
                            })
                          }
                        />
                      </label>
                    )}
                  </div>
                )}
                <details>
                  <summary>Time and quality definitions</summary>
                  <p>
                    Execution saved = baseline execution hours − current
                    execution hours, before review/rework. Additional
                    review/rework = current hours − baseline hours; signed
                    differences are valid. End-to-end net savings cannot be
                    mapped to execution saved and deducted again.
                  </p>
                  <p>
                    Quality counts are distinct checked tasks and confirmed
                    errors with comparable task and error definitions. Reopened
                    tasks alone do not establish errors or AI causation.
                  </p>
                  <p>
                    Scenarios use total correction minutes per distinct task and
                    baseline rework hours. Leave direct additional rework blank
                    when using this estimation group.
                  </p>
                </details>
                <div className="callout">
                  <h3>Source and input review</h3>
                  <p>
                    CSV sources are preserved. These fields fill missing sources
                    only; estimated and synthetic evidence keeps its
                    classification.
                  </p>
                  <div className="workspace-fields">
                    <label className="field">
                      Source reference
                      <input
                        aria-label="CSV fallback source reference"
                        placeholder="e.g. November ledger and usage export"
                        value={sourceRef}
                        onChange={(e) => {
                          setSourceRef(e.target.value);
                          reset();
                        }}
                      />
                    </label>
                    <label className="field">
                      Source type
                      <select
                        aria-label="CSV fallback source kind"
                        value={sourceKind}
                        onChange={(e) => {
                          setSourceKind(e.target.value as ProvenanceKind | "");
                          reset();
                        }}
                      >
                        <option value="">Choose explicitly</option>
                        <option value="observed">Observed</option>
                        <option value="estimated">Estimated</option>
                        <option value="assumed">Assumed</option>
                        <option value="synthetic">Synthetic demo</option>
                      </select>
                    </label>
                  </div>
                  <label className="field">
                    Collection or estimation note
                    <input
                      aria-label="CSV source note"
                      placeholder="How were these values collected?"
                      value={sourceNote}
                      onChange={(e) => {
                        setSourceNote(e.target.value);
                        reset();
                      }}
                    />
                  </label>
                  {sourceMissing && (
                    <p className="amber-text">
                      Some known inputs lack a source. Supply a source reference
                      and type before confirming.
                    </p>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      aria-label="Confirm CSV input review"
                      checked={confirmReview && sameActor}
                      onChange={(e) =>
                        check(setConfirmReview, e.target.checked)
                      }
                    />
                    I reviewed the CSV inputs, including disputed rows, and mark
                    them Confirmed.
                  </label>
                  <p className="small muted">
                    Unchecked rows remain Unreviewed and require investigation.
                    Confirmation is not audit certification.
                  </p>
                </div>
              </>
            )}
          </>
        )}
        {!blankReview && format === "json" && (
          <div className="callout">
            <strong>Advanced JSON defines its own company</strong>
            <p>
              Company and investment relationships come from the bundle, not the
              CSV target above. Blank/null stays Unknown. Source classifications
              and input review status are preserved. Monthly GBP, hours and
              minutes per task are required.
            </p>
          </div>
        )}
      </section>
      {preview && (
        <section className="panel" aria-labelledby="import-review-title">
          <h2 id="import-review-title">Review before replacing data</h2>
          {"error" in preview ? (
            <div className="notice red" role="alert">
              <AlertTriangle size={20} />
              <div>
                <strong>Import needs attention</strong>
                <p>{preview.error}</p>
                <p>Your active dataset has not changed.</p>
              </div>
            </div>
          ) : (
            result && (
              <>
                <div className="import-preview-summary">
                  <span>
                    <strong>
                      {result.bundle?.company_name ?? "Company setup invalid"}
                    </strong>
                  </span>
                  <span>
                    {result.validRows.length} valid / {result.coverage.total}{" "}
                    records
                  </span>
                  <Badge tone={bad ? "red" : "green"}>
                    {bad ? "Errors isolated" : "Ready for confirmation"}
                  </Badge>
                </div>
                {state.bundle && (
                  <p className="import-help">
                    Confirming replaces the active{" "}
                    <strong>{state.bundle.company_name}</strong> dataset with{" "}
                    <strong>
                      {result.bundle?.company_name ?? "this import"}
                    </strong>
                    . Export the active dataset below to retain a separate copy.
                  </p>
                )}
                {result.issues.length > 0 && (
                  <div className="validation-list" role="status">
                    {result.issues.map((issue, i) => (
                      <p
                        key={i}
                        className={
                          issue.severity === "error" ? "error" : "amber-text"
                        }
                      >
                        {issue.row ? `Row ${issue.row}` : "Company setup"} /{" "}
                        {BUSINESS_FIELD_LABELS[issue.field] ?? issue.field}:{" "}
                        {issue.message}
                      </p>
                    ))}
                  </div>
                )}
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Investment / month</th>
                        <th>Seats / active</th>
                        <th>Subscription</th>
                        <th>Execution saved</th>
                        <th>Additional review / rework</th>
                        <th>Evidence gaps</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.validRows.slice(0, 20).map((r) => (
                        <tr key={r.record_id}>
                          <td>
                            {result.bundle?.pilots.find(
                              (p) => p.pilot_id === r.pilot_id,
                            )?.name ?? r.pilot_id}
                            <small>{r.month}</small>
                          </td>
                          <td>
                            {r.seats ?? "Unknown"} /{" "}
                            {r.active_users ?? "Unknown"}
                          </td>
                          <td>{money(r.subscription_gbp)}</td>
                          <td>
                            {r.execution_hours_saved === null
                              ? "Unknown"
                              : `${r.execution_hours_saved} h`}
                          </td>
                          <td>
                            {r.review_hours_change === null
                              ? "Unknown"
                              : `${r.review_hours_change} h`}{" "}
                            /{" "}
                            {r.rework_hours_change === null
                              ? "Unknown"
                              : `${r.rework_hours_change} h`}
                          </td>
                          <td>
                            {unknownFieldCount(r)} core inputs Unknown
                            <small>{r.review_status}</small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {result.validRows.length > 20 && (
                  <p className="muted">
                    Showing the first 20 rows; all valid rows will be imported.
                  </p>
                )}
                {result.bundle && (
                  <details>
                    <summary>Review baselines and company thresholds</summary>
                    {result.bundle.pilots.map((p) => (
                      <div className="callout" key={p.pilot_id}>
                        <strong>{p.name}</strong>
                        <p>Comparison: {p.baseline_ref}</p>
                        {result
                          .bundle!.charter_clauses.filter(
                            (c) => c.pilot_id === p.pilot_id,
                          )
                          .map((c) => (
                            <p className="small" key={c.clause_id}>
                              {WORKSPACE_RULES.find((r) => r.key === c.rule_key)
                                ?.label ?? c.rule_key}
                              : {c.threshold ?? "Unknown"}{" "}
                              {c.threshold === null ? "" : c.unit}
                            </p>
                          ))}
                        {!result.bundle!.charter_clauses.some(
                          (c) => c.pilot_id === p.pilot_id,
                        ) && <p>Thresholds not configured — Unknown.</p>}
                      </div>
                    ))}
                  </details>
                )}
                <div className="confirm-grid import-confirmation">
                  <label>
                    <input
                      type="checkbox"
                      checked={sourceChecked && sameActor}
                      onChange={(e) =>
                        check(setSourceChecked, e.target.checked)
                      }
                    />
                    I reviewed the company/investment mapping, sources and
                    units. No unknown units were converted.
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={baselineChecked && sameActor}
                      onChange={(e) =>
                        check(setBaselineChecked, e.target.checked)
                      }
                    />
                    I reviewed the baseline and time evidence. Missing baselines
                    remain Unknown; before/after differences do not establish
                    causality.
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={rulesChecked && sameActor}
                      onChange={(e) => check(setRulesChecked, e.target.checked)}
                    />
                    I reviewed the company thresholds, including Unknown limits.
                    Demo policy is not an industry benchmark.
                  </label>
                  {hasTime && (
                    <label>
                      <input
                        type="checkbox"
                        aria-label="Confirm execution stage savings"
                        checked={grossExecution && sameActor}
                        onChange={(e) =>
                          check(setGrossExecution, e.target.checked)
                        }
                      />
                      Execution savings are gross execution-stage hours, before
                      review/rework. These stages do not overlap with each other
                      or other costs. End-to-end net hours require a stage
                      breakdown.
                    </label>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      aria-label="Confirm allocated monthly costs"
                      checked={allocatedCosts && sameActor}
                      onChange={(e) =>
                        check(setAllocatedCosts, e.target.checked)
                      }
                    />
                    Finance has confirmed fees are GBP for this month, shared
                    bills are already allocated without overlap, and
                    setup/training is the amount assigned to this month only.
                  </label>
                  <label className="field">
                    Cost allocation basis (optional)
                    <input
                      aria-label="Cost allocation basis"
                      placeholder="e.g. Shared bill split 60/40; setup allocated over 12 months"
                      value={allocationNote}
                      onChange={(e) => {
                        setAllocationNote(e.target.value);
                        setAllocatedCosts(false);
                      }}
                    />
                  </label>
                  {!allocatedCosts && (
                    <p className="amber-text">
                      Cost allocation is not confirmed. Valid rows may be
                      loaded, but the portfolio will remain Partial and cannot
                      support a complete company verdict.
                    </p>
                  )}
                  {bad && (
                    <label>
                      <input
                        type="checkbox"
                        checked={allowPartial && sameActor}
                        onChange={(e) =>
                          check(setAllowPartial, e.target.checked)
                        }
                      />
                      Import valid rows only and mark the portfolio Partial.
                      Invalid rows remain isolated in this preview.
                    </label>
                  )}
                </div>
                {actor && (
                  <p className="small muted">
                    Confirmation recorded as {actor.name}, {actor.role}. This
                    local demo identity is not authenticated access.
                  </p>
                )}
                <button
                  className="button primary"
                  disabled={!ready}
                  onClick={() => {
                    if (result.bundle)
                      onConfirm(
                        { ...result.bundle, metric_records: result.validRows },
                        result.coverage.partial || !allocatedCosts,
                        result.coverage.total,
                        {
                          allocatedCosts,
                          grossExecution: !hasTime || grossExecution,
                          allocationNote: allocationNote.trim(),
                        },
                      );
                  }}
                >
                  <CheckCircle2 size={17} />
                  Confirm dataset
                </button>
                <details>
                  <summary>Advanced import audit</summary>
                  <p>
                    Version: {result.bundle?.dataset_version}. Record
                    references:{" "}
                    {result.validRows.map((r) => r.record_id).join(", ")}
                  </p>
                  <p>
                    Raw field keys and invalid rows remain in the
                    uploaded/pasted data. Confirming valid rows does not repair
                    excluded values.
                  </p>
                </details>
              </>
            )
          )}
        </section>
      )}
      {state.bundle && (
        <section className="panel">
          <div className="row between wrap">
            <div>
              <h2>Active dataset</h2>
              <p>
                {state.bundle.company_name}:{" "}
                {state.bundle.metric_records.length} loaded records. Draft
                changes do not alter these results.
              </p>
            </div>
            <button
              className="button secondary"
              onClick={() =>
                download(
                  "company-dataset.json",
                  JSON.stringify(state.bundle, null, 2),
                  "application/json",
                )
              }
            >
              <Download size={16} />
              Export active dataset
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
