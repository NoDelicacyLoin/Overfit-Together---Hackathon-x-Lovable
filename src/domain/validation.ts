import type {
  Bundle,
  CharterClause,
  CsvMapping,
  MetricRecord,
  Provenance,
  ProvenanceKind,
  RuleKey,
  ValidationIssue,
  ValidationResult,
} from "./types";

export const NUMERIC_FIELDS = [
  "seats",
  "active_users",
  "sessions",
  "subscription_gbp",
  "api_gbp",
  "other_ai_gbp",
  "setup_training_allocated_gbp",
  "labour_rate_gbp",
  "execution_hours_saved",
  "review_hours_change",
  "rework_hours_change",
  "baseline_errors",
  "baseline_checked",
  "current_errors",
  "current_checked",
  "critical_errors",
  "baseline_rework_hours",
  "current_correction_count",
] as const;
/** Only canonical evidence inputs participate; transport columns and record metadata do not. */
export const CANONICAL_INPUT_FIELDS = [
  ...NUMERIC_FIELDS,
  "quality_definition_id",
  "quality_comparable",
  "rework_minutes_scenarios",
  "time_sample_sizes",
  "time_comparability_note",
] as const;
export type CanonicalInputField = (typeof CANONICAL_INPUT_FIELDS)[number];

export function providedInputFields(
  record: Partial<MetricRecord>,
): CanonicalInputField[] {
  return CANONICAL_INPUT_FIELDS.filter((field) => {
    const value = record[field];
    return (
      value !== null &&
      value !== undefined &&
      (typeof value !== "string" || value.trim() !== "")
    );
  });
}

export function hasValidProvenance(source: unknown): source is Provenance {
  if (!source || typeof source !== "object" || Array.isArray(source))
    return false;
  const entry = source as Record<string, unknown>;
  return (
    typeof entry.kind === "string" &&
    ["observed", "estimated", "assumed", "synthetic"].includes(entry.kind) &&
    typeof entry.source_ref === "string" &&
    entry.source_ref.trim() !== "" &&
    typeof entry.note === "string"
  );
}

export function missingInputSources(
  record: Partial<MetricRecord>,
): CanonicalInputField[] {
  return providedInputFields(record).filter(
    (field) => !hasValidProvenance(record.provenance?.[field]),
  );
}

export const RULE_UNITS: Record<RuleKey, readonly string[]> = {
  adoption_min_pct: ["%"],
  max_error_increase_pp: ["pp"],
  max_error_rate_pct: ["%"],
  min_checked_per_group: ["tasks/group", "tasks"],
  max_critical_errors: ["critical tasks", "tasks"],
};

