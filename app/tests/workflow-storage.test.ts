// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { emptyState, readState, STORAGE_KEY } from "../frontend/src/state";
import { createWorkspaceDraft } from "../frontend/src/workspace";
import { DEFAULT_COLLABORATION } from "../frontend/src/collaboration";
afterEach(() => localStorage.clear());
describe("recovering corrupted workflow storage without discarding the original", () => {
  it.each([
    { collaboration: { active_persona_id: "demo-cfo", actions: [null] } },
    { workspaceDraft: { companyName: "Cedar" } },
    { savedWorkspaces: { Cedar: { bundle: null, scenarios: {} } } },
    { scenarios: null },
  ])("pauses saving for malformed new structures %j", (change) => {
    const raw = JSON.stringify({ ...emptyState(), ...change });
    localStorage.setItem(STORAGE_KEY, raw);
    const result = readState();
    expect(result.error).toContain("Automatic saving is paused");
    expect(result.recovery).toBe(raw);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });
  it("restores an unfinished valid company draft and chosen persona without inventing data", () => {
    const state = {
      ...emptyState(),
      workspaceDraft: createWorkspaceDraft(),
      collaboration: DEFAULT_COLLABORATION,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    const result = readState();
    expect(result.error).toBeNull();
    expect(result.state.workspaceDraft).toEqual(state.workspaceDraft);
    expect(result.state.bundle).toBeNull();
  });
});
