import { briefFocus, type BriefFocusId } from "./focus";
import type {
  BriefInput,
  MeasurementField,
  MeasurementPlan,
  MeasurementPlanStep,
  MeasurementRole,
  MeasurementPlanText,
} from "./types";
import { missingInputSources, validateClauseUnit } from "../domain/validation";

export const PLAN_TEXT_KEYS = [
  "collection_method",
  "question",
  "pitfall",
  "reassess_when",
] as const;
export type PlanTextKey = (typeof PLAN_TEXT_KEYS)[number];
type PlanWords = Pick<MeasurementPlanStep, PlanTextKey>;
export interface MeasurementStepContract {
  step_id: string;
  title: string;
  method_id: string;
  why_this_evidence: string;
  owner_role: MeasurementRole;
  required_fields: MeasurementField[];
  metric_ids: string[];
  clause_ids: string[];
  /** Every alternatives group is required, so generic method filler is rejected. */
  required_concepts: Record<PlanTextKey, string[][]>;
  fixed_guidance: Partial<MeasurementPlanText>;
  collection_detail_requirement: string;
  local_plan: PlanWords;
}
export interface MeasurementPlanContract {
  focus_id: BriefFocusId;
  steps: MeasurementStepContract[];
}
export interface ProviderPlanStep extends PlanWords {
  step_id: string;
  method_id: string;
  owner_role: MeasurementRole;
  field_ids: string[];
  metric_ids: string[];
  clause_ids: string[];
}
export interface ProviderMeasurementPlan {
  focus_id: BriefFocusId;
  steps: ProviderPlanStep[];
}

const LABELS: Record<string, string> = {
  execution_hours_saved: "Execution-only hours saved against baseline",
  review_hours_change: "Review hours changed against baseline",
  rework_hours_change: "Rework hours changed against baseline",
  labour_rate_gbp: "Cost rate per labour hour",
  subscription_gbp: "Subscription cost allocated to this month",
  api_gbp: "API cost allocated to this month",
  other_ai_gbp: "Other non-overlapping AI cost this month",
  setup_training_allocated_gbp:
    "Setup and training already allocated to this month",
  baseline_rework_hours: "Baseline total rework labour hours",
  current_correction_count:
    "Distinct current tasks confirmed to need correction",
  rework_minutes_scenarios:
    "Approved total correction minutes per distinct task range",
  baseline_errors: "Baseline distinct checked tasks with errors",
  baseline_checked: "Baseline distinct checked tasks",
  current_errors: "Current distinct checked tasks with errors",
  current_checked: "Current distinct checked tasks",
  critical_errors: "Current confirmed critical-error tasks",
  quality_definition_id: "Documented task and error definition",
  quality_comparable: "Confirmed comparability of the QA groups",
  seats: "Licensed seats in this month",
  active_users: "Active seats under a documented activity definition",
  time_sample_sizes: "Actual baseline and current time sample counts",
  time_comparability_note: "Time comparison scope and limitations",
  correction_task_log:
    "Distinct task ID and cumulative hands-on correction minutes",
  independent_qa_log: "Independent checked-task IDs and error classifications",
  stage_task_log:
    "Comparable task IDs and disjoint execution, review and rework minutes",
  workflow_demand_log:
    "Actual workflows, frequency, intended users and unused-seat reasons",
  contract_constraints:
    "Fixed commitments, reassignment rights and next contract decision date",
  billing_allocation:
    "Invoice period, shared-cost allocation and monthly setup allocation basis",
  policy_configuration:
    "Human-approved limits and sample requirement, or explicitly not configured",
  source_confirmation:
    "Source owner, period, measurement definition and review status",
};

const fields = (payload: BriefInput, ids: string[]): MeasurementField[] =>
  ids.map((field_id) => ({
    field_id,
    label: LABELS[field_id] ?? field_id.replaceAll("_", " "),
    snapshot_status:
      field_id in payload.evaluation.record
        ? payload.evaluation.record[
            field_id as keyof typeof payload.evaluation.record
          ] == null
          ? "missing"
          : "supplied"
        : "to_collect",
    provenance_kind:
      payload.evaluation.record.provenance[field_id]?.kind ?? null,
  }));
