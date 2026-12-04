import {
  parseCSV,
  readCSV,
  resolveCSVField,
  validateBundle,
  validateThreshold,
  CSV_FIELDS,
  CSV_ALIASES,
} from "../../shared/domain";
import type { Bundle, CsvMapping, MetricRecord, RuleKey } from "../../shared/domain";

export const WORKSPACE_RULES: Array<{
  key: RuleKey;
  label: string;
  unit: string;
}> = [
  { key: "adoption_min_pct", label: "Minimum seat adoption", unit: "%" },
  { key: "max_error_rate_pct", label: "Maximum current error rate", unit: "%" },
  {
    key: "max_error_increase_pp",
    label: "Maximum error-rate increase",
    unit: "pp",
  },
  {
    key: "min_checked_per_group",
    label: "Minimum checked tasks in each period",
    unit: "tasks/group",
  },
  {
    key: "max_critical_errors",
    label: "Maximum critical-error tasks",
    unit: "critical tasks",
  },
];
export interface WorkspaceRelationship {
  id: string;
  name: string;
  department: string;
  tool: string;
  category: string;
  vendor: string;
  startDate: string;
  baseline: string;
  thresholds: Record<RuleKey, string>;
}
export interface WorkspaceDraft {
  companyName: string;
  relationships: WorkspaceRelationship[];
  pilotMappings: Record<string, string>;
  defaultPilotId: string;
  defaultMonth: string;
}
export function createWorkspaceRelationship(
  id: string = crypto.randomUUID(),
): WorkspaceRelationship {
  return {
    id,
    name: "",
    department: "",
    tool: "",
    category: "",
    vendor: "",
    startDate: "",
    baseline: "",
    thresholds: Object.fromEntries(
      WORKSPACE_RULES.map((r) => [r.key, ""]),
    ) as Record<RuleKey, string>,
  };
}
export function createWorkspaceDraft(): WorkspaceDraft {
  return {
    companyName: "",
    relationships: [createWorkspaceRelationship()],
    pilotMappings: {},
    defaultPilotId: "",
    defaultMonth: "",
  };
}
export function workspaceErrors(draft: WorkspaceDraft): string[] {
  const errors: string[] = [];
  if (!draft.companyName.trim()) errors.push("Enter the company name.");
  if (!draft.relationships.length)
    errors.push("Add at least one department and tool relationship.");
  const names = new Set<string>();
  const ids = new Set<string>();
  draft.relationships.forEach((r, i) => {
    const prefix = `Investment ${i + 1}`;
    if (!r.name.trim())
      errors.push(
        `${prefix}: enter an investment name used to identify this department and tool.`,
      );
    if (names.has(r.name.trim().toLowerCase()))
      errors.push(
        `${prefix}: investment names must be unique within the company.`,
      );
    names.add(r.name.trim().toLowerCase());
    if (!r.id.trim() || ids.has(r.id))
      errors.push(`${prefix}: relationship identity is invalid.`);
    ids.add(r.id);
    if (!r.department.trim()) errors.push(`${prefix}: enter a department.`);
    if (!r.tool.trim()) errors.push(`${prefix}: enter the AI tool name.`);
    const date = new Date(`${r.startDate}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(r.startDate) ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== r.startDate
    )
      errors.push(`${prefix}: choose a valid start date.`);
    for (const rule of WORKSPACE_RULES) {
      const raw = r.thresholds[rule.key];
      if (
        raw.trim() &&
        (!/^\d+(?:\.\d+)?$/.test(raw.trim()) ||
          validateThreshold(rule.key, Number(raw)))
      )
        errors.push(
          `${prefix}: ${rule.label} needs a valid ${rule.unit} threshold, or leave it blank for Unknown.`,
        );
    }
  });
  return errors;
}
/** New company context is built solely from the entered company and relationships. */
export function buildWorkspaceBundle(draft: WorkspaceDraft): Bundle {
  const errors = workspaceErrors(draft);
  if (errors.length) throw Error(errors.join(" "));
  const teams: Bundle["teams"] = [],
    tools: Bundle["tools"] = [];
  const teamFor = new Map<string, string>(),
    toolFor = new Map<string, string>();
  const pilots = draft.relationships.map((r) => {
    const department = r.department.trim(),
      tool = r.tool.trim();
    const teamKey = department.toLowerCase(),
      toolKey = `${tool.toLowerCase()}/${r.vendor.trim().toLowerCase()}`;
    let teamId = teamFor.get(teamKey),
      toolId = toolFor.get(toolKey);
    if (!teamId) {
      teamId = `team-${r.id}`;
      teamFor.set(teamKey, teamId);
      teams.push({
        team_id: teamId,
        name: department,
        department,
        headcount: null,
      });
    }
    if (!toolId) {
      toolId = `tool-${r.id}`;
      toolFor.set(toolKey, toolId);
      tools.push({
        tool_id: toolId,
        name: tool,
        category: r.category.trim() || "Not specified",
        vendor: r.vendor.trim() || null,
      });
    }
    return {
      pilot_id: `pilot-${r.id}`,
      team_id: teamId,
      tool_id: toolId,
      name: r.name.trim(),
      start_date: r.startDate,
      baseline_ref:
        r.baseline.trim() || "Unknown — comparison baseline not yet provided",
      charter_version: "company-policy-v1",
    };
  });
  return {
    dataset_version: "company-import-v1",
    company_name: draft.companyName.trim(),
    teams,
    tools,
    pilots,
    charter_clauses: draft.relationships.flatMap((r) =>
      WORKSPACE_RULES.map((rule) => ({
        clause_id: `clause-${r.id}-${rule.key}`,
        pilot_id: `pilot-${r.id}`,
        version: "company-policy-v1",
        topic: "Company review threshold",
        text: `${rule.label}: ${r.thresholds[rule.key].trim() ? `${r.thresholds[rule.key].trim()} ${rule.unit}, supplied during company setup.` : "not configured; remains Unknown."}`,
        rule_key: rule.key,
        threshold: r.thresholds[rule.key].trim()
          ? Number(r.thresholds[rule.key])
          : null,
        unit: rule.unit,
      })),
    ),
    metric_records: [],
    ticket_samples: [],
  };
}
export const BUSINESS_FIELD_LABELS: Record<string, string> = {
  record_id: "Source row reference (optional)",
  pilot_id: "Investment / department-tool label",
  month: "Month (YYYY-MM)",
  seats: "Licensed seats",
  active_users: "Active users",
  sessions: "Usage sessions",
  subscription_gbp: "Subscription (£/month)",
  api_gbp: "API fees (£/month)",
  other_ai_gbp: "Other AI fees (£/month)",
  setup_training_allocated_gbp: "Allocated setup & training (£/month)",
  labour_rate_gbp: "Labour cost (£/hour)",
  execution_hours_saved: "Execution time saved (hours)",
  review_hours_change: "Additional review time (hours)",
  rework_hours_change: "Additional rework time (hours)",
  baseline_errors: "Baseline tasks with errors",
  baseline_checked: "Baseline tasks checked",
  current_errors: "Current tasks with errors",
  current_checked: "Current tasks checked",
  critical_errors: "Current critical-error tasks",
  quality_definition_id: "Quality definition / sample label",
  quality_comparable: "Comparable quality samples (true/false)",
  baseline_rework_hours: "Baseline rework (hours)",
  current_correction_count: "Current distinct correction tasks",
  rework_minutes_low: "Low correction time (minutes/task)",
  rework_minutes_base: "Base correction time (minutes/task)",
  rework_minutes_high: "High correction time (minutes/task)",
  review_status: "Input review status",
  source_ref: "Source reference",
  source_kind: "Source type (observed/estimated/assumed/synthetic)",
  source_note: "Evidence / collection note",
};
export function csvInvestmentLabels(
  text: string,
  mappings: CsvMapping,
): string[] {
  const { headers, rows } = readCSV(text);
  const index = headers.findIndex(
    (h) => resolveCSVField(h, mappings) === "pilot_id",
  );
  return index < 0
    ? []
    : [...new Set(rows.map((r) => r[index].trim()).filter(Boolean))];
}
/** IDs are generated only for missing source row IDs; numbers and policy are never invented. */
export function parseBusinessCSV(
  text: string,
  mappings: CsvMapping,
  context: Bundle | null,
  options: {
    pilotMappings?: Record<string, string>;
    defaultPilotId?: string;
    defaultMonth?: string;
  } = {},
): Bundle {
  if (!context)
    throw Error(
      "Choose the active company or complete new-company setup before previewing a CSV.",
    );
  const ids = new Set(context.pilots.map((p) => p.pilot_id));
  for (const id of Object.values(options.pilotMappings ?? {}))
    if (id && !ids.has(id))
      throw Error(
        "An investment mapping points outside the selected company. Choose a listed investment.",
      );
  if (options.defaultPilotId && !ids.has(options.defaultPilotId))
    throw Error("Select an investment belonging to this company.");
  const { headers } = readCSV(text);
  if (
    headers.some(
      (h) =>
        /(?:\bnet\b|\bend to end\b|\btotal hours saved\b|\bhours saved after (?:review|rework)\b)/.test(
          normalizeBusinessHeader(h).replaceAll("_", " "),
        ) && resolveCSVField(h, mappings) === "execution_hours_saved",
    )
  )
    throw Error(
      "End-to-end net hours cannot be imported as execution-stage savings. Request separate execution, review and rework hours before mapping this column.",
    );
  const hasPilot = headers.some(
    (h) => resolveCSVField(h, mappings) === "pilot_id",
  );
  const hasMonth = headers.some(
    (h) => resolveCSVField(h, mappings) === "month",
  );
  if (!hasPilot && !options.defaultPilotId)
    throw Error(
      "Map an investment column, or explicitly choose one investment for every CSV row.",
    );
  const bundle = parseCSV(text, mappings, context);
  bundle.metric_records = bundle.metric_records.map((r, i) => {
    const label = String(r.pilot_id ?? "").trim();
    const pilot_id = hasPilot
      ? Object.prototype.hasOwnProperty.call(options.pilotMappings ?? {}, label)
        ? options.pilotMappings![label]
        : label
      : options.defaultPilotId!;
    const month = hasMonth ? r.month : options.defaultMonth || "";
    const { source_note, ...record } = r as typeof r & {
      source_note?: unknown;
    };
    const note = typeof source_note === "string" ? source_note.trim() : "";
    return {
      ...record,
      provenance: note
        ? Object.fromEntries(
            Object.entries(record.provenance).map(([field, source]) => [
              field,
              { ...source, note },
            ]),
          )
        : record.provenance,
      pilot_id,
      month,
      record_id: r.record_id?.trim() || `import-${pilot_id}-${month}-${i + 1}`,
    };
  });
  return bundle;
}
export function createBlankMonthlyBundle(
  context: Bundle,
  month: string,
): Bundle {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    throw Error("Choose the month for this review.");
  const columns = "pilot_id,month";
  const text = [
    columns,
    ...context.pilots.map((p) => `${p.pilot_id},${month}`),
  ].join("\n");
  const result = validateBundle(parseBusinessCSV(text, {}, context));
  if (!result.bundle || result.issues.some((i) => i.severity === "error"))
    throw Error("The company setup could not create a monthly review.");
  return result.bundle;
}
export function businessCSVTemplate(
  context: Bundle | null,
  month = "",
): string {
  const esc = (s: string) => `"${s.replaceAll('"', '""')}"`;
  const header =
    "investment,month,licensed_seats,active_users,subscription_gbp,api_gbp,other_ai_gbp,setup_training_allocated_gbp,labour_rate_gbp,execution_hours_saved,review_hours_change,rework_hours_change,source_ref,source_kind";
  return [
    header,
    ...(context?.pilots ?? []).map((p) =>
      [esc(p.name), month, ...Array(12).fill("")].join(","),
    ),
  ].join("\n");
}
export function suggestedBusinessMappings(headers: string[]): CsvMapping {
  const aliases: Record<string, string> = {
    ...CSV_ALIASES,
    investment: "pilot_id",
    pilot_name: "pilot_id",
    department: "pilot_id",
    department_name: "pilot_id",
    business_unit: "pilot_id",
    team: "pilot_id",
    team_name: "pilot_id",
    department_tool: "pilot_id",
    investment_name: "pilot_id",
    licensed_seats: "seats",
    paid_seats: "seats",
    paid_seats_count: "seats",
    licensed_seats_count: "seats",
    active_users_count: "active_users",
    active_seats: "active_users",
    active_seats_count: "active_users",
    reporting_month: "month",
    reporting_month_yyyy_mm: "month",
    month_yyyy_mm: "month",
    subscription_cost: "subscription_gbp",
    monthly_subscription: "subscription_gbp",
    subscription_cost_gbp_month: "subscription_gbp",
    ai_subscription_cost_gbp_month: "subscription_gbp",
    subscription_gbp_month: "subscription_gbp",
    api_fees: "api_gbp",
    api_cost_gbp_month: "api_gbp",
    ai_api_cost_gbp_month: "api_gbp",
    api_fees_gbp_month: "api_gbp",
    other_ai_cost_gbp_month: "other_ai_gbp",
    other_ai_fees_gbp_month: "other_ai_gbp",
    allocated_setup_and_training_gbp_month: "setup_training_allocated_gbp",
    allocated_setup_training_gbp_month: "setup_training_allocated_gbp",
    setup_training_allocated_gbp_month: "setup_training_allocated_gbp",
    labour_cost_per_hour: "labour_rate_gbp",
    labour_cost_rate_gbp_hour: "labour_rate_gbp",
    labor_cost_rate_gbp_hour: "labour_rate_gbp",
    hourly_rate_gbp_hour: "labour_rate_gbp",
    hours_saved: "execution_hours_saved",
    gross_execution_hours_saved: "execution_hours_saved",
    gross_execution_hours_saved_hours_month: "execution_hours_saved",
    execution_hours_saved_hours_month: "execution_hours_saved",
    additional_review_hours: "review_hours_change",
    additional_review_hours_vs_baseline_hours_month: "review_hours_change",
    additional_review_hours_hours_month: "review_hours_change",
    additional_rework_hours: "rework_hours_change",
    additional_rework_hours_vs_baseline_hours_month: "rework_hours_change",
    additional_rework_hours_hours_month: "rework_hours_change",
    baseline_errors_distinct_tasks: "baseline_errors",
    baseline_qa_checked_distinct_tasks: "baseline_checked",
    baseline_checked_distinct_tasks: "baseline_checked",
    current_errors_distinct_tasks: "current_errors",
    current_qa_checked_distinct_tasks: "current_checked",
    current_checked_distinct_tasks: "current_checked",
    confirmed_critical_errors_distinct_tasks: "critical_errors",
    critical_errors_distinct_tasks: "critical_errors",
    comparable_qa_samples: "quality_comparable",
    quality_samples_comparable: "quality_comparable",
    quality_definition: "quality_definition_id",
    error_definition: "quality_definition_id",
    evidence_classification: "source_kind",
    evidence_type: "source_kind",
    source_type: "source_kind",
    source_reference: "source_ref",
    evidence_reference: "source_ref",
    evidence_note: "source_note",
    collection_note: "source_note",
  };
  const canonical = new Set<string>(CSV_FIELDS);
  return Object.fromEntries(
    headers.flatMap((h) => {
      const normalized = normalizeBusinessHeader(h);
      const target = Object.prototype.hasOwnProperty.call(aliases, normalized)
        ? aliases[normalized]
        : canonical.has(normalized)
          ? normalized
          : "";
      return target ? [[h, target]] : [];
    }),
  );
}
/** Normalizes spelling only. Explicit unit tokens remain, so USD/week never becomes GBP/month. */
function normalizeBusinessHeader(header: string): string {
  return header
    .normalize("NFKC")
    .replaceAll("£", " GBP ")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_(gbp|hours)_per_(month|hour)$/, "_$1_$2");
}
export function unknownFieldCount(record: MetricRecord): number {
  return [
    record.seats,
    record.active_users,
    record.subscription_gbp,
    record.api_gbp,
    record.other_ai_gbp,
    record.setup_training_allocated_gbp,
    record.labour_rate_gbp,
    record.execution_hours_saved,
    record.review_hours_change,
    record.rework_hours_change,
    record.baseline_checked,
    record.current_checked,
  ].filter((v) => v === null).length;
}
