import type { CharterClause, Evaluation } from "../domain/types";

export const PROMPT_VERSION = "cfo-brief-v3.3-provider-shape-procedure";
export const SECTION_TITLES = [
  "Findings",
  "Hidden costs & uncertainty",
  "Recommended next step",
] as const;
export type SectionTitle = (typeof SECTION_TITLES)[number];

/** Sources stay on the local server. Only a fixed aggregate allowlist is sent to a provider. */
export interface BriefInput {
  evaluation: Evaluation;
  clauses: CharterClause[];
}
export interface BriefSection {
  title: SectionTitle;
  text: string;
  metric_ids: string[];
  clause_ids: string[];
}
export interface Brief {
  sections: BriefSection[];
  /** Older locally archived briefs predate the measurement-plan contract. */
  measurement_plan?: MeasurementPlan;
  /** Safe rule codes only: never provider prose, source notes or credentials. */
  validation_diagnostics?: BriefValidationDiagnostic[];
  provider_responses?: BriefProviderResponseMetadata[];
  mode: "live" | "cached" | "template";
  evaluation_id: string;
  request_id: string;
  fingerprint: string;
  created_at: string;
  reason: string | null;
  prompt_version: string;
}

export interface BriefValidationDiagnostic {
  attempt: number;
  code: string;
  step_id?: string;
  field?:
    | "root"
    | "focus_id"
    | "steps"
    | "step_id"
    | "method_id"
    | "owner_role"
    | "field_ids"
    | "metric_ids"
    | "clause_ids"
    | "collection_method"
    | "question"
    | "pitfall"
    | "reassess_when";
  missing_concepts?: string[][];
  provider_response?: BriefProviderResponseMetadata;
}

export interface BriefProviderResponseMetadata {
  attempt: number;
  http_content_type: "json" | "non_json" | "missing";
  envelope_type: "object" | "array" | "null" | "other" | "unavailable";
  choices_count: number;
  content_type: "string" | "array" | "object" | "null" | "missing" | "other";
  content_length: number;
  finish_reason:
    | "stop"
    | "length"
    | "content_filter"
    | "tool_calls"
    | "function_call"
    | "other"
    | "missing";
  refusal_present: boolean;
  format:
    | "empty"
    | "json_fence"
    | "other_fence"
    | "object_text"
    | "array_text"
    | "other_text"
    | "not_text";
}

export type MeasurementRole = "Operations" | "Quality" | "Finance";
export interface MeasurementField {
  field_id: string;
  label: string;
  snapshot_status: "supplied" | "missing" | "to_collect";
  provenance_kind: string | null;
}
export interface MeasurementPlanText {
  collection_method: string;
  question: string;
  pitfall: string;
  reassess_when: string;
}
export interface MeasurementPlanStep extends MeasurementPlanText {
  step_id: string;
  title: string;
  method_id: string;
  why_this_evidence: string;
  owner_role: MeasurementRole;
  required_fields: MeasurementField[];
  metric_ids: string[];
  clause_ids: string[];
  /** Present for composed AI plans: immutable standard collection rules. */
  code_guidance?: Partial<MeasurementPlanText>;
  /** The exact independently validated provider increment, before composition. */
  model_additions?: MeasurementPlanText;
}
export interface MeasurementPlan {
  evaluation_id: string;
  focus_id: import("./focus").BriefFocusId;
  origin: "model" | "local";
  steps: MeasurementPlanStep[];
  guardrails: string[];
}
