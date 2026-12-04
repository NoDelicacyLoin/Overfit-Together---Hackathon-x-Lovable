// @vitest-environment jsdom
import { createElement, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  ActionLaunch,
  ActionsDesk,
  PersonaMenu,
} from "../frontend/src/Collaboration.tsx";
import { createDemoBundle, evaluate } from "../shared/domain";
import {
  DEFAULT_COLLABORATION,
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
  validateActionDraft,
  workspaceActions,
} from "../frontend/src/collaboration";
import type { ActionStatus } from "../frontend/src/collaboration";
import type { CollaborationState } from "../frontend/src/collaboration";

const now = new Date("2026-12-04T10:00:00Z");
const bundle = createDemoBundle();
const assess = (index = 0, minutes?: number) =>
  evaluate(
    bundle.metric_records[index],
    bundle.charter_clauses.filter(
      (c) => c.pilot_id === bundle.metric_records[index].pilot_id,
    ),
    {
      dataset_version: bundle.dataset_version,
      scenarioMinutes: minutes,
      created_at: now.toISOString(),
    },
  );
const makeAction = () =>
  createAction(
    structuredClone(DEFAULT_COLLABORATION),
    buildActionDraft(assess(), bundle, "correction_measurement", now),
    assess(),
    bundle,
    now,
  );
afterEach(cleanup);

describe("Demo identities and explicit responsibility", () => {
  it("switches stable personas without modifying the shared actions", () => {
    const state = makeAction(),
      next = changePersona(state, "demo-operations");
    expect(getActivePersona(next).role).toBe("Operations");
    expect(next.actions).toBe(state.actions);
    expect(state.active_persona_id).toBe("demo-cfo");
    expect(() => changePersona(state, "fake-login")).toThrow("unavailable");
  });
  it("binds creation and updates to actual selected demo actors", () => {
    const state = makeAction(),
      action = state.actions[0];
    expect(action.created_by).toMatchObject({
      persona_id: "demo-cfo",
      role: "CFO",
    });
    const updated = updateAction(
      changePersona(state, "demo-operations"),
      action.action_id,
      action,
      "in_progress",
      "Collecting a comparable sample of distinct correction tasks.",
      now,
    );
    expect(updated.actions[0].updated_by.role).toBe("Operations");
    expect(updated.actions[0].created_by.role).toBe("CFO");
    expect(updated.actions[0].history.at(-1)?.actor.persona_id).toBe(
      "demo-operations",
    );
    expect(() =>
      createAction(
        { ...state, active_persona_id: "arbitrary-name" },
        action,
        assess(),
        bundle,
        now,
      ),
    ).toThrow("valid demo persona");
  });
});

