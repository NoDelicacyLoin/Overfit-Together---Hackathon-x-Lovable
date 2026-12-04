import { useRef, useState, useId } from "react";
import type { FormEvent, RefObject } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardList,
  Plus,
  UserRound,
} from "lucide-react";
import type { Bundle, Evaluation } from "../../shared/domain";
import {
  ACTION_ROUTES,
  ACTION_STATUSES,
  DEMO_PERSONAS,
  actionNeedsReview,
  actionIsActive,
  actionSummary,
  buildActionDraft,
  changePersona,
  createAction,
  evaluationChanges,
  getActivePersona,
  linkReevaluation,
  latestLinkedEvaluationId,
  suggestedActionRoutes,
  updateAction,
  workspaceActions,
} from "./collaboration";
import type {
  ActionDraft,
  ActionRoute,
  ActionStatus,
  CollaborationState,
  FollowUpAction,
} from "./collaboration";
import "./collaboration.css";

type StateProps = {
  state: CollaborationState;
  onChange: (state: CollaborationState) => void;
};
function displayDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
  );
}
function timestamp(value: string): string {
  return new Date(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
function currency(value: number | null | undefined): string {
  if (value === null || value === undefined) return "Unknown";
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(value);
}
export function PersonaMenu({
  state,
  onChange,
  companyName,
}: StateProps & { companyName: string }) {
  const person = getActivePersona(state),
    disclosure = useRef<HTMLDetailsElement>(null),
    trigger = useRef<HTMLElement>(null);
  function close(ref: RefObject<HTMLElement | null>) {
    if (disclosure.current) disclosure.current.open = false;
    ref.current?.focus();
  }
  return (
    <details
      className="persona-menu"
      ref={disclosure}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close(trigger);
        }
      }}
    >
      <summary
        ref={trigger}
        aria-label={`Account: ${person.name}, ${person.role}. Demo persona. Switch persona`}
      >
        <span className="persona-avatar" aria-hidden="true">
          {person.initials}
        </span>
        <span className="persona-trigger-copy">
          <strong>{person.name}</strong>
          <span>
            {person.role} <span className="persona-demo">Demo persona</span>
          </span>
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      <div className="persona-dropdown">
        <div className="persona-workspace">
          <UserRound size={18} aria-hidden="true" />
          <div>
            <strong>{companyName}</strong>
            <span>Local workspace · fictional collaborators</span>
          </div>
        </div>
        <p>
          Switch the person recording a decision or taking ownership. Everyone
          uses the same local data.
        </p>
        <div
          role="group"
          aria-label="Choose demo persona"
          className="persona-options"
        >
          {DEMO_PERSONAS.map((p) => (
            <button
              type="button"
              key={p.id}
              aria-pressed={p.id === person.id}
              onClick={() => {
                onChange(changePersona(state, p.id));
                close(trigger);
              }}
            >
              <span className="persona-avatar" aria-hidden="true">
                {p.initials}
              </span>
              <span>
                <strong>
                  {p.name}
                  <span className="persona-role">{p.role}</span>
                </strong>
                <small>{p.responsibility}</small>
              </span>
              {p.id === person.id && (
                <Check size={17} aria-label="Current persona" />
              )}
            </button>
          ))}
        </div>
        <p className="persona-disclosure">
          Demo identities are not authenticated accounts. This is a
          shared-device workflow, without production access controls.
        </p>
      </div>
    </details>
  );
}

