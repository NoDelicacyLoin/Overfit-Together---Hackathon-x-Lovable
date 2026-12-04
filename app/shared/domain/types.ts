export type ProvenanceKind = "observed" | "estimated" | "assumed" | "synthetic";
export interface Provenance {
  kind: ProvenanceKind;
  source_ref: string;
  note: string;
}
export type ReviewStatus = "unreviewed" | "confirmed" | "disputed";
export interface Team {
  team_id: string;
  name: string;
  department: string;
  headcount: number | null;
}
export interface Tool {
  tool_id: string;
  name: string;
  category: string;
  vendor: string | null;
}
export interface Pilot {
  pilot_id: string;
  team_id: string;
  tool_id: string;
  name: string;
  start_date: string;
  baseline_ref: string;
  charter_version: string;
}
export type RuleKey =
  | "adoption_min_pct"
  | "max_error_increase_pp"
  | "max_error_rate_pct"
  | "min_checked_per_group"
  | "max_critical_errors";
export interface CharterClause {
  clause_id: string;
  pilot_id: string;
  version: string;
  topic: string;
  text: string;
  rule_key: RuleKey;
  threshold: number | null;
  unit: string;
}
export interface ReworkMinutes {
  low: number;
  base: number;
  high: number;
}
export interface MetricRecord {
  record_id: string;
  pilot_id: string;
  month: string;
  seats: number | null;
  active_users: number | null;
  sessions: number | null;
  subscription_gbp: number | null;
  api_gbp: number | null;
  other_ai_gbp: number | null;
  setup_training_allocated_gbp: number | null;
  labour_rate_gbp: number | null;
  execution_hours_saved: number | null;
  review_hours_change: number | null;
  rework_hours_change: number | null;
  baseline_errors: number | null;
  baseline_checked: number | null;
  current_errors: number | null;
  current_checked: number | null;
  quality_definition_id: string | null;
  quality_comparable: boolean | null;
  critical_errors: number | null;
  baseline_rework_hours: number | null;
  current_correction_count: number | null;
  rework_minutes_scenarios: ReworkMinutes | null;
  time_sample_sizes: { baseline: number; current: number } | null;
  time_comparability_note: string | null;
  provenance: Record<string, Provenance>;
  review_status: ReviewStatus;
}
export interface TicketSample {
  ticket_id: string;
  pilot_id: string;
  period: "baseline" | "current";
  excerpt: string;
  reopened: boolean | null;
  correction_confirmed: boolean | null;
  critical_error: boolean | null;
  review_status: ReviewStatus;
}
export interface Bundle {
  dataset_version: string;
  company_name: string;
  teams: Team[];
  tools: Tool[];
  pilots: Pilot[];
  metric_records: MetricRecord[];
  charter_clauses: CharterClause[];
  ticket_samples: TicketSample[];
}
export type MetricId =
  | "ai_cost"
  | "execution_hours_saved"
  | "review_hours_change"
  | "rework_hours_change"
  | "net_hours"
  | "time_benefit"
  | "labour_cost"
  | "total_cost"
  | "net_value"
  | "productivity_roi_pct"
  | "cost_per_net_hour"
  | "adoption_pct"
  | "baseline_error_rate_pct"
  | "current_error_rate_pct"
  | "error_change_pp"
  | "error_relative_change_pct"
  | "rework_break_even_hours"
  | "total_rework_break_even_hours"
  | "minutes_break_even"
  | "idle_seats"
  | "idle_subscription_cost"
  | "payback_months";
export interface Metric {
  value: number | null;
  unit: string;
  status: "known" | "unknown" | "scenario";
  reason_code: string | null;
  formula_id: string;
  input_refs: string[];
}
export type Metrics = Record<MetricId, Metric>;
export interface DerivedTimeInputs {
  S: number | null;
  R: number | null;
  W: number | null;
  provenance: ProvenanceKind;
  limitations: string[];
  scenario_minutes: number | null;
}
export interface ScenarioResult {
  label: "Low rework" | "Base rework" | "High rework";
  minutes: number;
  W: number | null;
  metrics: Metrics;
}
export interface State {
  status: string;
  label: string;
  reason: string;
  metric_ids: MetricId[];
  clause_ids: string[];
  actual?: number | null;
  threshold?: number | null;
  operator?: string;
  unit?: string;
}
export interface Evaluation {
  evaluation_id: string;
  pilot_id: string;
  month: string;
  record: MetricRecord;
  input_version: string;
  formula_version: string;
  policy_version: string;
  rules_version: string;
  fingerprint: string;
  metrics: Metrics;
  states: { finance: State; adoption: State; quality: State; evidence: State };
  scenario_minutes: number | null;
  recommendation: "Fix" | "Investigate" | "Scale candidate";
  recommendation_reason: string;
  scenarios: {
    low: ScenarioResult;
    base: ScenarioResult;
    high: ScenarioResult;
  } | null;
  scenario_sensitivity:
    | "Assumption-sensitive"
    | "Positive across tested range"
    | "Negative across tested range"
    | "Break-even in tested range"
    | "Unknown"
    | "Not assessed";
  assumptions: string[];
  limitations: string[];
  created_at: string;
  clause_ids: string[];
}
export interface EvaluationContext {
  dataset_version?: string;
  scenarioMinutes?: number;
  created_at?: string;
  rules_version?: string;
}
export interface ValidationIssue {
  row: number | null;
  record_id?: string;
  field: string;
  code: string;
  message: string;
  severity: "error" | "warning";
}
export interface ValidationResult {
  validRows: MetricRecord[];
  issues: ValidationIssue[];
  coverage: { valid: number; total: number; percent: number; partial: boolean };
  bundle?: Bundle;
}
export interface PortfolioCoverageContext {
  /** Expected registered pilots for coverage only; actual supplied pilots are retained in totals. */
  expected_pilot_ids?: string[];
  /** Restricts all totals and coverage checks to this month. */
  month?: string;
}
export interface PortfolioSummary {
  month: string | null;
  metrics: Pick<
    Metrics,
    | "time_benefit"
    | "total_cost"
    | "net_value"
    | "productivity_roi_pct"
    | "adoption_pct"
    | "ai_cost"
  >;
  total_records: number;
  expected_records: number;
  present_pilot_ids: string[];
  missing_pilot_ids: string[];
  additional_pilot_ids: string[];
  complete_records: number;
  excluded_records: number;
  partial: boolean;
  scenario_based: boolean;
  quality_warning_count: number;
  label: string;
  limitations: string[];
}
export interface CsvMapping {
  [sourceColumn: string]: string;
}