/** Units are checked, never guessed or converted from fractions or rates. */
export function validateClauseUnit(
  rule_key: unknown,
  unit: unknown,
): string | null {
  if (
    typeof rule_key !== "string" ||
    !Object.prototype.hasOwnProperty.call(RULE_UNITS, rule_key)
  )
    return "A supported structured rule_key is required.";
  const allowed = RULE_UNITS[rule_key as RuleKey];
  return typeof unit === "string" && allowed.includes(unit.trim())
    ? null
    : `${rule_key} requires ${allowed.join(" or ")}; unsupported units are not automatically converted.`;
}
const countFields = new Set([
  "seats",
  "active_users",
  "sessions",
  "baseline_errors",
  "baseline_checked",
  "current_errors",
  "current_checked",
  "critical_errors",
  "current_correction_count",
]);
const signedFields = new Set([
  "execution_hours_saved",
  "review_hours_change",
  "rework_hours_change",
]);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const identifier = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const validDate = (value: unknown): boolean => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};
const validMonth = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export function validateRecord(
  input: unknown,
  row: number | null = null,
): { record?: MetricRecord; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const issue = (
    field: string,
    code: string,
    message: string,
    severity: "error" | "warning" = "error",
  ) =>
    issues.push({
      row,
      record_id:
        object(input) && typeof input.record_id === "string"
          ? input.record_id
          : undefined,
      field,
      code,
      message,
      severity,
    });
  if (!object(input)) {
    issue("record", "invalid_shape", "A metric record must be an object.");
    return { issues };
  }
  const normalized: Record<string, unknown> = { ...input };
  for (const field of ["record_id", "pilot_id"])
    if (!identifier(input[field]))
      issue(field, "missing_key", `${field} is required.`);
  if (!validMonth(input.month))
    issue(
      "month",
      "invalid_month",
      "month must be YYYY-MM with a valid calendar month.",
    );
  for (const field of NUMERIC_FIELDS) {
    const value = input[field];
    if (value === undefined || value === null || value === "") {
      normalized[field] = null;
      continue;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      issue(
        field,
        "invalid_number",
        `${field} must be a finite number or null; units must be confirmed.`,
      );
      continue;
    }
    if (!signedFields.has(field) && value < 0)
      issue(field, "negative_input", `${field} cannot be negative.`);
    if (field === "labour_rate_gbp" && value <= 0)
      issue(
        field,
        "invalid_rate",
        "labour_rate_gbp must be greater than zero.",
      );
    if (countFields.has(field) && !Number.isSafeInteger(value))
      issue(
        field,
        "invalid_count",
        `${field} must be a safely representable integer.`,
      );
  }
  for (const field of ["quality_comparable"]) {
    const value = input[field];
    normalized[field] = value === undefined || value === "" ? null : value;
    if (normalized[field] !== null && typeof normalized[field] !== "boolean")
      issue(
        field,
        "invalid_boolean",
        `${field} must be true, false or null; text is not a JSON boolean.`,
      );
  }
  for (const field of ["quality_definition_id", "time_comparability_note"]) {
    const value = input[field];
    normalized[field] =
      typeof value === "string"
        ? value.trim() || null
        : value === undefined
          ? null
          : value;
    if (normalized[field] !== null && typeof normalized[field] !== "string")
      issue(field, "invalid_text", `${field} must be text or null.`);
  }
  if (
    typeof normalized.seats === "number" &&
    typeof normalized.active_users === "number" &&
    normalized.active_users > normalized.seats
  )
    issue(
      "active_users",
      "active_exceeds_seats",
      "active_users cannot exceed seats in the same month.",
    );
  for (const period of ["baseline", "current"]) {
    const errors = normalized[`${period}_errors`],
      checked = normalized[`${period}_checked`];
    if (
      typeof errors === "number" &&
      typeof checked === "number" &&
      errors > checked
    )
      issue(
        `${period}_errors`,
        "errors_exceed_checked",
        "Distinct erroneous tasks cannot exceed distinct checked tasks.",
      );
  }
  if (
    input.net_hours !== undefined ||
    input.net_hours_saved !== undefined ||
    input.total_hours_saved !== undefined
  )
    issue(
      "execution_hours_saved",
      "net_hours_not_stage_input",
      "Net hours cannot be imported as execution hours alongside review/rework. Supply disjoint S/R/W stages, or leave unknown.",
    );
  const scenario = input.rework_minutes_scenarios;
  normalized.rework_minutes_scenarios =
    scenario === undefined || scenario === "" ? null : scenario;
  if (normalized.rework_minutes_scenarios !== null) {
    if (
      !object(scenario) ||
      ["low", "base", "high"].some(
        (key) =>
          typeof scenario[key] !== "number" ||
          !Number.isFinite(scenario[key]) ||
          (scenario[key] as number) < 0,
      )
    )
      issue(
        "rework_minutes_scenarios",
        "invalid_scenarios",
        "Provide finite nonnegative low/base/high total correction minutes.",
      );
    else if (
      (scenario.low as number) > (scenario.base as number) ||
      (scenario.base as number) > (scenario.high as number)
    )
      issue(
        "rework_minutes_scenarios",
        "unordered_scenarios",
        "Scenario minutes must satisfy low ≤ base ≤ high.",
      );
    if (
      normalized.baseline_rework_hours === null ||
      normalized.current_correction_count === null
    )
      issue(
        "rework_minutes_scenarios",
        "missing_scenario_basis",
        "Scenarios require baseline_rework_hours and current_correction_count.",
      );
    if (normalized.rework_hours_change !== null)
      issue(
        "rework_hours_change",
        "conflicting_rework_sources",
        "Choose direct W or the rework estimation group; neither is silently preferred.",
      );
  }
  // A complete estimation group is a competing time source even without an approved range.
  if (
    normalized.rework_hours_change !== null &&
    normalized.baseline_rework_hours !== null &&
    normalized.current_correction_count !== null &&
    normalized.rework_minutes_scenarios === null
  )
    issue(
      "rework_hours_change",
      "ambiguous_rework_basis",
      "Direct W and a rework estimation group need an explicit single-source choice.",
    );
  normalized.time_sample_sizes = input.time_sample_sizes ?? null;
  if (
    normalized.time_sample_sizes !== null &&
    (!object(input.time_sample_sizes) ||
      ["baseline", "current"].some(
        (key) =>
          !Number.isSafeInteger(
            input.time_sample_sizes &&
              (input.time_sample_sizes as Record<string, unknown>)[key],
          ) ||
          Number((input.time_sample_sizes as Record<string, unknown>)[key]) <=
            0,
      ))
  )
    issue(
      "time_sample_sizes",
      "invalid_sample_sizes",
      "Time sample sizes must be positive integers for both groups.",
    );
  const review = input.review_status ?? "unreviewed";
  normalized.review_status = review;
  if (!["confirmed", "unreviewed", "disputed"].includes(String(review)))
    issue(
      "review_status",
      "invalid_review_status",
      "review_status must be unreviewed, confirmed or disputed.",
    );
  const provenance: Record<string, Provenance> = {};
  if (input.provenance !== undefined && !object(input.provenance))
    issue(
      "provenance",
      "invalid_provenance",
      "provenance must be an object keyed by field.",
    );
  if (object(input.provenance))
    for (const [key, source] of Object.entries(input.provenance)) {
      if (!hasValidProvenance(source))
        issue(
          `provenance.${key}`,
          "invalid_provenance",
          "Each provenance entry requires a supported kind, source_ref and note.",
        );
      else provenance[key] = source as unknown as Provenance;
    }
  normalized.provenance = provenance;
  const missing = missingInputSources(normalized as unknown as MetricRecord);
  if (missing.length)
    issue(
      "provenance",
      "source_confirmation_required",
      `Confirm sources for: ${missing.join(", ")}.`,
      "warning",
    );
  if (review !== "confirmed")
    issue(
      "review_status",
      "review_required",
      "Imported inputs require human confirmation before a complete company verdict.",
      "warning",
    );
  return {
    record: issues.some((i) => i.severity === "error")
      ? undefined
      : (normalized as unknown as MetricRecord),
    issues,
  };
}

