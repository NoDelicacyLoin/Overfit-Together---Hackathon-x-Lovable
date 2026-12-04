import type { Bundle, Evaluation } from "../../shared/domain";

export type PersonaRole = "CFO" | "Finance" | "Operations" | "Quality";
export interface DemoPersona {
  id: string;
  name: string;
  role: PersonaRole;
  initials: string;
  responsibility: string;
}
/** Fictional collaborators, never authenticated identities or a permissions system. */
export const DEMO_PERSONAS: readonly DemoPersona[] = [
  {
    id: "demo-cfo",
    name: "Alex Morgan",
    role: "CFO",
    initials: "AM",
    responsibility: "Record investment decisions and coordinate the review.",
  },
  {
    id: "demo-finance",
    name: "Jamie Chen",
    role: "Finance",
    initials: "JC",
    responsibility: "Confirm fees, seat allocations and valuation assumptions.",
  },
  {
    id: "demo-operations",
    name: "Sam Taylor",
    role: "Operations",
    initials: "ST",
    responsibility: "Measure execution, review and correction time.",
  },
  {
    id: "demo-quality",
    name: "Priya Shah",
    role: "Quality",
    initials: "PS",
    responsibility: "Check comparable QA samples and approved quality limits.",
  },
];
export type ActionRoute =
  | "correction_measurement"
  | "quality_remediation"
  | "review_rework"
  | "seat_demand"
  | "evidence_completion";
export const ACTION_ROUTES: ReadonlyArray<{ id: ActionRoute; label: string }> =
  [
    { id: "correction_measurement", label: "Measure correction time" },
    { id: "quality_remediation", label: "Resolve quality risk" },
    { id: "review_rework", label: "Improve review and rework" },
    { id: "seat_demand", label: "Verify seat demand" },
    { id: "evidence_completion", label: "Complete missing evidence" },
  ];
export type ActionStatus =
  "open" | "in_progress" | "ready_for_review" | "closed";