const qaFields = [
  "baseline_errors",
  "baseline_checked",
  "current_errors",
  "current_checked",
  "critical_errors",
  "quality_definition_id",
  "quality_comparable",
  "independent_qa_log",
];
const qaMetrics = [
  "baseline_error_rate_pct",
  "current_error_rate_pct",
  "error_change_pp",
];

/** These are invariant collection boundaries, not provider-authored findings. */
const FIXED_GUIDANCE: Record<string, Partial<MeasurementPlanText>> = {
  correction_timing: {
    collection_method:
      "Record cumulative hands-on correction minutes per distinct task across every editing round; retain a comparable baseline.",
    pitfall:
      "Avoid treating reopened status as an error or correction duration; calendar elapsed time is not hands-on labour.",
    reassess_when:
      "Reassess sourced timing and retain the independent Quality gate for human review.",
  },
  independent_quality: {
    collection_method:
      "Use independent baseline and current checked-task samples with the same task and error definition; record confirmed critical classifications separately.",
    pitfall:
      "Keep checked-task errors, distinct correction tasks and reopened events as separate denominators.",
    reassess_when:
      "Review the applicable configured policy; task completion does not clear a quality warning.",
  },
  disjoint_time_stages: {
    collection_method:
      "Keep execution, review and rework as disjoint labour stages for comparable tasks.",
    pitfall:
      "Do not subtract review or rework again from an already-net time saving; task comparisons do not establish causality.",
    reassess_when:
      "Create a new evaluation only from validated sourced updates and retain human review.",
  },
  workflow_demand: {
    collection_method:
      "Match seat activity to actual workflow purpose and frequency, including occasional use.",
    pitfall:
      "Low activity does not establish waste, removable access or recoverable cash savings.",
    reassess_when:
      "Preserve independent finance and quality states until their evidence is separately reviewed.",
  },
  contract_and_allocation: {
    collection_method:
      "Reconcile contract constraints and non-overlapping costs allocated to the current month.",
    pitfall:
      "Idle-cost allocation is not recoverable cash savings; shared invoices and setup allocations must not be counted twice.",
    reassess_when:
      "Finance reviews sourced terms before any human contract or budget decision.",
  },
  missing_evidence: {
    collection_method:
      "Request only the listed missing or unconfirmed inputs, preserving units, period and source type.",
    pitfall:
      "Missing is not zero; confirming a source never changes estimated evidence into observed evidence.",
    reassess_when:
      "Validated sourced changes create a new evaluation and preserve the previous snapshot.",
  },
  policy_configuration: {
    collection_method:
      "Finance and Quality propose company policy for explicit human review; existing measurements remain available.",
    pitfall:
      "Do not import default limits or treat unconfigured policy as a pass.",
    reassess_when:
      "Save the human-reviewed policy as a new version and create a new evaluation.",
  },
};