interface ActionFormProps {
  draft: ActionDraft;
  onDraft: (draft: ActionDraft) => void;
  idPrefix: string;
  onRoute?: (route: ActionRoute) => void;
}
function ActionFields({
  draft,
  onDraft,
  idPrefix: prefix,
  onRoute,
}: ActionFormProps) {
  const idPrefix = prefix + "-" + useId();
  const field = (key: keyof ActionDraft, value: string) =>
    onDraft({ ...draft, [key]: value });
  return (
    <div className="action-fields">
      <label htmlFor={`${idPrefix}-route`}>
        Follow-up type
        <select
          id={`${idPrefix}-route`}
          value={draft.route}
          onChange={(e) =>
            onRoute
              ? onRoute(e.target.value as ActionRoute)
              : field("route", e.target.value)
          }
        >
          {ACTION_ROUTES.map((route) => (
            <option key={route.id} value={route.id}>
              {route.label}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={`${idPrefix}-title`}>
        Follow-up title
        <input
          id={`${idPrefix}-title`}
          value={draft.title}
          maxLength={160}
          onChange={(e) => field("title", e.target.value)}
          required
        />
      </label>
      <div className="action-field-row">
        <label htmlFor={`${idPrefix}-owner`}>
          Responsible person
          <select
            id={`${idPrefix}-owner`}
            value={draft.owner_persona_id}
            onChange={(e) => field("owner_persona_id", e.target.value)}
            required
          >
            <option value="">Choose a person</option>
            {DEMO_PERSONAS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.role}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={`${idPrefix}-date`}>
          Review date
          <input
            type="date"
            id={`${idPrefix}-date`}
            value={draft.review_date}
            onChange={(e) => field("review_date", e.target.value)}
            required
          />
        </label>
      </div>
      <label htmlFor={`${idPrefix}-evidence`}>
        Evidence to provide
        <textarea
          id={`${idPrefix}-evidence`}
          rows={3}
          value={draft.evidence_required}
          onChange={(e) => field("evidence_required", e.target.value)}
          required
        />
      </label>
      <label htmlFor={`${idPrefix}-condition`}>
        What the next review must establish
        <textarea
          id={`${idPrefix}-condition`}
          rows={3}
          value={draft.review_condition}
          onChange={(e) => field("review_condition", e.target.value)}
          required
        />
      </label>
    </div>
  );
}

interface ActionLaunchProps extends StateProps {
  evaluation: Evaluation;
  bundle: Bundle;
  onOpenActions?: (actionId?: string) => void;
  seed?: ActionDraft;
  initiallyOpen?: boolean;
}
export function ActionLaunch(props: ActionLaunchProps) {
  return <ActionComposer key={props.evaluation.evaluation_id} {...props} />;
}
function ActionComposer({
  evaluation,
  bundle,
  state,
  onChange,
  onOpenActions,
  seed,
  initiallyOpen,
}: ActionLaunchProps) {
  const [draft, setDraft] = useState(() =>
    seed ? { ...seed } : buildActionDraft(evaluation, bundle),
  );
  const [error, setError] = useState(""),
    [created, setCreated] = useState(false);
  const [createdId, setCreatedId] = useState<string>();
  const actor = getActivePersona(state),
    suggested = suggestedActionRoutes(evaluation, bundle);
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const next = createAction(state, draft, evaluation, bundle);
      onChange(next);
      setCreatedId(next.actions.at(-1)?.action_id);
      setError("");
      setCreated(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The follow-up could not be saved. Check the fields and try again.",
      );
    }
  }
  return (
    <details className="action-launch" open={initiallyOpen}>
      <summary>
        <span>
          <ClipboardList size={18} aria-hidden="true" />
          <strong>Turn this finding into a follow-up</strong>
        </span>
        <span>
          Create follow-up <Plus size={16} aria-hidden="true" />
        </span>
      </summary>
      <div className="action-composer">
        {created ? (
          <div className="action-created" role="status">
            <Check size={22} aria-hidden="true" />
            <div>
              <strong>Follow-up saved with an owner and review date.</strong>
              <p>
                {draft.title} · {displayDate(draft.review_date)}
              </p>
              {onOpenActions && (
                <button
                  className="button primary"
                  type="button"
                  onClick={() => onOpenActions(createdId)}
                >
                  Track follow-up <ArrowRight size={16} aria-hidden="true" />
                </button>
              )}
              <button
                className="text-button"
                type="button"
                onClick={() => setCreated(false)}
              >
                Create another follow-up
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <p className="action-suggestion">
              Suggested for this assessment:{" "}
              {suggested
                .map(
                  (route) => ACTION_ROUTES.find((r) => r.id === route)?.label,
                )
                .join("; ")}
              .
            </p>
            <ActionFields
              draft={draft}
              onDraft={setDraft}
              idPrefix={`create-${evaluation.evaluation_id}`}
              onRoute={(route) =>
                setDraft({
                  ...buildActionDraft(evaluation, bundle, route),
                  review_date: draft.review_date,
                })
              }
            />
            {error && (
              <p className="action-error" role="alert">
                {error}
              </p>
            )}
            <div className="action-form-footer">
              <span>
                Recorded by {actor.name} · {actor.role} · Demo persona
              </span>
              <button className="button primary" type="submit">
                <Plus size={16} aria-hidden="true" />
                Save follow-up
              </button>
            </div>
            <p className="action-boundary">
              Tracks evidence and human review. It does not change a budget,
              seat allocation or subscription.
            </p>
          </form>
        )}
      </div>
    </details>
  );
}

export interface ActionsDeskProps extends StateProps {
  bundle: Bundle | null;
  /** Current assessments only: these are the candidates for a new re-evaluation link. */
  evaluations: Evaluation[];
  /** Original immutable snapshots, including superseded assessments. */
  evaluationHistory?: Evaluation[];
  onOpenEvaluation: (evaluationId: string) => void;
}
export function ActionsDesk({
  state,
  onChange,
  bundle,
  evaluations,
  evaluationHistory = [],
  onOpenEvaluation,
}: ActionsDeskProps) {
  const [onlyMine, setOnlyMine] = useState(false),
    [status, setStatus] = useState("active"),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [createEvaluationId, setCreateEvaluationId] = useState("");
  const actions = workspaceActions(state, bundle),
    summary = actionSummary(state, bundle, new Date(), evaluations);
  const currentFor = (action: FollowUpAction) =>
    evaluations.find(
      (e) => e.pilot_id === action.pilot_id && e.month === action.month,
    );
  const reviewNeeded = actions.filter((action) =>
    actionNeedsReview(action, currentFor(action)),
  );
  const visible = actions
    .filter(
      (a) =>
        (!onlyMine || a.owner_persona_id === state.active_persona_id) &&
        (status === "all" ||
          (status === "active"
            ? actionIsActive(a, currentFor(a))
            : a.status === status)),
    )
    .sort(
      (a, b) =>
        a.review_date.localeCompare(b.review_date) ||
        b.created_at.localeCompare(a.created_at),
    );
  const selected =
    visible.find((a) => a.action_id === selectedId) ?? visible[0];
  const createEvaluation = evaluations.find(
    (e) => e.evaluation_id === createEvaluationId,
  );
  const actor = getActivePersona(state);
  if (!bundle)
    return (
      <section className="action-empty">
        <ClipboardList size={30} aria-hidden="true" />
        <h2>Start with a company assessment</h2>
        <p>
          Load a demo or prepare company data to create evidence follow-ups with
          a responsible person and review date.
        </p>
      </section>
    );
  return (
    <div className="actions-desk">
      <section className="actions-overview" aria-label="Follow-up summary">
        <div>
          <h2>Evidence into action</h2>
          <p>
            {summary.open} active follow-up{summary.open === 1 ? "" : "s"} for{" "}
            {bundle.company_name}. {summary.ready_for_review} ready for review
            {summary.overdue > 0 ? ` · ${summary.overdue} overdue` : ""}.
            {reviewNeeded.length > 0 &&
              ` ${reviewNeeded.length} historical closure${reviewNeeded.length === 1 ? " needs" : "s need"} a fresh assessment review.`}
          </p>
        </div>
        <p className="actions-current-person">
          You are {actor.name}
          <strong>{actor.role} · Demo persona</strong>
        </p>
      </section>
      <section
        className="actions-start"
        aria-labelledby="action-create-heading"
      >
        <div>
          <h3 id="action-create-heading">Create from an assessment</h3>
          <p>
            Choose the department and period. The follow-up preserves that
            assessment and its evidence context.
          </p>
        </div>
        <label
          htmlFor="action-evaluation-choice"
          className="action-evaluation-choice"
        >
          <span>Assessment</span>
          <select
            id="action-evaluation-choice"
            value={createEvaluationId}
            onChange={(e) => setCreateEvaluationId(e.target.value)}
          >
            <option value="">Choose a department and month</option>
            {evaluations.map((e) => {
              const pilot = bundle.pilots.find(
                  (p) => p.pilot_id === e.pilot_id,
                ),
                team = bundle.teams.find((t) => t.team_id === pilot?.team_id);
              return (
                <option value={e.evaluation_id} key={e.evaluation_id}>
                  {team?.department ?? pilot?.name ?? e.pilot_id} · {e.month}
                </option>
              );
            })}
          </select>
        </label>
        {createEvaluation && (
          <div className="actions-start-form">
            <ActionLaunch
              state={state}
              onChange={onChange}
              bundle={bundle}
              evaluation={createEvaluation}
              onOpenActions={(id) => {
                setCreateEvaluationId("");
                setStatus("active");
                setOnlyMine(false);
                setSelectedId(id ?? null);
              }}
            />
          </div>
        )}
      </section>
      <div className="actions-filter-bar">
        <label className="action-checkbox">
          <input
            type="checkbox"
            checked={onlyMine}
            onChange={(e) => setOnlyMine(e.target.checked)}
          />
          Assigned to me{" "}
          <span>({summary.assigned_to_me} active assignment(s))</span>
        </label>
        <label htmlFor="action-status-filter">
          Status
          <select
            id="action-status-filter"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="active">Active / needs review</option>
            <option value="all">All statuses</option>
            {ACTION_STATUSES.map((s) => (
              <option value={s.id} key={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!visible.length ? (
        <section className="action-empty">
          <ClipboardList size={30} aria-hidden="true" />
          <h3>
            {actions.length
              ? "No follow-ups match this view"
              : "No follow-ups yet"}
          </h3>
          <p>
            {actions.length
              ? "Change the status filter or show the whole team to find another follow-up."
              : "Create one from a department assessment. Choose the evidence, owner and date before saving."}
          </p>
          {actions.length > 0 && (
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                setOnlyMine(false);
                setStatus("all");
              }}
            >
              Show all follow-ups
            </button>
          )}
        </section>
      ) : (
        <div className="actions-workspace">
          <nav className="actions-list" aria-label="Saved follow-ups">
            {visible.map((a) => {
              const owner = DEMO_PERSONAS.find(
                  (p) => p.id === a.owner_persona_id,
                ),
                overdue =
                  actionIsActive(a, currentFor(a)) &&
                  a.review_date < new Date().toISOString().slice(0, 10);
              return (
                <button
                  type="button"
                  className={`action-list-item${a.action_id === selected?.action_id ? " selected" : ""}`}
                  key={a.action_id}
                  onClick={() => setSelectedId(a.action_id)}
                  aria-current={
                    a.action_id === selected?.action_id ? "true" : undefined
                  }
                >
                  <span className="action-item-context">
                    {a.department} · {a.month}
                  </span>
                  <strong>{a.title}</strong>
                  <span>
                    {owner?.name ?? "Owner unavailable"} · {owner?.role}
                  </span>
                  <span className="action-item-bottom">
                    <span className={`action-status action-status-${a.status}`}>
                      {ACTION_STATUSES.find((s) => s.id === a.status)?.label}
                    </span>
                    <span className={overdue ? "action-overdue" : ""}>
                      {overdue ? "Overdue " : "Review "}
                      {displayDate(a.review_date)}
                    </span>
                  </span>
                  {actionNeedsReview(a, currentFor(a)) && (
                    <span className="action-review-needed">
                      Current assessment not reviewed
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          {selected && (
            <ActionEditor
              key={selected.action_id}
              action={selected}
              state={state}
              onChange={onChange}
              bundle={bundle}
              evaluations={evaluations}
              evaluationHistory={evaluationHistory}
              onOpenEvaluation={onOpenEvaluation}
            />
          )}
        </div>
      )}
      <p className="action-boundary">
        Follow-ups and persona changes are saved on this device. They record
        responsibility and evidence; no external budget or subscription action
        is performed.
      </p>
    </div>
  );
}

function ActionEditor({
  action,
  state,
  onChange,
  bundle,
  evaluations,
  evaluationHistory = [],
  onOpenEvaluation,
}: ActionsDeskProps & { action: FollowUpAction; bundle: Bundle }) {
  const [draft, setDraft] = useState<ActionDraft>(() => ({
    title: action.title,
    route: action.route,
    evidence_required: action.evidence_required,
    review_condition: action.review_condition,
    owner_persona_id: action.owner_persona_id,
    review_date: action.review_date,
  }));
  const [status, setStatus] = useState<ActionStatus>(action.status),
    [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [saved, setSaved] = useState("");
  const actor = getActivePersona(state),
    original = [...evaluationHistory, ...evaluations].find(
      (e) => e.evaluation_id === action.initial_evaluation_id,
    );
  const current = evaluations.find(
    (e) => e.pilot_id === action.pilot_id && e.month === action.month,
  );
  const linked =
      current && latestLinkedEvaluationId(action) === current.evaluation_id,
    changed = current && current.evaluation_id !== action.initial_evaluation_id;
  const differences =
    original && current
      ? evaluationChanges(original, current, action.route)
      : [];
  const needsReview = actionNeedsReview(action, current);
  const closure = [...action.history]
    .reverse()
    .find(
      (entry) =>
        entry.kind === "status_changed" &&
        entry.evaluation_id === action.reviewed_evaluation_id,
    );
  const reviewedAssessment = [...evaluationHistory, ...evaluations].find(
    (evaluation) => evaluation.evaluation_id === action.reviewed_evaluation_id,
  );
  function save(event: FormEvent) {
    event.preventDefault();
    try {
      const next = updateAction(
        state,
        action.action_id,
        draft,
        status,
        note,
        new Date(),
        current ? { evaluation: current, bundle } : undefined,
      );
      onChange(next);
      setNote("");
      setError("");
      setSaved(
        next === state
          ? "No changes to save."
          : `Saved as ${actor.name} · ${actor.role}.`,
      );
    } catch (cause) {
      setSaved("");
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to save this follow-up.",
      );
    }
  }
  return (
    <section
      className="action-editor"
      aria-label={`Follow-up: ${action.title}`}
    >
      <header>
        <div>
          <h3>{action.department} follow-up</h3>
          <p>
            {action.company_name} · {action.month}
          </p>
        </div>
        <span className={`action-status action-status-${action.status}`}>
          {ACTION_STATUSES.find((s) => s.id === action.status)?.label}
        </span>
      </header>
      {action.status === "closed" && (
        <section
          className={`action-closure ${needsReview ? "action-closure-stale" : ""}`}
          aria-label="CFO closure status"
        >
          <h4>
            {needsReview
              ? "Current assessment has not been reviewed for closure"
              : "CFO review recorded for this assessment"}
          </h4>
          <p>
            {action.reviewed_evaluation_id
              ? `The follow-up was closed against ${currency(reviewedAssessment?.metrics.net_value.value)} estimated net capacity value${closure ? ` by ${closure.actor.name} · ${closure.actor.role} on ${timestamp(closure.at)}` : ""}.`
              : "This historical closure has no recorded assessment binding. Reopen it to review the current evidence."}{" "}
            {needsReview &&
              "The historical closure does not approve a newer or unavailable assessment."}
          </p>
          {action.reviewed_evaluation_id && (
            <button
              type="button"
              className="text-button"
              onClick={() => onOpenEvaluation(action.reviewed_evaluation_id!)}
            >
              View CFO-reviewed assessment
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              try {
                const next = updateAction(
                  state,
                  action.action_id,
                  action,
                  "in_progress",
                  "Explicitly reopened for a fresh evidence review. The previous CFO closure remains bound to its historical assessment.",
                );
                onChange(next);
                setStatus("in_progress");
                setNote("");
                setError("");
                setSaved(
                  "Follow-up reopened. Link the current assessment, then hand it to the CFO for review.",
                );
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "Unable to reopen this follow-up.",
                );
              }
            }}
          >
            Reopen follow-up for review
          </button>
        </section>
      )}
      <form onSubmit={save}>
        <fieldset
          className="action-form-group"
          disabled={action.status === "closed"}
        >
          <ActionFields
            draft={draft}
            onDraft={setDraft}
            idPrefix={`edit-${action.action_id}`}
          />
          <label
            htmlFor={`status-${action.action_id}`}
            className="action-status-field"
          >
            Follow-up status
            <select
              id={`status-${action.action_id}`}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as ActionStatus);
                setSaved("");
              }}
            >
              {ACTION_STATUSES.map((s) => (
                <option
                  key={s.id}
                  value={s.id}
                  disabled={s.id === "closed" && actor.role !== "CFO"}
                >
                  {s.id === "closed" ? "Closed (CFO review)" : s.label}
                </option>
              ))}
            </select>
          </label>
          <p className="action-help">
            Owners can collect evidence and mark ready for review. Final closure
            requires the CFO demo persona, a linked current assessment and a
            decision note. This enforces the demo responsibility flow; it is not
            production access control.
          </p>
          <label
            htmlFor={`note-${action.action_id}`}
            className="action-note-field"
          >
            Progress note <span>Required when changing status</span>
            <textarea
              id={`note-${action.action_id}`}
              rows={3}
              placeholder="What evidence was collected, what changed, and what remains?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {error && (
            <p className="action-error" role="alert">
              {error}
            </p>
          )}
          {saved && (
            <p className="action-success" role="status">
              {saved}
            </p>
          )}
          <div className="action-form-footer">
            <span>
              Recording as {actor.name} · {actor.role}
            </span>
            <button type="submit" className="button primary">
              Save progress
            </button>
          </div>
        </fieldset>
      </form>
      <section
        className="action-assessment"
        aria-labelledby={`assessment-${action.action_id}`}
      >
        <h4 id={`assessment-${action.action_id}`}>
          Re-evaluate after evidence changes
        </h4>
        <p>
          Update the source inputs or assumptions in the assessment, then link
          the new result here. Linking preserves the original and does not close
          this follow-up.
        </p>
        <div className="action-comparison">
          <div>
            <span>Original assessment</span>
            <strong>{currency(original?.metrics.net_value.value)}</strong>
            <span>
              {original
                ? `Quality: ${original.states.quality.label}`
                : "Historic snapshot unavailable"}
            </span>
            <button
              type="button"
              className="text-button"
              onClick={() => onOpenEvaluation(action.initial_evaluation_id)}
            >
              View original evidence
            </button>
          </div>
          <div>
            <span>
              {changed
                ? "Current assessment"
                : "Current assessment · unchanged"}
            </span>
            <strong>{currency(current?.metrics.net_value.value)}</strong>
            <span>
              {current
                ? `Quality: ${current.states.quality.label}`
                : "No current assessment for this period"}
            </span>
            {current && (
              <button
                type="button"
                className="text-button"
                onClick={() => onOpenEvaluation(current.evaluation_id)}
              >
                Open current assessment
              </button>
            )}
          </div>
        </div>
        {changed && (
          <div className="action-differences">
            <h4>What changed from the original</h4>
            {differences.length ? (
              <dl>
                {differences.map((difference) => (
                  <div key={difference.label}>
                    <dt>{difference.label}</dt>
                    <dd>
                      <span>{difference.before}</span>
                      <ArrowRight size={13} aria-label="changed to" />
                      <strong>{difference.after}</strong>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>
                Evidence or calculation identity changed. The displayed numeric
                inputs and outcomes are unchanged; inspect the source and policy
                references before reviewing.
              </p>
            )}
            <p>
              Current quality status:{" "}
              {current.states.quality.label.toLowerCase()}. QA is assessed
              independently of time assumptions.
            </p>
          </div>
        )}
        <button
          className="button secondary"
          type="button"
          disabled={!changed || !!linked || action.status === "closed"}
          onClick={() => {
            if (!current) return;
            try {
              onChange(
                linkReevaluation(state, action.action_id, current, bundle),
              );
              setError("");
              setSaved(
                "New evaluation linked. Review the evidence before changing the follow-up status.",
              );
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Unable to link the evaluation.",
              );
            }
          }}
        >
          {linked ? "Current evaluation linked" : "Link current evaluation"}
        </button>
        {!changed && (
          <p className="action-help">
            {current
              ? "The current result is still the original evaluation. Record new evidence or change a justified assumption before linking a new one."
              : "No current assessment is available for this pilot and month. Restore or prepare that assessment before linking it or recording a closure."}
          </p>
        )}
        <p className="action-help">
          Closing requires CFO review of the latest linked current evaluation
          and a progress note. A linked result can still be negative or carry
          quality warnings: the reviewer must explain the decision.
        </p>
        {action.linked_evaluation_ids.length > 0 && (
          <details className="action-linked-history">
            <summary>
              {action.linked_evaluation_ids.length} linked re-evaluation
              {action.linked_evaluation_ids.length === 1 ? "" : "s"}
            </summary>
            <ul>
              {action.linked_evaluation_ids.map((id, index) => (
                <li key={id}>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => onOpenEvaluation(id)}
                  >
                    View re-evaluation {index + 1}
                  </button>
                  <code>{id}</code>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <section className="action-history">
        <h4>Activity and hand-off</h4>
        <ol>
          {[...action.history].reverse().map((entry) => (
            <li key={entry.event_id}>
              <div>
                <strong>
                  {entry.actor.name} · {entry.actor.role}
                </strong>
                <time dateTime={entry.at}>{timestamp(entry.at)}</time>
              </div>
              <p>{entry.description}</p>
              {entry.changes && (
                <dl className="action-history-changes">
                  {Object.entries(entry.changes).map(([key, value]) => (
                    <div key={key}>
                      <dt>
                        {(
                          {
                            title: "Title",
                            route: "Follow-up type",
                            owner_persona_id: "Responsible person",
                            review_date: "Review date",
                            evidence_required: "Evidence requirement",
                            review_condition: "Review condition",
                          } as Record<string, string>
                        )[key] ?? key}
                      </dt>
                      <dd>
                        {key === "owner_persona_id"
                          ? `${DEMO_PERSONAS.find((p) => p.id === value.from)?.name ?? value.from} → ${DEMO_PERSONAS.find((p) => p.id === value.to)?.name ?? value.to}`
                          : `${value.from} → ${value.to}`}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          ))}
        </ol>
      </section>
      <details className="action-audit">
        <summary>Assessment and audit references</summary>
        <dl>
          <div>
            <dt>Initial assessment</dt>
            <dd>{action.initial_evaluation_id}</dd>
          </div>
          <div>
            <dt>Original dataset</dt>
            <dd>{action.dataset_version}</dd>
          </div>
          <div>
            <dt>Last CFO-reviewed assessment</dt>
            <dd>
              {action.reviewed_evaluation_id ?? "No bound CFO closure recorded"}
            </dd>
          </div>
          <div>
            <dt>Created by</dt>
            <dd>
              {action.created_by.name} · {action.created_by.role} ·{" "}
              {timestamp(action.created_at)}
            </dd>
          </div>
          <div>
            <dt>Last updated by</dt>
            <dd>
              {action.updated_by.name} · {action.updated_by.role} ·{" "}
              {timestamp(action.updated_at)}
            </dd>
          </div>
          <div>
            <dt>Follow-up reference</dt>
            <dd>{action.action_id}</dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