export function validateBundle(input: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!object(input))
    return {
      validRows: [],
      issues: [
        {
          row: null,
          field: "bundle",
          code: "invalid_shape",
          severity: "error",
          message: "Upload a canonical JSON object with entity arrays.",
        },
      ],
      coverage: { valid: 0, total: 0, percent: 0, partial: true },
    };
  const global = (field: string, code: string, message: string) =>
    issues.push({ row: null, field, code, message, severity: "error" });
  for (const name of ["dataset_version", "company_name"])
    if (!identifier(input[name]))
      global(name, "missing_key", `${name} is required.`);
  for (const name of [
    "teams",
    "tools",
    "pilots",
    "metric_records",
    "charter_clauses",
    "ticket_samples",
  ])
    if (!Array.isArray(input[name]))
      global(
        name,
        "missing_array",
        `${name} must be an array (empty arrays are allowed for clauses and ticket samples).`,
      );
  const teams = Array.isArray(input.teams) ? input.teams : [],
    tools = Array.isArray(input.tools) ? input.tools : [],
    pilots = Array.isArray(input.pilots) ? input.pilots : [],
    clauses = Array.isArray(input.charter_clauses) ? input.charter_clauses : [],
    tickets = Array.isArray(input.ticket_samples) ? input.ticket_samples : [];
  for (const [name, entities, idKey, required] of [
    ["teams", teams, "team_id", ["name", "department"]],
    ["tools", tools, "tool_id", ["name", "category"]],
    [
      "pilots",
      pilots,
      "pilot_id",
      ["team_id", "tool_id", "name", "baseline_ref", "charter_version"],
    ],
  ] as const) {
    const seen = new Set<string>();
    for (const entity of entities) {
      if (!object(entity) || !identifier(entity[idKey])) {
        global(name, "invalid_entity", `${name} requires ${idKey}.`);
        continue;
      }
      if (seen.has(entity[idKey] as string))
        global(
          name,
          "duplicate_entity",
          `Duplicate ${idKey}: ${entity[idKey]}.`,
        );
      seen.add(entity[idKey] as string);
      for (const field of required)
        if (!identifier(entity[field]))
          global(
            `${name}.${field}`,
            "missing_key",
            `${entity[idKey]} requires ${field}.`,
          );
      if (
        name === "teams" &&
        entity.headcount !== null &&
        entity.headcount !== undefined &&
        (typeof entity.headcount !== "number" ||
          !Number.isSafeInteger(entity.headcount) ||
          entity.headcount < 0)
      )
        global(
          "teams.headcount",
          "invalid_count",
          "headcount must be a nonnegative safely representable integer or null.",
        );
      if (name === "pilots" && !validDate(entity.start_date))
        global(
          "pilots.start_date",
          "invalid_date",
          `Invalid start date for ${entity[idKey]}.`,
        );
    }
  }
  const teamIds = new Set(teams.filter(object).map((t) => t.team_id)),
    toolIds = new Set(tools.filter(object).map((t) => t.tool_id)),
    pilotIds = new Set(pilots.filter(object).map((p) => p.pilot_id));
  for (const pilot of pilots.filter(object))
    if (!teamIds.has(pilot.team_id) || !toolIds.has(pilot.tool_id))
      global(
        "pilots",
        "unknown_reference",
        `Pilot ${pilot.pilot_id} references an unknown team or tool.`,
      );
  const ruleKeys = [
    "adoption_min_pct",
    "max_error_increase_pp",
    "max_error_rate_pct",
    "min_checked_per_group",
    "max_critical_errors",
  ];
  const clauseIds = new Set<string>(),
    structuredRules = new Set<string>();
  for (const clause of clauses) {
    if (
      !object(clause) ||
      ["clause_id", "pilot_id", "version", "topic", "text", "unit"].some(
        (k) => !identifier(clause[k]),
      ) ||
      !ruleKeys.includes(String(clause.rule_key))
    ) {
      global(
        "charter_clauses",
        "invalid_clause",
        "Clauses require identity, text, a supported rule_key, version and unit.",
      );
      continue;
    }
    if (!pilotIds.has(clause.pilot_id))
      global(
        "charter_clauses.pilot_id",
        "unknown_reference",
        "Clause references an unknown pilot.",
      );
    if (clauseIds.has(clause.clause_id as string))
      global(
        "charter_clauses.clause_id",
        "duplicate_entity",
        `Duplicate clause ID: ${clause.clause_id}.`,
      );
    clauseIds.add(clause.clause_id as string);
    const key = `${clause.pilot_id}/${clause.version}/${clause.rule_key}`;
    if (structuredRules.has(key))
      global(
        "charter_clauses.rule_key",
        "ambiguous_rule",
        `More than one threshold exists for ${key}.`,
      );
    structuredRules.add(key);
    const unitError = validateClauseUnit(clause.rule_key, clause.unit);
    if (unitError)
      global(
        "charter_clauses.unit",
        "invalid_rule_unit",
        `${clause.clause_id}: ${unitError}`,
      );
    if (
      clause.threshold !== null &&
      (typeof clause.threshold !== "number" ||
        !Number.isFinite(clause.threshold) ||
        clause.threshold < 0)
    )
      global(
        "charter_clauses.threshold",
        "invalid_threshold",
        "Threshold must be nonnegative and finite, or null for Unknown.",
      );
    if (
      ["min_checked_per_group", "max_critical_errors"].includes(
        String(clause.rule_key),
      ) &&
      clause.threshold !== null &&
      !Number.isSafeInteger(clause.threshold)
    )
      global(
        "charter_clauses.threshold",
        "invalid_count",
        "Sample and critical-task thresholds must be safe integers.",
      );
    if (
      [
        "adoption_min_pct",
        "max_error_rate_pct",
        "max_error_increase_pp",
      ].includes(String(clause.rule_key)) &&
      typeof clause.threshold === "number" &&
      clause.threshold > 100
    )
      global(
        "charter_clauses.threshold",
        "invalid_threshold",
        "Percentage and percentage-point thresholds cannot exceed 100.",
      );
  }
  const ticketIds = new Set<string>();
  for (const ticket of tickets) {
    if (
      !object(ticket) ||
      !identifier(ticket.ticket_id) ||
      !pilotIds.has(ticket.pilot_id) ||
      !["baseline", "current"].includes(String(ticket.period)) ||
      typeof ticket.excerpt !== "string" ||
      !["confirmed", "unreviewed", "disputed"].includes(
        String(ticket.review_status),
      )
    ) {
      global(
        "ticket_samples",
        "invalid_ticket",
        "Ticket samples require identity, a known pilot, period, excerpt and review status.",
      );
      continue;
    }
    if (ticketIds.has(ticket.ticket_id))
      global(
        "ticket_samples.ticket_id",
        "duplicate_entity",
        `Duplicate distinct ticket: ${ticket.ticket_id}.`,
      );
    ticketIds.add(ticket.ticket_id);
    for (const key of ["reopened", "correction_confirmed", "critical_error"])
      if (ticket[key] !== null && typeof ticket[key] !== "boolean")
        global(
          `ticket_samples.${key}`,
          "invalid_boolean",
          "Ticket flags must be true, false or null.",
        );
  }
  const rows = Array.isArray(input.metric_records) ? input.metric_records : [];
  const keyCounts = new Map<string, number>(),
    idCounts = new Map<string, number>();
  for (const item of rows.filter(object)) {
    const key = `${item.pilot_id}/${item.month}`;
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
    if (typeof item.record_id === "string")
      idCounts.set(item.record_id, (idCounts.get(item.record_id) ?? 0) + 1);
  }
  const validRows: MetricRecord[] = [];
  rows.forEach((row, index) => {
    const result = validateRecord(row, index + 1);
    issues.push(...result.issues);
    if (!result.record) return;
    const rec = result.record;
    const rowIssue = (field: string, code: string, message: string) =>
      issues.push({
        row: index + 1,
        record_id: rec.record_id,
        field,
        code,
        severity: "error",
        message,
      });
    if (!pilotIds.has(rec.pilot_id)) {
      rowIssue(
        "pilot_id",
        "unknown_reference",
        `Unknown pilot: ${rec.pilot_id}.`,
      );
      return;
    }
    if (keyCounts.get(`${rec.pilot_id}/${rec.month}`)! > 1) {
      rowIssue(
        "pilot_id+month",
        "duplicate_record",
        "Duplicate pilot/month rows are all quarantined; choose the intended source.",
      );
      return;
    }
    if (idCounts.get(rec.record_id)! > 1) {
      rowIssue(
        "record_id",
        "duplicate_record_id",
        "Record IDs must be unique.",
      );
      return;
    }
    validRows.push(rec);
  });
  const globalError = issues.some(
    (i) => i.row === null && i.severity === "error",
  );
  const partial = validRows.length !== rows.length || globalError;
  const bundle = globalError
    ? undefined
    : ({ ...input, metric_records: validRows } as unknown as Bundle);
  return {
    validRows,
    issues,
    coverage: {
      valid: validRows.length,
      total: rows.length,
      percent: rows.length ? (validRows.length / rows.length) * 100 : 0,
      partial,
    },
    bundle,
  };
}