/** Models must add a usable procedure, question and caution, not recite invariant keywords. */
const MODEL_CONCEPTS: Record<string, Record<PlanTextKey, string[][]>> = {
  correction_timing: {
    collection_method: [
      ["task", "edit", "correction"],
      ["identifier", "log", "round", "baseline", "scope"],
    ],
    question: [
      ["edit", "correction"],
      ["baseline", "scope"],
    ],
    pitfall: [
      [
        "calendar",
        "elapsed",
        "duplicate",
        "repeat",
        "round",
        "baseline",
        "scope",
      ],
    ],
    reassess_when: [["source", "log"], ["review"]],
  },
  independent_quality: {
    collection_method: [
      ["task", "definition", "checked"],
      ["baseline", "current", "classification", "critical", "comparability"],
    ],
    question: [["definition", "checked", "critical", "comparability"]],
    pitfall: [
      [
        "denominator",
        "definition",
        "critical",
        "duplicate",
        "correction",
        "reopen",
      ],
    ],
    reassess_when: [
      ["review"],
      ["source", "definition", "comparison", "policy", "critical"],
    ],
  },
  disjoint_time_stages: {
    collection_method: [
      ["task", "stage", "execution", "review", "rework"],
      [
        "boundary",
        "boundaries",
        "log",
        "entry",
        "entries",
        "comparable",
        "scope",
      ],
    ],
    question: [
      ["execution", "review", "rework"],
      ["net", "end-to-end", "boundary", "boundaries", "included", "overlap"],
    ],
    pitfall: [["overlap", "double", "net", "mix", "elapsed"]],
    reassess_when: [
      ["review"],
      ["baseline", "current", "boundary", "boundaries", "source"],
    ],
  },
  workflow_demand: {
    collection_method: [
      ["workflow", "task", "use"],
      ["frequency", "purpose", "owner", "allocation", "activity"],
    ],
    question: [
      ["infrequent", "occasional", "upcoming", "workflow"],
      ["purpose", "need", "access", "value"],
    ],
    pitfall: [["activity", "demand", "allocation", "idle"]],
    reassess_when: [["review"], ["owner", "demand", "allocation"]],
  },
  contract_and_allocation: {
    collection_method: [
      ["contract", "invoice", "terms"],
      ["allocation", "fixed", "month", "period"],
    ],
    question: [
      ["fixed", "reassign", "reallocation", "date", "window", "renewal"],
    ],
    pitfall: [["idle", "allocation", "double", "duplicate", "shared"]],
    reassess_when: [["finance"], ["source", "terms", "review"]],
  },
  missing_evidence: {
    collection_method: [
      ["missing", "unconfirmed"],
      ["source", "period", "definition", "unit"],
    ],
    question: [["owner"], ["missing", "unconfirmed", "source"]],
    pitfall: [["missing", "source", "estimate", "estimated", "observed"]],
    reassess_when: [["review"], ["source", "evaluation"]],
  },
  policy_configuration: {
    collection_method: [
      ["policy", "limit", "sample"],
      ["review", "version", "definition"],
    ],
    question: [["limit", "sample", "critical", "adoption"]],
    pitfall: [["default", "unconfigured", "policy"]],
    reassess_when: [["review"], ["version", "evaluation"]],
  },
};

const COLLECTION_DETAILS: Record<
  string,
  { description: string; patterns: RegExp[] }
> = {
  correction_timing: {
    description:
      "Describe an actual procedure using task identifiers, retaining editing rounds, aggregating effort for the same task, or reconciling the baseline task scope; a generic request for task logs is insufficient.",
    patterns: [
      /\b(?:task|ticket|item)\s+(?:ids?|identifiers?)\b/i,
      /\bidentifier\b/i,
      /\b(?:each|every|all|repeated|multiple)\s+(?:edit(?:ing)?\s+)?rounds?\b/i,
      /\b(?:all|every|repeated|multiple)\s+edit\w*/i,
      /\b(?:cumulative|total|sum|aggregate|group|link)\w*\b.{0,60}\b(?:task|edit|round)\w*/i,
      /\b(?:baseline|same|comparable)\b.{0,45}\b(?:scope|definition|category|boundary)\b/i,
    ],
  },
  independent_quality: {
    description:
      "Explain how to use the same error definition across groups, deduplicate checked tasks, or retain critical classifications separately; merely collecting classification context is insufficient.",
    patterns: [
      /\b(?:same|consistent|common)\b.{0,45}\bdefinition\b/i,
      /\b(?:reconcile|align|compare)\w*\b.{0,45}\bdefinitions?\b/i,
      /\b(?:deduplicat|dedup|unique|distinct)\w*\b/i,
      /\bcritical\w*\b.{0,55}\b(?:separate|independent|classification|denominator)\w*/i,
      /\b(?:separate|independent)\w*\b.{0,55}\bcritical\w*/i,
    ],
  },
  disjoint_time_stages: {
    description:
      "Describe stage boundaries or disjoint execution, review and rework entries, or check whether the source already reports end-to-end net time.",
    patterns: [
      /\b(?:execution|review|rework)\b.{0,75}\b(?:separate|disjoint|boundar(?:y|ies)|overlap)\b/i,
      /\b(?:separate|disjoint)\b.{0,60}\b(?:execution|review|rework)\b/i,
      /\b(?:already[- ]net|end[- ]to[- ]end|execution[- ]only)\b/i,
      /\b(?:annotat|document|reconcil|map)\w*\b.{0,50}\bstage\s+boundar(?:y|ies)\b(?=[\s\S]*\b(?:scope|baseline|current|comparable)\b)/i,
    ],
  },
  workflow_demand: {
    description:
      "Describe workflow purpose and frequency, occasional or upcoming demand, or a question for the workflow owner; collecting generic usage context is insufficient.",
    patterns: [
      /\b(?:workflow|task|work)\w*\b.{0,50}\b(?:purpose|frequency)\b/i,
      /\b(?:occasional|infrequent|low-frequency|upcoming)\b/i,
      /\b(?:workflow|task|business)\w*\s+owner\b/i,
    ],
  },
  contract_and_allocation: {
    description:
      "Describe checking fixed commitments, reassignment rights, a renewal window or shared-invoice allocation; collecting generic contract context is insufficient.",
    patterns: [
      /\bfixed\b/i,
      /\b(?:reassign|renewal|renew)\w*\b/i,
      /\bshared[- ](?:invoice|cost)\w*/i,
      /\ballocation\s+basis\b/i,
    ],
  },
  missing_evidence: {
    description:
      "Explain the source owner, units, covered period or measurement definition needed for the actual missing fields.",
    patterns: [/\bsource\s+owner\b/i, /\b(?:units?|period|definition)\b/i],
  },
  policy_configuration: {
    description:
      "Describe Finance and Quality proposing a documented policy for human review and a saved version; do not invent policy values.",
    patterns: [/\bhuman\s+review\b/i, /\b(?:version|documented policy)\b/i],
  },
};