describe("Action workspace interaction", () => {
  it("prefills an editable measurement plan without creating an action until Save is pressed", () => {
    let calls = 0,
      persisted: CollaborationState | undefined;
    const seed = {
      ...buildActionDraft(assess(), bundle),
      title: "Collect a comparable correction sample",
      evidence_required:
        "Record distinct tasks and total correction minutes with the approved source.",
      owner_persona_id: "demo-quality",
    };
    render(
      createElement(ActionLaunch, {
        state: structuredClone(DEFAULT_COLLABORATION),
        onChange: (next: CollaborationState) => {
          calls++;
          persisted = next;
        },
        evaluation: assess(),
        bundle,
        seed,
        initiallyOpen: true,
      }),
    );
    expect(calls).toBe(0);
    expect(
      (
        screen.getByRole("textbox", {
          name: "Follow-up title",
        }) as HTMLInputElement
      ).value,
    ).toBe(seed.title);
    fireEvent.change(screen.getByRole("textbox", { name: "Follow-up title" }), {
      target: { value: "Review the sourced correction sample" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save follow-up" }));
    expect(calls).toBe(1);
    expect(persisted?.actions[0]).toMatchObject({
      title: "Review the sourced correction sample",
      owner_persona_id: "demo-quality",
      created_by: { persona_id: "demo-cfo" },
    });
  });
  it("saves a contextual follow-up with the current actor through the real form", () => {
    let persisted: CollaborationState | undefined;
    render(
      createElement(ActionLaunch, {
        state: structuredClone(DEFAULT_COLLABORATION),
        onChange: (next: CollaborationState) => {
          persisted = next;
        },
        bundle,
        evaluation: assess(),
      }),
    );
    fireEvent.click(screen.getByText("Turn this finding into a follow-up"));
    fireEvent.click(screen.getByRole("button", { name: "Save follow-up" }));
    expect(persisted?.actions[0]).toMatchObject({
      route: "correction_measurement",
      owner_persona_id: "demo-operations",
      created_by: { persona_id: "demo-cfo" },
      initial_evaluation_id: assess().evaluation_id,
    });
    expect(screen.getByRole("status").textContent).toContain("Follow-up saved");
  });
  it("filters real ownership, switches actor, links changed evidence and requires manual closure", () => {
    let saved: CollaborationState = makeAction();
    function Workspace() {
      const [state, setState] = useState(saved);
      const update = (next: CollaborationState) => {
        saved = next;
        setState(next);
      };
      return createElement(
        "div",
        {},
        createElement(PersonaMenu, {
          state,
          onChange: update,
          companyName: bundle.company_name,
        }),
        createElement(ActionsDesk, {
          state,
          onChange: update,
          bundle,
          evaluations: [assess(0, 50)],
          evaluationHistory: [assess()],
          onOpenEvaluation: () => {},
        }),
      );
    }
    render(createElement(Workspace));
    fireEvent.click(screen.getByRole("checkbox", { name: /Assigned to me/ }));
    expect(screen.getByText("No follow-ups match this view")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Account: Alex Morgan/));
    fireEvent.click(screen.getByRole("button", { name: /Sam Taylor/ }));
    expect(
      screen.getByRole("textbox", { name: "Follow-up title" }),
    ).toBeTruthy();
    expect(screen.getByText("35 min/task")).toBeTruthy();
    expect(screen.getByText("50 min/task")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Follow-up status"), {
      target: { value: "closed" },
    });
    fireEvent.change(screen.getByLabelText(/Progress note/), {
      target: {
        value: "Investigation completed; financial and quality risks remain.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save progress" }));
    expect(screen.getByRole("alert").textContent).toContain(
      "Only the CFO demo persona",
    );
    fireEvent.change(screen.getByLabelText("Follow-up status"), {
      target: { value: "ready_for_review" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save progress" }));
    expect(saved.actions[0].status).toBe("ready_for_review");
    fireEvent.click(
      screen.getByRole("button", { name: "Link current evaluation" }),
    );
    expect(saved.actions[0].status).toBe("ready_for_review");
    expect(saved.actions[0].history.at(-1)?.actor.role).toBe("Operations");
    fireEvent.click(screen.getByRole("checkbox", { name: /Assigned to me/ }));
    fireEvent.click(screen.getByLabelText(/Account: Sam Taylor/));
    fireEvent.click(screen.getByRole("button", { name: /Alex Morgan/ }));
    fireEvent.change(screen.getByLabelText("Follow-up status"), {
      target: { value: "closed" },
    });
    fireEvent.change(screen.getByLabelText(/Progress note/), {
      target: {
        value:
          "CFO reviewed the latest financial result and independent QA warning; investigation completed without approving expansion.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save progress" }));
    expect(saved.actions[0].status).toBe("closed");
    expect(saved.actions[0].initial_evaluation_id).toBe(assess().evaluation_id);
    expect(saved.actions[0].linked_evaluation_ids).toEqual([
      assess(0, 50).evaluation_id,
    ]);
    expect(saved.actions[0].reviewed_evaluation_id).toBe(
      assess(0, 50).evaluation_id,
    );
    expect(saved.actions[0].updated_by.role).toBe("CFO");
    expect(assess(0, 50).states.quality.label).toBe("Warning");
  });
});

describe("Follow-up plans and input rules", () => {
  it("suggests different routes from facts, unaffected by renamed or reordered departments", () => {
    expect(suggestedActionRoutes(assess(0), bundle)[0]).toBe(
      "correction_measurement",
    );
    expect(suggestedActionRoutes(assess(1), bundle)[0]).toBe("review_rework");
    expect(suggestedActionRoutes(assess(2), bundle)[0]).toBe("seat_demand");
    const renamed = structuredClone(bundle);
    renamed.teams.reverse().forEach((team, index) => {
      team.department = ["Unrelated", "Sales", "Engineering"][index];
      team.name = `Team ${index}`;
    });
    renamed.pilots.reverse();
    for (let index = 0; index < 3; index++)
      expect(suggestedActionRoutes(assess(index), renamed)).toEqual(
        suggestedActionRoutes(assess(index), bundle),
      );
    expect(
      buildActionDraft(assess(0), renamed, undefined, now).title,
    ).toContain("Engineering");
  });
  it("does not describe low adoption as lost value or promise recoverable savings", () => {
    const draft = buildActionDraft(assess(2), bundle, "seat_demand", now);
    expect(draft.review_condition).toContain("not a guaranteed cash saving");
    expect(draft.evidence_required).toContain("contract renewal terms");
    expect(draft.review_condition).not.toContain("financial gap");
  });
  it("assigns missing rework measurement to Operations even without an estimated range or count", () => {
    const incomplete = structuredClone(assess());
    incomplete.record.current_correction_count = null;
    incomplete.record.rework_minutes_scenarios = null;
    incomplete.scenarios = null;
    incomplete.scenario_minutes = null;
    const draft = buildActionDraft(incomplete, bundle, undefined, now);
    expect(draft.route).toBe("correction_measurement");
    expect(draft.owner_persona_id).toBe("demo-operations");
    expect(draft.evidence_required).toContain(
      "number of tasks requiring correction",
    );
  });
  it("rejects unknown owners, blank evidence, impossible dates and newly scheduled past dates", () => {
    const draft = buildActionDraft(assess(), bundle, undefined, now);
    expect(draft.review_date).toBe("2026-12-11");
    for (const patch of [
      { owner_persona_id: "ghost" },
      { title: " " },
      { evidence_required: "" },
      { review_condition: " " },
      { review_date: "2026-02-30" },
      { review_date: "2026-12-03" },
    ])
      expect(
        validateActionDraft({ ...draft, ...patch }, now).length,
      ).toBeGreaterThan(0);
    expect(
      validateActionDraft({ ...draft, review_date: "2026-12-04" }, now),
    ).toEqual([]);
    expect(
      validateActionDraft(
        { ...draft, review_date: "2026-12-03" },
        now,
        "2026-12-03",
      ),
    ).toEqual([]);
  });
  it("retains explicit before/after changes and requires explanation for status changes", () => {
    const state = makeAction(),
      action = state.actions[0];
    expect(() =>
      updateAction(state, action.action_id, action, "in_progress", "", now),
    ).toThrow("progress note");
    expect(() =>
      updateAction(
        state,
        action.action_id,
        action,
        "fake" as ActionStatus,
        "note",
        now,
      ),
    ).toThrow("valid follow-up status");
    const next = updateAction(
      state,
      action.action_id,
      { ...action, owner_persona_id: "demo-quality" },
      "in_progress",
      "Quality will review sample definitions first.",
      now,
    );
    expect(
      next.actions[0].history.find((e) => e.kind === "updated")?.changes
        ?.owner_persona_id,
    ).toEqual({ from: "demo-operations", to: "demo-quality" });
    expect(state.actions[0].owner_persona_id).toBe("demo-operations");
  });
  it("cannot overwrite immutable links or workspace identity through an extended form object", () => {
    const state = makeAction(),
      original = state.actions[0];
    const extendedDraft = {
      ...original,
      company_name: "Another company",
      month: "1900-01",
      initial_evaluation_id: "forged",
      linked_evaluation_ids: ["forged"],
      latest_linked_evaluation_id: "forged",
      reviewed_evaluation_id: "forged",
      title: "Revised measurement title",
    };
    const next = updateAction(
      state,
      original.action_id,
      extendedDraft,
      "open",
      "Clarified the task.",
      now,
    ).actions[0];
    expect(next.initial_evaluation_id).toBe(original.initial_evaluation_id);
    expect(next.company_name).toBe(original.company_name);
    expect(next.month).toBe(original.month);
    expect(next.linked_evaluation_ids).toEqual([]);
    expect(next.latest_linked_evaluation_id).toBeUndefined();
    expect(next.reviewed_evaluation_id).toBeUndefined();
    expect(next.title).toBe("Revised measurement title");
  });
});

describe("Workspace isolation, re-evaluation and human closure", () => {
  it("blocks stale linked assessments and preserves both CFO closure versions across explicit reopening", () => {
    const state = makeAction(),
      action = state.actions[0],
      second = assess(0, 20),
      third = assess(0, 50);
    const linked = linkReevaluation(
      state,
      action.action_id,
      second,
      bundle,
      now,
    );
    expect(() =>
      updateAction(
        linked,
        action.action_id,
        action,
        "closed",
        "CFO checked the current state.",
        now,
        { evaluation: third, bundle },
      ),
    ).toThrow("Link the current evaluation");
    const closed = updateAction(
      linked,
      action.action_id,
      action,
      "closed",
      "Reviewed the optimistic scenario with its separate QA warning.",
      now,
      { evaluation: second, bundle },
    );
    expect(closed.actions[0].reviewed_evaluation_id).toBe(second.evaluation_id);
    expect(actionNeedsReview(closed.actions[0], second)).toBe(false);
    expect(actionNeedsReview(closed.actions[0], third)).toBe(true);
    expect(actionNeedsReview(closed.actions[0])).toBe(true);
    expect(() =>
      updateAction(
        closed,
        action.action_id,
        action,
        "closed",
        "Now approve another result.",
        now,
        { evaluation: third, bundle },
      ),
    ).toThrow("Reopen");
    expect(() =>
      linkReevaluation(closed, action.action_id, third, bundle, now),
    ).toThrow("Reopen");
    expect(() =>
      updateAction(
        closed,
        action.action_id,
        { ...action, title: "Silent closed edit" },
        "closed",
        "",
        now,
      ),
    ).toThrow("Reopen");
    const forgedReviewDraft = {
      ...action,
      reviewed_evaluation_id: "forged",
      latest_linked_evaluation_id: "forged",
    };
    const reopened = updateAction(
      changePersona(closed, "demo-operations"),
      action.action_id,
      forgedReviewDraft,
      "in_progress",
      "New evidence requires a fresh review.",
      now,
    );
    expect(reopened.actions[0].reviewed_evaluation_id).toBe(
      second.evaluation_id,
    );
    expect(reopened.actions[0].latest_linked_evaluation_id).toBe(
      second.evaluation_id,
    );
    expect(reopened.actions[0].status).toBe("in_progress");
    const relinked = linkReevaluation(
      reopened,
      action.action_id,
      third,
      bundle,
      now,
    );
    const ready = updateAction(
      relinked,
      action.action_id,
      action,
      "ready_for_review",
      "New correction sample attached; ready for CFO review.",
      now,
    );
    expect(() =>
      updateAction(
        ready,
        action.action_id,
        action,
        "closed",
        "Owner wants to close.",
        now,
        { evaluation: third, bundle },
      ),
    ).toThrow("Only the CFO");
    const reclosed = updateAction(
      changePersona(ready, "demo-cfo"),
      action.action_id,
      action,
      "closed",
      "Reviewed the current negative outcome. Investigation completed; expansion remains unsupported.",
      now,
      { evaluation: third, bundle },
    );
    expect(reclosed.actions[0].reviewed_evaluation_id).toBe(
      third.evaluation_id,
    );
    expect(
      reclosed.actions[0].history
        .filter(
          (entry) => entry.kind === "status_changed" && entry.evaluation_id,
        )
        .map((entry) => entry.evaluation_id),
    ).toEqual([second.evaluation_id, third.evaluation_id]);
    expect(closed.actions[0].reviewed_evaluation_id).toBe(second.evaluation_id);
  });
  it("requires CFO identity and a valid current workspace context even after evidence was linked", () => {
    const state = makeAction(),
      action = state.actions[0],
      fresh = assess(0, 50),
      linked = linkReevaluation(state, action.action_id, fresh, bundle, now);
    expect(() =>
      updateAction(
        linked,
        action.action_id,
        action,
        "closed",
        "Decision note",
        now,
      ),
    ).toThrow("current assessment context");
    for (const actor of ["demo-operations", "demo-finance", "demo-quality"])
      expect(() =>
        updateAction(
          changePersona(linked, actor),
          action.action_id,
          action,
          "closed",
          "Decision note",
          now,
          { evaluation: fresh, bundle },
        ),
      ).toThrow("Only the CFO");
    for (const context of [
      {
        evaluation: fresh,
        bundle: { ...bundle, company_name: "Other company" },
      },
      { evaluation: assess(2), bundle },
      { evaluation: { ...fresh, month: "2026-12" }, bundle },
      { evaluation: fresh, bundle: { ...bundle, pilots: [] } },
      { evaluation: fresh, bundle: { ...bundle, metric_records: [] } },
    ])
      expect(() =>
        updateAction(
          linked,
          action.action_id,
          action,
          "closed",
          "Decision note",
          now,
          context,
        ),
      ).toThrow("same company, pilot and month");
    expect(() =>
      updateAction(linked, action.action_id, action, "closed", "", now, {
        evaluation: fresh,
        bundle,
      }),
    ).toThrow("progress note");
  });
  it("can explicitly relink a previously seen assessment without duplicating history references", () => {
    const state = makeAction(),
      action = state.actions[0],
      second = assess(0, 20),
      third = assess(0, 50);
    const linked = linkReevaluation(
      linkReevaluation(state, action.action_id, second, bundle, now),
      action.action_id,
      third,
      bundle,
      now,
    );
    expect(latestLinkedEvaluationId(linked.actions[0])).toBe(
      third.evaluation_id,
    );
    expect(() =>
      updateAction(
        linked,
        action.action_id,
        action,
        "closed",
        "Decision note",
        now,
        { evaluation: second, bundle },
      ),
    ).toThrow("Link the current evaluation");
    const relinked = linkReevaluation(
      linked,
      action.action_id,
      second,
      bundle,
      now,
    );
    expect(latestLinkedEvaluationId(relinked.actions[0])).toBe(
      second.evaluation_id,
    );
    expect(relinked.actions[0].linked_evaluation_ids).toEqual([
      second.evaluation_id,
      third.evaluation_id,
    ]);
    expect(
      linkReevaluation(relinked, action.action_id, second, bundle, now),
    ).toBe(relinked);
  });
  it("shows historical closure separately from new unreviewed evidence and offers an explicit reopen task", () => {
    const state = makeAction(),
      action = state.actions[0],
      second = assess(0, 20),
      third = assess(0, 50);
    let saved = updateAction(
      linkReevaluation(state, action.action_id, second, bundle, now),
      action.action_id,
      action,
      "closed",
      "Reviewed this assessment and retained quality restrictions.",
      now,
      { evaluation: second, bundle },
    );
    const opened: string[] = [];
    function ClosedWorkspace() {
      const [current, setCurrent] = useState(saved);
      return createElement(ActionsDesk, {
        state: current,
        onChange: (next: CollaborationState) => {
          saved = next;
          setCurrent(next);
        },
        bundle,
        evaluations: [third],
        evaluationHistory: [assess(), second],
        onOpenEvaluation: (id: string) => opened.push(id),
      });
    }
    render(createElement(ClosedWorkspace));
    expect(screen.getByText(/1 active follow-up for/)).toBeTruthy();
    expect(
      screen.getByText("Current assessment has not been reviewed for closure"),
    ).toBeTruthy();
    expect(screen.getByText("Current assessment not reviewed")).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Save progress",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    expect(
      (
        screen.getByRole("button", {
          name: "Save progress",
        }) as HTMLButtonElement
      ).closest("fieldset")?.disabled,
    ).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "View CFO-reviewed assessment" }),
    );
    expect(opened).toEqual([second.evaluation_id]);
    fireEvent.click(
      screen.getByRole("button", { name: "Reopen follow-up for review" }),
    );
    expect(saved.actions[0].status).toBe("in_progress");
    expect(saved.actions[0].reviewed_evaluation_id).toBe(second.evaluation_id);
    expect(
      screen.queryByText(
        "Current assessment has not been reviewed for closure",
      ),
    ).toBeNull();
    expect(
      (
        screen.getByRole("button", {
          name: "Save progress",
        }) as HTMLButtonElement
      ).closest("fieldset")?.disabled,
    ).toBe(false);
  });
  it("shows only actions for the current company and registered pilots", () => {
    const state = makeAction(),
      other = { ...bundle, company_name: "Cedar Support Ltd" };
    expect(workspaceActions(state, other)).toEqual([]);
    expect(workspaceActions(state, { ...bundle, pilots: [] })).toEqual([]);
    expect(
      workspaceActions(state, {
        ...bundle,
        dataset_version: "new-input-version",
      }),
    ).toHaveLength(1);
    expect(workspaceActions(state, null)).toEqual([]);
    expect(() =>
      linkReevaluation(
        state,
        state.actions[0].action_id,
        assess(0, 20),
        other,
        now,
      ),
    ).toThrow("same company");
  });
  it("requires a different evaluation for the same pilot/month before closure", () => {
    const state = makeAction(),
      action = state.actions[0];
    expect(() =>
      linkReevaluation(state, action.action_id, assess(), bundle, now),
    ).toThrow("original evaluation");
    expect(() =>
      linkReevaluation(state, action.action_id, assess(2), bundle, now),
    ).toThrow("same company, pilot and month");
    const nextMonth = { ...assess(0, 20), month: "2026-12" };
    expect(() =>
      linkReevaluation(state, action.action_id, nextMonth, bundle, now),
    ).toThrow("same company, pilot and month");
    expect(() =>
      updateAction(state, action.action_id, action, "closed", "Assessed", now, {
        evaluation: assess(0, 50),
        bundle,
      }),
    ).toThrow("Link the current evaluation");
  });
  it("preserves initial assessment, records the linking actor, and never auto-closes", () => {
    const state = makeAction(),
      action = state.actions[0],
      fresh = assess(0, 50);
    const linked = linkReevaluation(
      changePersona(state, "demo-operations"),
      action.action_id,
      fresh,
      bundle,
      now,
    );
    expect(linked.actions[0].initial_evaluation_id).toBe(
      action.initial_evaluation_id,
    );
    expect(linked.actions[0].linked_evaluation_ids).toEqual([
      fresh.evaluation_id,
    ]);
    expect(linked.actions[0].status).toBe("open");
    expect(linked.actions[0].history.at(-1)?.actor.role).toBe("Operations");
    expect(linkReevaluation(linked, action.action_id, fresh, bundle, now)).toBe(
      linked,
    );
    expect(() =>
      updateAction(linked, action.action_id, action, "closed", "", now),
    ).toThrow("progress note");
    const closed = updateAction(
      changePersona(linked, "demo-cfo"),
      action.action_id,
      action,
      "closed",
      "Investigation complete. Keep the pilot under review; negative value and QA warnings remain.",
      now,
      { evaluation: fresh, bundle },
    );
    expect(closed.actions[0].status).toBe("closed");
    expect(closed.actions[0].updated_by.role).toBe("CFO");
    expect(closed.actions[0].reviewed_evaluation_id).toBe(fresh.evaluation_id);
    expect(fresh.states.quality.status).toBe("warning");
    expect(fresh.metrics.net_value.value).toBe(-550);
    expect(JSON.parse(JSON.stringify(closed))).toEqual(closed);
  });
  it("compares changed financial assumptions without changing independent QA", () => {
    const original = assess(0, 35),
      current = assess(0, 20);
    const changes = evaluationChanges(
      original,
      current,
      "correction_measurement",
    );
    expect(changes[0]).toEqual({
      label: "Correction-time assumption",
      before: "35 min/task",
      after: "20 min/task",
    });
    expect(changes).toContainEqual({
      label: "Estimated net capacity value",
      before: "200 GBP",
      after: "950 GBP",
    });
    expect(changes.some((c) => c.label.includes("QA"))).toBe(false);
    expect(original.record.rework_hours_change).toBeNull();
    expect(current.record.current_errors).toBe(original.record.current_errors);
    expect(() => evaluationChanges(original, assess(2))).toThrow(
      "same pilot and month",
    );
  });
  it("counts active assigned work and overdue reviews independently of closed items", () => {
    const state = makeAction();
    expect(actionSummary(state, bundle, now)).toMatchObject({
      total: 1,
      open: 1,
      assigned_to_me: 0,
      overdue: 0,
    });
    expect(
      actionSummary(changePersona(state, "demo-operations"), bundle, now)
        .assigned_to_me,
    ).toBe(1);
    expect(
      actionSummary(state, bundle, new Date("2026-12-12T10:00:00Z")).overdue,
    ).toBe(1);
  });
  it("uses the active queue for counters when a newer assessment supersedes a historical closure", () => {
    const state = makeAction(),
      action = state.actions[0],
      reviewed = assess(0, 36),
      current = assess(0, 37);
    const closed = updateAction(
      linkReevaluation(state, action.action_id, reviewed, bundle, now),
      action.action_id,
      action,
      "closed",
      "Reviewed the linked assessment; independent quality remains restricted.",
      now,
      { evaluation: reviewed, bundle },
    );
    const historyBefore = JSON.stringify(closed.actions[0].history);
    expect(actionIsActive(closed.actions[0], reviewed)).toBe(false);
    expect(actionSummary(closed, bundle, now, [reviewed]).open).toBe(0);
    const owner = changePersona(closed, "demo-operations");
    expect(
      actionSummary(owner, bundle, new Date("2026-12-12T10:00:00Z"), [current]),
    ).toMatchObject({ total: 1, open: 1, assigned_to_me: 1, overdue: 1 });
    expect(actionIsActive(closed.actions[0], current)).toBe(true);
    expect(closed.actions[0].status).toBe("closed");
    expect(closed.actions[0].reviewed_evaluation_id).toBe(
      reviewed.evaluation_id,
    );
    expect(JSON.stringify(closed.actions[0].history)).toBe(historyBefore);
  });
});
