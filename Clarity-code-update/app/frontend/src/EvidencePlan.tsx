import { useState } from "react";
import { ArrowUpRight, ClipboardPlus } from "lucide-react";
import type { Brief, MeasurementPlanStep, MeasurementPlanText } from "./api/brief";
import type { Bundle, Evaluation, MetricId } from "../../shared/domain";
import type {
  CollaborationState,
  ActionDraft,
  ActionRoute,
} from "./collaboration";
import { buildActionDraft, DEMO_PERSONAS } from "./collaboration";
import { ActionLaunch } from "./Collaboration.tsx";
import { inputDisplay } from "../../shared/domain/product";
import { metricNames, Badge } from "./ui";

function PlanText({
  step,
  field,
}: {
  step: MeasurementPlanStep;
  field: keyof MeasurementPlanText;
}) {
  if (!step.model_additions) return <p>{step[field]}</p>;
  return (
    <>
      {step.code_guidance?.[field] && (
        <p className="plan-boundary">
          <strong>Required boundary:</strong> {step.code_guidance[field]}
        </p>
      )}
      <p className="plan-suggestion">
        <strong>AI suggestion:</strong> {step.model_additions[field]}
      </p>
    </>
  );
}

export function EvidencePlan({
  brief,
  evaluation,
  bundle,
  collaboration,
  onChange,
  onInspect,
  onActions,
  stale = false,
}: {
  brief: Brief;
  evaluation: Evaluation;
  bundle: Bundle;
  collaboration: CollaborationState;
  onChange: (state: CollaborationState) => void;
  onInspect: (id: MetricId) => void;
  onActions: () => void;
  stale?: boolean;
}) {
  const [selected, setSelected] = useState<{
      step: string;
      draft: ActionDraft;
    } | null>(null),
    plan = brief.measurement_plan;
  if (!plan)
    return (
      <section className="evidence-plan archived-plan">
        <h3>Evidence collection guidance</h3>
        <p>
          This earlier report predates the practical evidence-plan format. Its
          original wording is preserved; generate a current brief for a new
          plan.
        </p>
      </section>
    );
  const usable = plan.evaluation_id === evaluation.evaluation_id;
  function prepareFollowUp(step: MeasurementPlanStep) {
    const route: ActionRoute =
      step.method_id === "correction_task_timing"
        ? "correction_measurement"
        : step.method_id === "stage_time_reconciliation"
          ? "review_rework"
          : [
                "seat_workflow_review",
                "contract_allocation_review",
                "seat_workflow_and_contract_review",
              ].includes(step.method_id)
            ? "seat_demand"
            : step.method_id === "qa_definition_review"
              ? "quality_remediation"
              : "evidence_completion";
    const draft = buildActionDraft(evaluation, bundle, route);
    setSelected({
      step: step.step_id,
      draft: {
        ...draft,
        title: step.title,
        owner_persona_id:
          DEMO_PERSONAS.find((p) => p.role === step.owner_role)?.id ?? "",
        evidence_required: `${step.collection_method}\nAsk ${step.owner_role}: ${step.question}\nAvoid: ${step.pitfall}\nRequired evidence: ${step.required_fields.map((f) => f.label).join("; ")}`,
        review_condition: step.reassess_when,
      },
    });
  }
  return (
    <section
      className="evidence-plan"
      aria-label="Practical evidence collection plan"
    >
      <div className="section-heading">
        <div>
          <h2>How do we verify this?</h2>
          <p className="small">
            {plan.origin === "model"
              ? "AI-proposed evidence plan · review before use"
              : "Local evidence guidance · works offline"}
          </p>
        </div>
        <Badge tone={plan.origin === "model" ? "blue" : "neutral"}>
          {plan.origin === "model" ? "AI proposal" : "Local guidance"}
        </Badge>
      </div>
      <p className="small muted">
        A collection suggestion is not collected evidence or an investment
        decision. Independent financial and quality conditions still apply.
        {plan.steps.some((s) => s.model_additions) &&
          " Required boundaries are fixed application guidance; AI suggestions add collection methods and questions for human review."}
      </p>
      {!usable && (
        <p className="error">
          Plan reference does not match this report. Generate again before using
          it.
        </p>
      )}
      <div className="evidence-plan-steps">
        {plan.steps.map((step) => (
          <section className="evidence-plan-step" key={step.step_id}>
            <div className="row between wrap">
              <h3>{step.title}</h3>
              <Badge>{step.owner_role}</Badge>
            </div>
            <p className="plan-why">{step.why_this_evidence}</p>
            <div className="plan-text-group">
              <strong>Collect</strong>
              <PlanText step={step} field="collection_method" />
            </div>
            <div className="plan-text-group">
              <strong>Ask {step.owner_role}</strong>
              <PlanText step={step} field="question" />
            </div>
            <div className="plan-pitfall">
              <strong>Measurement pitfall</strong>
              <PlanText step={step} field="pitfall" />
            </div>
            <div className="plan-text-group">
              <strong>Review again when</strong>
              <PlanText step={step} field="reassess_when" />
            </div>
            <details className="plan-inputs">
              <summary>Evidence to collect and its current basis</summary>
              {step.required_fields.map((field) => (
                <div className="plan-field" key={field.field_id}>
                  <strong>{field.label}</strong>
                  <span>
                    {field.snapshot_status === "to_collect"
                      ? "To collect"
                      : inputDisplay(
                          field.field_id,
                          (
                            evaluation.record as unknown as Record<
                              string,
                              unknown
                            >
                          )[field.field_id],
                        )}
                  </span>
                  <small>
                    {field.provenance_kind ??
                      (field.snapshot_status === "missing"
                        ? "Not supplied"
                        : "No source supplied")}
                  </small>
                </div>
              ))}
              <div className="citation-row no-print">
                {step.metric_ids
                  .filter((id) => id in evaluation.metrics)
                  .map((id) => (
                    <button key={id} onClick={() => onInspect(id as MetricId)}>
                      {metricNames[id as MetricId]}
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
              </div>
            </details>
            <button
              className="button secondary no-print"
              disabled={stale || !usable}
              onClick={() => prepareFollowUp(step)}
            >
              <ClipboardPlus size={15} />
              Use this plan in a follow-up
            </button>
            {selected?.step === step.step_id && !stale && usable && (
              <div className="no-print">
                <ActionLaunch
                  key={step.step_id}
                  seed={selected.draft}
                  initiallyOpen
                  evaluation={evaluation}
                  bundle={bundle}
                  state={collaboration}
                  onChange={onChange}
                  onOpenActions={onActions}
                />
              </div>
            )}
          </section>
        ))}
      </div>
      <details className="plan-guardrails">
        <summary>Scope and review safeguards</summary>
        {plan.guardrails.map((text, i) => (
          <p key={i}>{text}</p>
        ))}
        <p>
          Evidence version {plan.evaluation_id}; {brief.prompt_version}. Plan
          method identifiers: {plan.steps.map((s) => s.method_id).join(", ")}.
        </p>
      </details>
    </section>
  );
}