export function hasCollectionProcedureDetail(
  stepId: string,
  text: string,
): boolean {
  return (
    COLLECTION_DETAILS[stepId]?.patterns.some((pattern) =>
      pattern.test(text),
    ) ?? false
  );
}

function step(
  payload: BriefInput,
  spec: Omit<
    MeasurementStepContract,
    | "required_fields"
    | "clause_ids"
    | "fixed_guidance"
    | "collection_detail_requirement"
  > & {
    field_ids: string[];
    rule_keys?: string[];
  },
): MeasurementStepContract {
  const { field_ids, rule_keys = [], ...rest } = spec;
  return {
    ...rest,
    fixed_guidance: structuredClone(FIXED_GUIDANCE[spec.step_id] ?? {}),
    collection_detail_requirement:
      COLLECTION_DETAILS[spec.step_id]?.description ??
      "Describe a concrete collection procedure.",
    required_concepts: structuredClone(
      MODEL_CONCEPTS[spec.step_id] ?? spec.required_concepts,
    ),
    required_fields: fields(payload, field_ids),
    clause_ids: payload.clauses
      .filter((c) => rule_keys.includes(c.rule_key))
      .map((c) => c.clause_id),
  };
}

function qualityStep(payload: BriefInput): MeasurementStepContract {
  return step(payload, {
    step_id: "independent_quality",
    method_id: "qa_definition_review",
    title: "Check quality independently of correction timing",
    owner_role: "Quality",
    why_this_evidence:
      "Error definitions and comparable checked tasks support the independent quality gate; correction activity is a different denominator.",
    field_ids: qaFields,
    metric_ids: qaMetrics,
    rule_keys: [
      "max_error_rate_pct",
      "max_error_increase_pp",
      "min_checked_per_group",
      "max_critical_errors",
    ],
    required_concepts: {
      collection_method: [["independent"], ["task"], ["error"], ["definition"]],
      question: [["checked"], ["definition"]],
      pitfall: [["reopen"], ["correction"], ["error"]],
      reassess_when: [
        ["baseline"],
        ["current"],
        ["policy", "configured"],
        ["review"],
      ],
    },
    local_plan: {
      collection_method:
        "Collect independent baseline and current checked-task logs using the same error definition; deduplicate tasks and record confirmed critical classifications separately from correction timing.",
      question:
        "Do the checked groups use the same task scope and error definition, and who can review the comparability basis?",
      pitfall:
        "Avoid treating reopened tasks or correction activity as automatic errors; keep the independent checked-task denominator separate from the correction-task count.",
      reassess_when:
        "Reassess after Quality reviews baseline and current definitions, counts and sources against the configured policy; retain any unresolved warning for human review.",
    },
  });
}