export const CSV_ALIASES: Record<string, string> = {
  pilot: "pilot_id",
  period: "month",
  record: "record_id",
  subscription: "subscription_gbp",
  api_cost: "api_gbp",
  hourly_rate: "labour_rate_gbp",
  s: "execution_hours_saved",
  r: "review_hours_change",
  w: "rework_hours_change",
  active: "active_users",
  low_minutes: "rework_minutes_low",
  base_minutes: "rework_minutes_base",
  high_minutes: "rework_minutes_high",
};
export const CSV_FIELDS = [
  "record_id",
  "pilot_id",
  "month",
  ...NUMERIC_FIELDS,
  "quality_definition_id",
  "quality_comparable",
  "rework_minutes_low",
  "rework_minutes_base",
  "rework_minutes_high",
  "review_status",
  "source_ref",
  "source_kind",
] as const;

export function resolveCSVField(
  header: string,
  mapping: CsvMapping = {},
): string {
  if (Object.prototype.hasOwnProperty.call(mapping, header))
    return mapping[header];
  const target = CSV_ALIASES[header.toLowerCase()] ?? header;
  return (CSV_FIELDS as readonly string[]).includes(target) ? target : "";
}

/** Explicit CSV confirmation fills only missing provenance and never relabels sources. */
export function confirmCSVRecords(
  bundle: Bundle,
  options: {
    source_ref: string;
    source_kind: ProvenanceKind | "";
    note: string;
    confirm_review: boolean;
  },
): Bundle {
  const records = bundle.metric_records.map((record) => {
    const provenance = { ...record.provenance };
    if (options.source_ref.trim() && options.source_kind)
      for (const field of providedInputFields(record)) {
        if (!provenance[field])
          provenance[field] = {
            kind: options.source_kind,
            source_ref: options.source_ref.trim(),
            note:
              options.note.trim() ||
              "Source and canonical units confirmed by the user during CSV import.",
          };
      }
    return {
      ...record,
      provenance,
      review_status: options.confirm_review
        ? ("confirmed" as const)
        : record.review_status === "confirmed"
          ? ("unreviewed" as const)
          : record.review_status,
    };
  });
  return { ...bundle, metric_records: records };
}

