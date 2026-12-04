// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createDemoBundle, evaluate } from "../shared/domain";
import { buildBriefPayload, createTemplateBrief } from "../frontend/src/api/brief";
import { EvidencePlan } from "../frontend/src/EvidencePlan";
import { ActionLaunch } from "../frontend/src/Collaboration.tsx";
import {
  DEFAULT_COLLABORATION,
  type CollaborationState,
} from "../frontend/src/collaboration";
afterEach(cleanup);
describe("turning a practical plan into an explicit, accessible follow-up", () => {
  it("distinguishes fixed measurement boundaries from the model contribution", () => {
    const bundle = createDemoBundle(),
      record = bundle.metric_records.find((r) => r.pilot_id === "support")!;
    const evaluation = evaluate(record, bundle.charter_clauses),
      brief = createTemplateBrief(
        buildBriefPayload(evaluation, bundle.charter_clauses),
      );
    const step = brief.measurement_plan!.steps[0];
    brief.measurement_plan!.origin = "model";
    step.code_guidance = {
      collection_method:
        "Retain distinct-task minutes and the comparison baseline.",
    };
    step.model_additions = {
      collection_method: "Attach the task identifier to the correction log.",
      question: step.question,
      pitfall: step.pitfall,
      reassess_when: step.reassess_when,
    };
    step.collection_method = `${step.code_guidance.collection_method} ${step.model_additions.collection_method}`;
    render(
      <EvidencePlan
        brief={brief}
        evaluation={evaluation}
        bundle={bundle}
        collaboration={DEFAULT_COLLABORATION}
        onChange={() => {}}
        onInspect={() => {}}
        onActions={() => {}}
      />,
    );
    const boundary = screen.getByText(/Retain distinct-task minutes/);
    const suggestion = screen.getByText(/Attach the task identifier/);
    expect(boundary.textContent).toContain("Required boundary:");
    expect(boundary.textContent).not.toContain("AI suggestion:");
    expect(suggestion.textContent).toContain("AI suggestion:");
    expect(
      screen.getByText(/Required boundaries are fixed application guidance/),
    ).toBeTruthy();
  });
  it("keeps each form label unique and does not create a task until Save", () => {
    const bundle = createDemoBundle(),
      record = bundle.metric_records.find((r) => r.pilot_id === "sales")!;
    const evaluation = evaluate(record, bundle.charter_clauses),
      brief = createTemplateBrief(
        buildBriefPayload(evaluation, bundle.charter_clauses),
      );
    const change = vi.fn<(state: CollaborationState) => void>();
    render(
      <>
        <EvidencePlan
          brief={brief}
          evaluation={evaluation}
          bundle={bundle}
          collaboration={DEFAULT_COLLABORATION}
          onChange={change}
          onInspect={() => {}}
          onActions={() => {}}
        />
        <ActionLaunch
          evaluation={evaluation}
          bundle={bundle}
          state={DEFAULT_COLLABORATION}
          onChange={change}
        />
      </>,
    );
    fireEvent.click(
      screen.getAllByRole("button", {
        name: /^Use this plan in a follow-up$/,
      })[0],
    );
    expect(change).not.toHaveBeenCalled();
    const ids = Array.from(document.querySelectorAll("[id]")).map((e) => e.id);
    expect(ids.length).toBe(new Set(ids).size);
    const titles = screen.getAllByLabelText("Follow-up title", { exact: true });
    expect(titles).toHaveLength(2);
    expect(titles[0].id).not.toBe(titles[1].id);
    const form = document.querySelector(".evidence-plan-step .action-launch")!;
    const route = form.querySelector("select") as HTMLSelectElement;
    expect(route.value).toBe("seat_demand");
    const save = Array.from(form.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Save follow-up"),
    )!;
    fireEvent.click(save);
    expect(change).toHaveBeenCalledTimes(1);
    const action = change.mock.calls[0][0].actions[0];
    expect(action.route).toBe("seat_demand");
    expect(action.owner_persona_id).toBe("demo-operations");
    expect(action.evidence_required).toContain(
      brief.measurement_plan!.steps[0].question,
    );
    expect(action.evidence_required).toContain(
      brief.measurement_plan!.steps[0].pitfall,
    );
    expect(action.initial_evaluation_id).toBe(evaluation.evaluation_id);
    expect(action.status).toBe("open");
  });
});