function correctionStep(payload: BriefInput): MeasurementStepContract {
  return step(payload, {
    step_id: "correction_timing",
    method_id: "correction_task_timing",
    title: "Replace the correction-time assumption with task evidence",
    owner_role: "Operations",
    why_this_evidence:
      "The financial comparison depends on total hands-on effort per distinct corrected task, not the number of editing rounds.",
    field_ids: [
      "correction_task_log",
      "current_correction_count",
      "baseline_rework_hours",
      "rework_minutes_scenarios",
    ],
    metric_ids: ["rework_hours_change", "minutes_break_even", "net_value"],
    required_concepts: {
      collection_method: [
        ["distinct"],
        ["task"],
        ["hands-on", "hands on"],
        ["cumulative", "total"],
        ["minute"],
      ],
      question: [["edit", "correction"], ["baseline"]],
      pitfall: [["calendar", "elapsed"], ["reopen"], ["repeat", "duplicate"]],
      reassess_when: [
        ["source"],
        ["review"],
        ["quality"],
        ["separate", "independent"],
      ],
    },
    local_plan: {
      collection_method:
        "Record cumulative hands-on correction minutes against each distinct task across repeated edits; retain the task IDs, period and baseline total using the same scope.",
      question:
        "Does the correction log include every edit to each selected task, and does the baseline cover the same work boundary?",
      pitfall:
        "Avoid calendar elapsed time, duplicate tasks or repeated correction counts; reopened status alone does not establish correction effort or an error.",
      reassess_when:
        "Reassess after Operations reviews the timing source and updates the approved assumption or direct hours; keep the independent Quality review separate.",
    },
  });
}

function stagesStep(payload: BriefInput): MeasurementStepContract {
  return step(payload, {
    step_id: "disjoint_time_stages",
    method_id: "stage_time_reconciliation",
    title: "Check disjoint time stages on comparable tasks",
    owner_role: "Operations",
    why_this_evidence:
      "Execution savings and review or rework changes must describe separate labour stages before they can be reconciled.",
    field_ids: [
      "stage_task_log",
      "execution_hours_saved",
      "review_hours_change",
      "rework_hours_change",
      "time_sample_sizes",
      "time_comparability_note",
    ],
    metric_ids: [
      "execution_hours_saved",
      "review_hours_change",
      "rework_hours_change",
      "net_hours",
      "net_value",
    ],
    required_concepts: {
      collection_method: [
        ["execution"],
        ["review"],
        ["rework"],
        ["comparable"],
        ["separate", "disjoint"],
      ],
      question: [["execution"], ["net", "end-to-end"], ["review"], ["rework"]],
      pitfall: [["double", "overlap"], ["task"], ["causal", "causation"]],
      reassess_when: [
        ["baseline"],
        ["current"],
        ["boundary", "boundaries"],
        ["review"],
      ],
    },
    local_plan: {
      collection_method:
        "Record separate execution, review and rework labour minutes for comparable baseline and current tasks; retain task scope, period and actual sample counts with disjoint stage boundaries.",
      question:
        "Does the source describe execution-only time or end-to-end net time that already includes review and rework?",
      pitfall:
        "Avoid double counting overlapping stages or treating a different task mix as a causal effect; elapsed duration is separate from labour time.",
      reassess_when:
        "Reassess after Operations reviews baseline and current task comparability and stage boundaries, then submits sourced changes for a new evaluation and human review.",
    },
  });
}

function demandStep(payload: BriefInput): MeasurementStepContract {
  return step(payload, {
    step_id: "workflow_demand",
    method_id: "seat_workflow_review",
    title: "Check actual workflow demand behind seat activity",
    owner_role: "Operations",
    why_this_evidence:
      "Seat activity does not establish whether infrequent work still needs access or whether the allocation can change.",
    field_ids: ["seats", "active_users", "workflow_demand_log"],
    metric_ids: ["adoption_pct", "idle_seats", "net_value"],
    rule_keys: ["adoption_min_pct"],
    required_concepts: {
      collection_method: [["workflow"], ["frequency"], ["seat"], ["activity"]],
      question: [
        ["infrequent", "low-frequency"],
        ["workflow"],
        ["value", "purpose"],
      ],
      pitfall: [["activity"], ["waste", "demand"], ["cash", "saving"]],
      reassess_when: [["owner"], ["demand"], ["finance"], ["review"]],
    },
    local_plan: {
      collection_method:
        "Collect workflow purpose, frequency and intended users from the workflow owner alongside licensed seat and activity definitions; document reasons for inactive allocation and occasional use.",
      question:
        "Which infrequent workflows require access, what purpose do they serve, and what evidence describes the value of that work?",
      pitfall:
        "Avoid equating low activity with waste or absent demand; idle allocation is not recoverable cash savings and does not establish removable access.",
      reassess_when:
        "Reassess after the workflow owner reviews demand and allocation evidence with Finance; preserve the current financial and quality findings until separately updated and reviewed.",
    },
  });
}