export function validateThreshold(
  rule_key: RuleKey,
  value: number | null,
): string | null {
  if (value === null) return null;
  if (!Number.isFinite(value) || value < 0)
    return "Thresholds must be nonnegative finite values or blank for Unknown.";
  if (
    ["min_checked_per_group", "max_critical_errors"].includes(rule_key) &&
    !Number.isSafeInteger(value)
  )
    return "Sample and critical-task thresholds must be safe integers.";
  if (
    [
      "adoption_min_pct",
      "max_error_rate_pct",
      "max_error_increase_pp",
    ].includes(rule_key) &&
    value > 100
  )
    return "Percentage and percentage-point thresholds cannot exceed 100.";
  return null;
}

/** RFC-style quoting and strict booleans. Empty is unknown; a literal 0 stays known. */
export function readCSV(text: string): { headers: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  const clean = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (c === '"') {
      if (quoted && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (quoted || cell === "") quoted = !quoted;
      else throw new Error("Malformed CSV quote.");
    } else if (c === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (quoted) throw new Error("Unclosed quoted CSV cell.");
  if (cell || row.length) {
    row.push(cell);
    if (row.some((v) => v !== "")) rows.push(row);
  }
  const headers = rows.shift()?.map((h) => h.trim()) ?? [];
  if (
    !headers.length ||
    headers.some((h) => !h) ||
    new Set(headers).size !== headers.length
  )
    throw new Error("CSV headers must be present, non-empty and unique.");
  if (rows.some((r) => r.length !== headers.length))
    throw new Error(
      "Every CSV row must have the same number of cells as the header.",
    );
  return { headers, rows };
}

/** CSV is only a metric-record layer; callers supply confirmed company entity context. */
export function parseCSV(
  text: string,
  mapping: CsvMapping = {},
  context?: Bundle,
): Bundle {
  const { headers, rows } = readCSV(text);
  const mapped = headers.map((h) => resolveCSVField(h, mapping));
  const used = mapped.filter(Boolean);
  if (new Set(used).size !== used.length)
    throw new Error(
      "Two source columns map to the same target field. Choose one source per field.",
    );
  const records = rows.map((cells) => {
    const raw: Record<string, unknown> = Object.fromEntries(
      cells.flatMap((cell, i) => (mapped[i] ? [[mapped[i], cell.trim()]] : [])),
    );
    for (const field of [
      ...NUMERIC_FIELDS,
      "rework_minutes_low",
      "rework_minutes_base",
      "rework_minutes_high",
    ]) {
      const value = raw[field];
      raw[field] =
        value === undefined || value === ""
          ? null
          : /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(
                String(value),
              )
            ? Number(value)
            : value;
    }
    if (raw.quality_comparable === "" || raw.quality_comparable === undefined)
      raw.quality_comparable = null;
    else if (raw.quality_comparable === "true") raw.quality_comparable = true;
    else if (raw.quality_comparable === "false") raw.quality_comparable = false;
    const minutes = [
      "rework_minutes_low",
      "rework_minutes_base",
      "rework_minutes_high",
    ].map((k) => raw[k]);
    raw.rework_minutes_scenarios = minutes.every((m) => m === null)
      ? null
      : { low: minutes[0], base: minutes[1], high: minutes[2] };
    raw.review_status = raw.review_status || "unreviewed";
    raw.provenance = {};
    if (
      identifier(raw.source_ref) &&
      ["observed", "estimated", "assumed", "synthetic"].includes(
        String(raw.source_kind),
      )
    )
      for (const field of providedInputFields(raw as unknown as MetricRecord))
        (raw.provenance as Record<string, unknown>)[field] = {
          kind: raw.source_kind,
          source_ref: raw.source_ref,
          note: "Source supplied in CSV; human confirmation required.",
        };
    // Flattened transport columns are represented by the canonical nested field.
    // Keeping them as extra numeric inputs would invent missing-source warnings.
    for (const field of [
      "rework_minutes_low",
      "rework_minutes_base",
      "rework_minutes_high",
      "source_ref",
      "source_kind",
    ])
      delete raw[field];
    return raw as unknown as MetricRecord;
  });
  return {
    dataset_version: "csv-import-v1",
    company_name:
      context?.company_name ??
      "Imported company — identity confirmation required",
    teams: context?.teams ?? [],
    tools: context?.tools ?? [],
    pilots: context?.pilots ?? [],
    charter_clauses: context?.charter_clauses ?? [],
    ticket_samples: [],
    metric_records: records,
  };
}

export function exportCSV(bundle: Bundle): string {
  const esc = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [
    CSV_FIELDS.join(","),
    ...bundle.metric_records.map((record) =>
      CSV_FIELDS.map((field) => {
        if (field.startsWith("rework_minutes_"))
          return esc(
            record.rework_minutes_scenarios?.[
              field.slice("rework_minutes_".length) as "low" | "base" | "high"
            ],
          );
        if (field === "source_ref")
          return esc(record.provenance.execution_hours_saved?.source_ref ?? "");
        if (field === "source_kind")
          return esc(record.provenance.execution_hours_saved?.kind ?? "");
        return esc(record[field as keyof MetricRecord]);
      }).join(","),
    ),
  ].join("\r\n");
}

export function createCharterClauses(
  pilot_id: string,
  version = "demo-policy-v1",
): CharterClause[] {
  const rules = [
    ["adoption_min_pct", 10, "%", "Tool-seat adoption should be at least 10%."],
    [
      "max_error_increase_pp",
      5,
      "pp",
      "Error-rate increase must not exceed 5 percentage points.",
    ],
    [
      "max_error_rate_pct",
      8,
      "%",
      "Current distinct-task error rate must not exceed 8%.",
    ],
    [
      "min_checked_per_group",
      100,
      "tasks/group",
      "At least 100 distinct tasks must be checked in each comparable group.",
    ],
    [
      "max_critical_errors",
      0,
      "critical tasks",
      "No confirmed critical error is allowed. In this demo, critical means a confirmed disclosure of account-sensitive information or an unauthorised account change.",
    ],
  ] as const;
  return rules.map(([rule_key, threshold, unit, text]) => ({
    clause_id: `${pilot_id}:${version}:${rule_key}`,
    pilot_id,
    version,
    topic: rule_key === "adoption_min_pct" ? "Adoption" : "Quality",
    text: `${text} Demo policy, not an industry benchmark.`,
    rule_key,
    threshold,
    unit,
  }));
}