export const ACTION_STATUSES: ReadonlyArray<{
  id: ActionStatus;
  label: string;
}> = [
  { id: "open", label: "Open" },
  { id: "in_progress", label: "In progress" },
  { id: "ready_for_review", label: "Ready for review" },
  { id: "closed", label: "Closed" },
];
export interface ActorSnapshot {
  persona_id: string;
  name: string;
  role: PersonaRole;
}
export interface ActionDraft {
  title: string;
  route: ActionRoute;
  evidence_required: string;
  review_condition: string;
  owner_persona_id: string;
  review_date: string;
}
export interface ActionHistoryEntry {
  event_id: string;
  kind:
    | "created"
    | "updated"
    | "status_changed"
    | "note_added"
    | "reevaluation_linked";
  actor: ActorSnapshot;
  at: string;
  description: string;
  evaluation_id?: string;
  changes?: Record<string, { from: string; to: string }>;
}
export interface FollowUpAction extends ActionDraft {
  action_id: string;
  company_name: string;
  dataset_version: string;
  pilot_id: string;
  department: string;
  pilot_name: string;
  month: string;
  initial_evaluation_id: string;
  linked_evaluation_ids: string[];
  latest_linked_evaluation_id?: string;
  /** Set only by an explicit CFO close; later inputs never rewrite this review. */
  reviewed_evaluation_id?: string;
  status: ActionStatus;
  created_by: ActorSnapshot;
  created_at: string;
  updated_by: ActorSnapshot;
  updated_at: string;
  history: ActionHistoryEntry[];
}
export interface CollaborationState {
  active_persona_id: string;
  actions: FollowUpAction[];
}
export const DEFAULT_COLLABORATION: CollaborationState = {
  active_persona_id: "demo-cfo",
  actions: [],
};
export function getActivePersona(state?: CollaborationState): DemoPersona {
  return (
    DEMO_PERSONAS.find((p) => p.id === state?.active_persona_id) ??
    DEMO_PERSONAS[0]
  );
}
export function actorSnapshot(persona: DemoPersona): ActorSnapshot {
  return { persona_id: persona.id, name: persona.name, role: persona.role };
}
function requireActor(state: CollaborationState): ActorSnapshot {
  const actor = DEMO_PERSONAS.find((p) => p.id === state.active_persona_id);
  if (!actor)
    throw Error("Choose a valid demo persona before recording an action.");
  return actorSnapshot(actor);
}
export function changePersona(
  state: CollaborationState,
  id: string,
): CollaborationState {
  if (!DEMO_PERSONAS.some((p) => p.id === id))
    throw Error("That demo persona is unavailable.");
  return { ...state, active_persona_id: id };
}
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
export function reviewDateInDays(now = new Date(), days = 7): string {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function validateActionDraft(
  draft: ActionDraft,
  now = new Date(),
  previousDate?: string,
): string[] {
  const errors: string[] = [];
  if (!draft.title.trim()) errors.push("Give this follow-up a clear title.");
  if (draft.title.trim().length > 160)
    errors.push("Keep the title within 160 characters.");
  if (!ACTION_ROUTES.some((r) => r.id === draft.route))
    errors.push("Choose a follow-up type.");
  if (!draft.evidence_required.trim())
    errors.push("Describe the evidence the owner needs to provide.");
  if (!draft.review_condition.trim())
    errors.push("Describe what must be checked at the next review.");
  if (!DEMO_PERSONAS.some((p) => p.id === draft.owner_persona_id))
    errors.push("Choose a responsible person from the workspace team.");
  if (!validDate(draft.review_date)) errors.push("Enter a valid review date.");
  else if (
    draft.review_date < now.toISOString().slice(0, 10) &&
    draft.review_date !== previousDate
  )
    errors.push("Choose today or a future review date.");
  return errors;
}
export function actionScope(evaluation: Evaluation, bundle: Bundle) {
  const pilot = bundle.pilots.find((p) => p.pilot_id === evaluation.pilot_id);
  if (!pilot)
    throw Error("This evaluation is not part of the current workspace.");
  const team = bundle.teams.find((t) => t.team_id === pilot.team_id);
  return {
    company_name: bundle.company_name,
    dataset_version: bundle.dataset_version,
    pilot_id: pilot.pilot_id,
    department: team?.department ?? team?.name ?? pilot.name,
    pilot_name: pilot.name,
    month: evaluation.month,
  };
}
export function suggestedActionRoutes(
  evaluation: Evaluation,
  bundle: Bundle,
): ActionRoute[] {
  actionScope(evaluation, bundle);
  const routes: ActionRoute[] = [];
  if (evaluation.states.adoption.status === "low") routes.push("seat_demand");
  if (evaluation.record.rework_hours_change === null)
    routes.push("correction_measurement");
  const hasAdditionalReview =
    (evaluation.record.review_hours_change ?? 0) > 0 ||
    (evaluation.record.rework_hours_change ?? 0) > 0;
  if (evaluation.states.finance.status === "negative" && hasAdditionalReview)
    routes.push("review_rework");
  if (evaluation.states.quality.status === "warning")
    routes.push("quality_remediation");
  if (
    evaluation.states.evidence.status === "unknown" ||
    evaluation.states.quality.status === "unknown" ||
    evaluation.states.finance.status === "unknown"
  )
    routes.push("evidence_completion");
  if (!routes.length) routes.push("evidence_completion");
  return [...new Set(routes)];
}
export function buildActionDraft(
  evaluation: Evaluation,
  bundle: Bundle,
  route = suggestedActionRoutes(evaluation, bundle)[0],
  now = new Date(),
): ActionDraft {
  const { department } = actionScope(evaluation, bundle);
  const common = { route, review_date: reviewDateInDays(now) };
  switch (route) {
    case "correction_measurement":
      return {
        ...common,
        title: `${department}: measure correction minutes`,
        owner_persona_id: "demo-operations",
        evidence_required:
          "Record total correction minutes per distinct task in a comparable sample, including every correction round. Confirm the baseline hours and the number of tasks requiring correction.",
        review_condition:
          "Replace or justify the correction-time assumption with sourced evidence; recalculate the financial threshold and review quality independently.",
      };
    case "quality_remediation":
      return {
        ...common,
        title: `${department}: investigate quality limits`,
        owner_persona_id: "demo-quality",
        evidence_required:
          "Review the error types in the current QA sample against the same baseline definition. Record confirmed critical errors, sample denominators and the proposed remediation.",
        review_condition:
          "Check the updated comparable QA sample against each approved quality limit. A positive financial estimate alone does not resolve this follow-up.",
      };
    case "review_rework":
      return {
        ...common,
        title: `${department}: separate review and rework effort`,
        owner_persona_id: "demo-operations",
        evidence_required:
          "Measure review and correction time separately on comparable tasks. Identify which correction steps consume the reported execution-time benefit and retain the source records.",
        review_condition:
          "Recalculate with the new review/rework inputs and check QA before recommending a revised pilot. High adoption alone is not evidence of value.",
      };
    case "seat_demand":
      return {
        ...common,
        title: `${department}: confirm seat demand and allocation`,
        owner_persona_id: "demo-finance",
        evidence_required:
          "Confirm assigned seats, active use and upcoming demand with the team owner. Check the invoice and contract renewal terms before proposing an allocation change.",
        review_condition:
          "Compare confirmed demand and revised costs in a new evaluation. Unused-seat cost is an allocation estimate, not a guaranteed cash saving; no subscription changes are executed here.",
      };
    default:
      return {
        ...common,
        title: `${department}: complete the review evidence`,
        owner_persona_id: "demo-finance",
        evidence_required:
          "Confirm the missing or disputed cost, time, adoption or quality inputs with their source owner. Preserve unknown values until evidence is available.",
        review_condition:
          "Link a new evaluation after the evidence is recorded and check the remaining limitations before recording a decision.",
      };
  }
}
function trimDraft(draft: ActionDraft): ActionDraft {
  return {
    title: draft.title.trim(),
    route: draft.route,
    evidence_required: draft.evidence_required.trim(),
    review_condition: draft.review_condition.trim(),
    owner_persona_id: draft.owner_persona_id,
    review_date: draft.review_date,
  };
}
export function createAction(
  state: CollaborationState,
  draft: ActionDraft,
  evaluation: Evaluation,
  bundle: Bundle,
  now = new Date(),
): CollaborationState {
  const actor = requireActor(state),
    errors = validateActionDraft(draft, now);
  if (errors.length) throw Error(errors.join(" "));
  const at = now.toISOString(),
    action_id = crypto.randomUUID();
  const action: FollowUpAction = {
    ...trimDraft(draft),
    ...actionScope(evaluation, bundle),
    action_id,
    initial_evaluation_id: evaluation.evaluation_id,
    linked_evaluation_ids: [],
    status: "open",
    created_by: actor,
    updated_by: actor,
    created_at: at,
    updated_at: at,
    history: [
      {
        event_id: crypto.randomUUID(),
        kind: "created",
        actor,
        at,
        description: `Created and assigned to ${DEMO_PERSONAS.find((p) => p.id === draft.owner_persona_id)!.name}.`,
        evaluation_id: evaluation.evaluation_id,
      },
    ],
  };
  return { ...state, actions: [...state.actions, action] };
}
function findAction(
  state: CollaborationState,
  actionId: string,
): FollowUpAction {
  const action = state.actions.find((a) => a.action_id === actionId);
  if (!action) throw Error("This follow-up could not be found.");
  return action;
}
export function updateAction(
  state: CollaborationState,
  actionId: string,
  draft: ActionDraft,
  status: ActionStatus,
  note: string,
  now = new Date(),
  reviewContext?: { evaluation: Evaluation; bundle: Bundle },
): CollaborationState {
  const actor = requireActor(state),
    previous = findAction(state, actionId);
  const errors = validateActionDraft(draft, now, previous.review_date);
  if (!ACTION_STATUSES.some((s) => s.id === status))
    errors.push("Choose a valid follow-up status.");
  if (status !== previous.status && !note.trim())
    errors.push("Add a progress note explaining the status change.");
  const closing = status === "closed" && previous.status !== "closed";
  if (closing) {
    if (actor.role !== "CFO")
      errors.push(
        "Only the CFO demo persona can record the final closure. Other owners can mark the follow-up ready for review. This is a demo responsibility rule, not production access control.",
      );
    if (!note.trim())
      errors.push(
        "Add a progress note explaining the CFO review and decision.",
      );
    if (!reviewContext)
      errors.push(
        "Open the current assessment context before closing this follow-up.",
      );
    else {
      if (
        !matchesActionScope(
          previous,
          reviewContext.evaluation,
          reviewContext.bundle,
        )
      )
        errors.push(
          "The current assessment must belong to the same company, pilot and month as this follow-up.",
        );
      if (
        reviewContext.evaluation.evaluation_id ===
          previous.initial_evaluation_id ||
        latestLinkedEvaluationId(previous) !==
          reviewContext.evaluation.evaluation_id
      )
        errors.push(
          "Link the current evaluation before closing this follow-up. An older linked assessment is not the current review.",
        );
    }
  }
  if (errors.length) throw Error(errors.join(" "));
  const at = now.toISOString(),
    cleaned = trimDraft(draft),
    history: ActionHistoryEntry[] = [];
  const changes = Object.fromEntries(
    Object.keys(cleaned)
      .filter(
        (key) =>
          cleaned[key as keyof ActionDraft] !==
          previous[key as keyof ActionDraft],
      )
      .map((key) => [
        key,
        {
          from: previous[key as keyof ActionDraft],
          to: cleaned[key as keyof ActionDraft],
        },
      ]),
  );
  if (
    previous.status === "closed" &&
    status === "closed" &&
    (Object.keys(changes).length || note.trim())
  )
    throw Error(
      "Reopen this follow-up before editing it or recording a new review. The historical CFO closure stays bound to its reviewed assessment.",
    );
  if (Object.keys(changes).length)
    history.push({
      event_id: crypto.randomUUID(),
      kind: "updated",
      actor,
      at,
      description: "Updated the owner, review plan or evidence requirement.",
      changes,
    });
  if (status !== previous.status)
    history.push({
      event_id: crypto.randomUUID(),
      kind: "status_changed",
      actor,
      at,
      description: `${ACTION_STATUSES.find((s) => s.id === previous.status)?.label} → ${ACTION_STATUSES.find((s) => s.id === status)?.label}.`,
      ...(closing
        ? { evaluation_id: reviewContext!.evaluation.evaluation_id }
        : {}),
    });
  if (note.trim())
    history.push({
      event_id: crypto.randomUUID(),
      kind: "note_added",
      actor,
      at,
      description: note.trim(),
    });
  if (!history.length) return state;
  return {
    ...state,
    actions: state.actions.map((action) =>
      action.action_id === actionId
        ? {
            ...previous,
            ...cleaned,
            status,
            ...(closing
              ? {
                  reviewed_evaluation_id:
                    reviewContext!.evaluation.evaluation_id,
                }
              : {}),
            updated_by: actor,
            updated_at: at,
            history: [...previous.history, ...history],
          }
        : action,
    ),
  };
}
function matchesActionScope(
  action: FollowUpAction,
  evaluation: Evaluation,
  bundle: Bundle,
): boolean {
  return (
    action.company_name === bundle.company_name &&
    bundle.pilots.some((p) => p.pilot_id === action.pilot_id) &&
    action.pilot_id === evaluation.pilot_id &&
    action.month === evaluation.month &&
    evaluation.record.pilot_id === evaluation.pilot_id &&
    evaluation.record.month === evaluation.month &&
    bundle.metric_records.some(
      (record) =>
        record.record_id === evaluation.record.record_id &&
        record.pilot_id === evaluation.pilot_id &&
        record.month === evaluation.month,
    )
  );
}
export function latestLinkedEvaluationId(
  action: FollowUpAction,
): string | undefined {
  return (
    action.latest_linked_evaluation_id ?? action.linked_evaluation_ids.at(-1)
  );
}
export function actionNeedsReview(
  action: FollowUpAction,
  current?: Evaluation,
): boolean {
  return (
    action.status === "closed" &&
    (!action.reviewed_evaluation_id ||
      !current ||
      action.reviewed_evaluation_id !== current.evaluation_id)
  );
}
/** Historical closure does not remove a changed assessment from the active queue. */
export function actionIsActive(
  action: FollowUpAction,
  current?: Evaluation,
): boolean {
  return action.status !== "closed" || actionNeedsReview(action, current);
}
export function linkReevaluation(
  state: CollaborationState,
  actionId: string,
  evaluation: Evaluation,
  bundle: Bundle,
  now = new Date(),
): CollaborationState {
  const actor = requireActor(state),
    action = findAction(state, actionId);
  if (!matchesActionScope(action, evaluation, bundle))
    throw Error(
      "Choose a new evaluation for the same company, pilot and month.",
    );
  if (evaluation.evaluation_id === action.initial_evaluation_id)
    throw Error(
      "Update the evidence or assumptions first; the original evaluation is already linked.",
    );
  if (action.status === "closed")
    throw Error(
      "Reopen this follow-up before linking a new evaluation. The historical closure remains bound to its reviewed assessment.",
    );
  if (latestLinkedEvaluationId(action) === evaluation.evaluation_id)
    return state;
  const at = now.toISOString();
  return {
    ...state,
    actions: state.actions.map((a) =>
      a.action_id === actionId
        ? {
            ...a,
            linked_evaluation_ids: a.linked_evaluation_ids.includes(
              evaluation.evaluation_id,
            )
              ? a.linked_evaluation_ids
              : [...a.linked_evaluation_ids, evaluation.evaluation_id],
            latest_linked_evaluation_id: evaluation.evaluation_id,
            updated_by: actor,
            updated_at: at,
            history: [
              ...a.history,
              {
                event_id: crypto.randomUUID(),
                kind: "reevaluation_linked",
                actor,
                at,
                description:
                  "Linked a new evaluation for review. This does not change the original assessment or close the follow-up.",
                evaluation_id: evaluation.evaluation_id,
              },
            ],
          }
        : a,
    ),
  };
}
export function workspaceActions(
  state: CollaborationState,
  bundle: Bundle | null,
): FollowUpAction[] {
  if (!bundle) return [];
  return state.actions.filter(
    (a) =>
      a.company_name === bundle.company_name &&
      bundle.pilots.some((p) => p.pilot_id === a.pilot_id),
  );
}
export function actionSummary(
  state: CollaborationState,
  bundle: Bundle | null,
  now = new Date(),
  evaluations: Evaluation[] = [],
) {
  const all = workspaceActions(state, bundle),
    active = all.filter((a) =>
      actionIsActive(
        a,
        evaluations.find(
          (e) => e.pilot_id === a.pilot_id && e.month === a.month,
        ),
      ),
    );
  return {
    total: all.length,
    open: active.length,
    assigned_to_me: active.filter(
      (a) => a.owner_persona_id === state.active_persona_id,
    ).length,
    overdue: active.filter(
      (a) => a.review_date < now.toISOString().slice(0, 10),
    ).length,
    ready_for_review: active.filter((a) => a.status === "ready_for_review")
      .length,
  };
}

export interface EvaluationChange {
  label: string;
  before: string;
  after: string;
}
/** Shows persisted facts; this never attributes a source edit to the person who linked it. */
export function evaluationChanges(
  original: Evaluation,
  current: Evaluation,
  route?: ActionRoute,
): EvaluationChange[] {
  if (
    original.pilot_id !== current.pilot_id ||
    original.month !== current.month
  )
    throw Error("Compare evaluations for the same pilot and month.");
  const present = (value: number | null, unit: string) =>
    value === null
      ? "Unknown"
      : `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(value)}${unit ? ` ${unit}` : ""}`;
  const changes: EvaluationChange[] = [];
  const values: Array<[string, number | null, number | null, string]> = [
    [
      "Correction-time assumption",
      original.scenario_minutes,
      current.scenario_minutes,
      "min/task",
    ],
    [
      "Execution hours saved",
      original.record.execution_hours_saved,
      current.record.execution_hours_saved,
      "h",
    ],
    [
      "Additional review",
      original.record.review_hours_change,
      current.record.review_hours_change,
      "h",
    ],
    [
      "Direct additional rework",
      original.record.rework_hours_change,
      current.record.rework_hours_change,
      "h",
    ],
    [
      "Baseline rework",
      original.record.baseline_rework_hours,
      current.record.baseline_rework_hours,
      "h",
    ],
    [
      "Confirmed correction tasks",
      original.record.current_correction_count,
      current.record.current_correction_count,
      "tasks",
    ],
    [
      "Subscription",
      original.record.subscription_gbp,
      current.record.subscription_gbp,
      "GBP",
    ],
    ["API fees", original.record.api_gbp, current.record.api_gbp, "GBP"],
    [
      "Other AI fees",
      original.record.other_ai_gbp,
      current.record.other_ai_gbp,
      "GBP",
    ],
    [
      "Training/setup allocated",
      original.record.setup_training_allocated_gbp,
      current.record.setup_training_allocated_gbp,
      "GBP",
    ],
    [
      "Labour value rate",
      original.record.labour_rate_gbp,
      current.record.labour_rate_gbp,
      "GBP/h",
    ],
    ["Assigned seats", original.record.seats, current.record.seats, "seats"],
    [
      "Active users",
      original.record.active_users,
      current.record.active_users,
      "users",
    ],
    [
      "Baseline QA errors",
      original.record.baseline_errors,
      current.record.baseline_errors,
      "tasks",
    ],
    [
      "Baseline QA sample",
      original.record.baseline_checked,
      current.record.baseline_checked,
      "tasks",
    ],
    [
      "Current QA errors",
      original.record.current_errors,
      current.record.current_errors,
      "tasks",
    ],
    [
      "Current QA sample",
      original.record.current_checked,
      current.record.current_checked,
      "tasks",
    ],
    [
      "Confirmed critical errors",
      original.record.critical_errors,
      current.record.critical_errors,
      "tasks",
    ],
    [
      "Estimated net capacity value",
      original.metrics.net_value.value,
      current.metrics.net_value.value,
      "GBP",
    ],
    [
      "Estimated Productivity ROI",
      original.metrics.productivity_roi_pct.value,
      current.metrics.productivity_roi_pct.value,
      "%",
    ],
  ];
  for (const [label, before, after, unit] of values)
    if (before !== after)
      changes.push({
        label,
        before: present(before, unit),
        after: present(after, unit),
      });
  for (const key of ["finance", "adoption", "quality"] as const)
    if (original.states[key].label !== current.states[key].label)
      changes.push({
        label: `${key[0].toUpperCase()}${key.slice(1)} status`,
        before: original.states[key].label,
        after: current.states[key].label,
      });
  if (original.recommendation !== current.recommendation)
    changes.push({
      label: "Recommendation",
      before: original.recommendation,
      after: current.recommendation,
    });
  if (original.rules_version !== current.rules_version)
    changes.push({
      label: "Review policy version",
      before: original.rules_version,
      after: current.rules_version,
    });
  const preferred =
    route === "seat_demand"
      ? ["Assigned seats", "Active users", "Subscription"]
      : route === "quality_remediation"
        ? ["Current QA errors", "Current QA sample", "Quality status"]
        : route === "correction_measurement"
          ? [
              "Correction-time assumption",
              "Direct additional rework",
              "Confirmed correction tasks",
            ]
          : ["Additional review", "Direct additional rework"];
  return changes.sort(
    (a, b) =>
      (preferred.includes(a.label) ? preferred.indexOf(a.label) : 100) -
      (preferred.includes(b.label) ? preferred.indexOf(b.label) : 100),
  );
}