function contractStep(payload: BriefInput): MeasurementStepContract {
  return step(payload, {
    step_id: "contract_and_allocation",
    method_id: "contract_allocation_review",
    title: "Confirm contract limits and monthly cost allocation",
    owner_role: "Finance",
    why_this_evidence:
      "Allocated idle subscription cost is a cost description; a recoverable cash amount needs separate demand and contract evidence.",
    field_ids: [
      "contract_constraints",
      "billing_allocation",
      "subscription_gbp",
      "api_gbp",
      "other_ai_gbp",
      "setup_training_allocated_gbp",
    ],
    metric_ids: ["ai_cost", "idle_subscription_cost", "net_value"],
    required_concepts: {
      collection_method: [
        ["contract"],
        ["fixed"],
        ["allocation"],
        ["month", "monthly"],
      ],
      question: [["fixed"], ["reassign", "reallocation"], ["date", "window"]],
      pitfall: [
        ["idle"],
        ["allocation"],
        ["cash", "saving"],
        ["double", "duplicate"],
      ],
      reassess_when: [["finance"], ["source", "terms"], ["human", "review"]],
    },
    local_plan: {
      collection_method:
        "Collect current contract terms, fixed commitments and monthly invoice allocation from Finance; document shared-cost boundaries and the setup amount already assigned to this month.",
      question:
        "Which commitments are fixed, can access be reassigned, and what date or contract window permits a reviewed change?",
      pitfall:
        "Avoid calling idle allocation cash savings or double counting shared invoices and setup costs; preserve unknown contract conditions rather than assuming recoverability.",
      reassess_when:
        "Reassess after Finance reviews the terms and allocation source; record evidenced constraints for human review and keep contract or budget decisions separate from collection.",
    },
  });
}

function gapSteps(payload: BriefInput): MeasurementStepContract[] {
  const e = payload.evaluation;
  const candidates = [
    "execution_hours_saved",
    "review_hours_change",
    "rework_hours_change",
    "labour_rate_gbp",
    "subscription_gbp",
    "api_gbp",
    "other_ai_gbp",
    "setup_training_allocated_gbp",
    "seats",
    "active_users",
  ];
  const missing = candidates.filter(
    (id) => e.record[id as keyof typeof e.record] == null,
  );
  const unsourced = missingInputSources(e.record);
  const configuredRules = [
    "adoption_min_pct",
    "max_error_increase_pp",
    "max_error_rate_pct",
    "min_checked_per_group",
    "max_critical_errors",
  ];
  const policyGap = configuredRules.some((key) => {
    const clause = payload.clauses.find((c) => c.rule_key === key);
    return (
      !clause ||
      clause.threshold === null ||
      validateClauseUnit(clause.rule_key, clause.unit) !== null
    );
  });
  if (
    policyGap &&
    missing.length === 0 &&
    unsourced.length === 0 &&
    e.record.review_status === "confirmed"
  )
    return [policyStep(payload)];
  const requested = [
    ...new Set([...missing, ...unsourced, "source_confirmation"]),
  ];
  const gaps = step(payload, {
    step_id: "missing_evidence",
    method_id: "source_reconciliation",
    title: "Resolve the specific missing or unconfirmed inputs",
    owner_role: missing.some((id) => id.endsWith("_gbp"))
      ? "Finance"
      : "Operations",
    why_this_evidence:
      "The listed inputs lack a value or a confirmed source; collecting them can reduce the current comparison gaps without inventing measurements.",
    field_ids: requested,
    metric_ids: Object.entries(e.metrics)
      .filter(([, m]) => m.value === null && m.input_refs.length > 0)
      .map(([id]) => id)
      .slice(0, 8),
    required_concepts: {
      collection_method: [
        ["missing", "unconfirmed"],
        ["source"],
        ["period"],
        ["definition"],
      ],
      question: [
        ["owner"],
        ["missing", "unconfirmed"],
        ["measurement", "source"],
      ],
      pitfall: [["missing"], ["zero"], ["estimate", "estimated"], ["observed"]],
      reassess_when: [["source"], ["review"], ["new"], ["evaluation"]],
    },
    local_plan: {
      collection_method:
        "Collect the listed missing or unconfirmed fields from their source owner; record period, units and measurement definition, preserving source type and any unresolved gaps.",
      question:
        "Which owner can supply each missing measurement or review the unconfirmed source without replacing uncertainty with an assumed value?",
      pitfall:
        "Avoid replacing missing inputs with zero or treating an estimate as observed evidence; source confirmation does not change how the measurement was obtained.",
      reassess_when:
        "Reassess when the source owner reviews the supplied fields and a new evaluation is created; retain any remaining gaps and the previous evaluation history.",
    },
  });
  const qualityUnknown =
    e.states.quality.status === "unknown" ||
    e.states.quality.status === "warning";
  if (policyGap) return [gaps, policyStep(payload)];
  if (qualityUnknown) return [gaps, qualityStep(payload)];
  if (e.states.adoption.status === "low") return [gaps, demandStep(payload)];
  return [gaps, stagesStep(payload)];
}

function policyStep(payload: BriefInput): MeasurementStepContract {
  return step(payload, {
    step_id: "policy_configuration",
    method_id: "policy_configuration_review",
    title: "Agree the company policy before assessing a pass",
    owner_role: "Finance",
    why_this_evidence:
      "Applicable policy limits or units are not configured; the supplied measurements remain available while Finance and Quality agree the review criteria.",
    field_ids: [
      "policy_configuration",
      "seats",
      "active_users",
      ...qaFields.filter((id) => id !== "independent_qa_log"),
    ],
    metric_ids: ["adoption_pct", ...qaMetrics],
    rule_keys: [
      "adoption_min_pct",
      "max_error_increase_pp",
      "max_error_rate_pct",
      "min_checked_per_group",
      "max_critical_errors",
    ],
    required_concepts: {
      collection_method: [["policy"], ["human"], ["Finance"], ["Quality"]],
      question: [["limit"], ["sample"], ["critical"], ["adoption"]],
      pitfall: [["default"], ["pass"], ["evidence"]],
      reassess_when: [["review"], ["version"], ["evaluation"]],
    },
    local_plan: {
      collection_method:
        "Document a proposed company policy with Finance and Quality: define applicable adoption and error limits, critical classifications and the checked-task requirement, then obtain human review before saving a version.",
      question:
        "Which adoption and error limits, sample requirement and critical definition will Finance and Quality propose for human review?",
      pitfall:
        "Avoid importing default thresholds or treating an unconfigured policy as a pass; keep the supplied measurements and their evidence classification unchanged.",
      reassess_when:
        "Reassess after the policy owners review and save an explicit version, creating a new evaluation while preserving prior policy and evidence snapshots.",
    },
  });
}

/** Only verified runtime inputs select work; pilot names and row order never select a plan. */
export function measurementPlanContract(
  payload: BriefInput,
): MeasurementPlanContract {
  const focus_id = briefFocus(payload).focus_id;
  const steps =
    focus_id === "correction_effort"
      ? [correctionStep(payload), qualityStep(payload)]
      : focus_id === "stage_rework"
        ? [stagesStep(payload), qualityStep(payload)]
        : focus_id === "seat_demand"
          ? [demandStep(payload), contractStep(payload)]
          : focus_id === "measurement_gaps"
            ? gapSteps(payload)
            : [stagesStep(payload), qualityStep(payload)];
  if (
    payload.evaluation.states.quality.status === "unknown" &&
    steps.some((s) => s.step_id === "independent_quality")
  ) {
    const qa = steps.find((s) => s.step_id === "independent_quality")!;
    qa.required_fields.push(...fields(payload, ["policy_configuration"]));
  }
  return { focus_id, steps };
}

/** A useful offline plan is explicit local guidance, never labelled as model work. */
export function localMeasurementPlan(payload: BriefInput): MeasurementPlan {
  const contract = measurementPlanContract(payload);
  return hydrateMeasurementPlan(
    payload,
    contract.steps.map((s) => ({
      step_id: s.step_id,
      method_id: s.method_id,
      owner_role: s.owner_role,
      field_ids: s.required_fields.map((f) => f.field_id),
      metric_ids: s.metric_ids,
      clause_ids: s.clause_ids,
      ...s.local_plan,
    })),
    "local",
  );
}

export function hydrateMeasurementPlan(
  payload: BriefInput,
  output: ProviderPlanStep[],
  origin: MeasurementPlan["origin"],
): MeasurementPlan {
  const contract = measurementPlanContract(payload);
  return {
    evaluation_id: payload.evaluation.evaluation_id,
    focus_id: contract.focus_id,
    origin,
    steps: contract.steps.map((s, i) => {
      const additions = Object.fromEntries(
        PLAN_TEXT_KEYS.map((key) => [key, output[i][key]]),
      ) as PlanWords;
      const prose =
        origin === "model"
          ? (Object.fromEntries(
              PLAN_TEXT_KEYS.map((key) => [
                key,
                s.fixed_guidance[key]
                  ? `${s.fixed_guidance[key]} ${additions[key]}`
                  : additions[key],
              ]),
            ) as PlanWords)
          : additions;
      return {
        step_id: s.step_id,
        method_id: s.method_id,
        why_this_evidence: s.why_this_evidence,
        title: s.title,
        owner_role: s.owner_role,
        required_fields: structuredClone(s.required_fields),
        metric_ids: [...s.metric_ids],
        clause_ids: [...s.clause_ids],
        ...prose,
        ...(origin === "model"
          ? {
              code_guidance: structuredClone(s.fixed_guidance),
              model_additions: structuredClone(additions),
            }
          : {}),
      };
    }),
    guardrails: [
      "Collection instructions are proposed work, not new evidence or a finding of cause.",
      "Sample scope and any target require human approval; no statistical sufficiency is claimed.",
      "Only validated inputs and configured policy change the evaluation. Quality remains independent of finance.",
      "A human assigns work and reviews the result; this plan never changes access, contracts or budgets.",
    ],
  };
}

/** Test-provider response: copies the runtime contract, not a department-specific fixture. */
export function measurementPlanExample(
  contract: MeasurementPlanContract,
): ProviderMeasurementPlan {
  return {
    focus_id: contract.focus_id,
    steps: contract.steps.map((s) => ({
      step_id: s.step_id,
      method_id: s.method_id,
      owner_role: s.owner_role,
      field_ids: s.required_fields.map((f) => f.field_id),
      metric_ids: [...s.metric_ids],
      clause_ids: [...s.clause_ids],
      ...s.local_plan,
    })),
  };
}

/** A new response must describe this exact snapshot; historical stored briefs remain readable. */
export function planMatchesSnapshot(
  value: unknown,
  payload: BriefInput,
): value is MeasurementPlan {
  if (!value || typeof value !== "object") return false;
  const p = value as MeasurementPlan;
  const expected = localMeasurementPlan(payload);
  const contract = measurementPlanContract(payload);
  if (
    p.evaluation_id !== expected.evaluation_id ||
    p.focus_id !== expected.focus_id ||
    !["model", "local"].includes(p.origin) ||
    !Array.isArray(p.steps) ||
    p.steps.length !== expected.steps.length ||
    JSON.stringify(p.guardrails) !== JSON.stringify(expected.guardrails)
  )
    return false;
  return p.steps.every((s, i) => {
    const e = expected.steps[i];
    return (
      s &&
      [
        "step_id",
        "title",
        "method_id",
        "why_this_evidence",
        "owner_role",
        "required_fields",
        "metric_ids",
        "clause_ids",
      ].every(
        (key) =>
          JSON.stringify(s[key as keyof MeasurementPlanStep]) ===
          JSON.stringify(e[key as keyof MeasurementPlanStep]),
      ) &&
      (p.origin === "local"
        ? PLAN_TEXT_KEYS.every((key) => s[key] === e[key])
        : JSON.stringify(s.code_guidance) ===
            JSON.stringify(contract.steps[i].fixed_guidance) &&
          PLAN_TEXT_KEYS.every((key) => {
            const raw = s.model_additions?.[key];
            const fixed = contract.steps[i].fixed_guidance[key];
            return (
              typeof raw === "string" &&
              raw.length <= 500 &&
              /^[A-Za-z][A-Za-z ,;:'().!?–—-]*[.!?]$/.test(raw) &&
              s[key] === (fixed ? `${fixed} ${raw}` : raw)
            );
          }))
    );
  });
}
