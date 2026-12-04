import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoBundle } from "../shared/domain";
import {
  buildBriefPayload,
  createTemplateBrief,
  requestBrief,
} from "../frontend/src/api/brief";
import {
  addMemo,
  buildAuditExport,
  currentEvaluations,
  emptyState,
  readState,
  saveState,
  withSnapshots,
  STORAGE_KEY,
} from "../frontend/src/state";

afterEach(() => vi.unstubAllGlobals());
describe("evaluation persistence and report identity", () => {
  it("exports historical clause bodies and versions after active policy replacement", () => {
    const first = withSnapshots({
      ...emptyState(),
      bundle: createDemoBundle(),
    });
    const original = currentEvaluations(first)[0];
    const next = structuredClone(first);
    next.bundle!.charter_clauses = next.bundle!.charter_clauses.map((c) =>
      c.pilot_id === original.pilot_id
        ? {
            ...c,
            clause_id: c.clause_id + "-new",
            version: "new-rules",
            text: "New charter text.",
            threshold: 20,
          }
        : c,
    );
    next.bundle!.pilots = next.bundle!.pilots.map((p) =>
      p.pilot_id === original.pilot_id
        ? { ...p, charter_version: "new-rules" }
        : p,
    );
    const current = withSnapshots(next),
      exported = buildAuditExport(current);
    expect(exported.ruleSnapshots[original.fingerprint]).toEqual(
      first.ruleSnapshots[original.fingerprint],
    );
    expect(exported.ruleSnapshots[original.fingerprint][0].text).not.toBe(
      "New charter text.",
    );
    expect(
      exported.active_bundle!.charter_clauses.find(
        (c) => c.pilot_id === original.pilot_id,
      )?.version,
    ).toBe("new-rules");
    exported.ruleSnapshots[original.fingerprint][0].text =
      "Changed downloaded copy";
    expect(current.ruleSnapshots[original.fingerprint][0].text).not.toBe(
      "Changed downloaded copy",
    );
  });
  it("retains immutable input and rule snapshots when assumptions or policy change", () => {
    const first = withSnapshots({
      ...emptyState(),
      bundle: createDemoBundle(),
    });
    const original = currentEvaluations(first)[0];
    const changed = withSnapshots({
      ...first,
      scenarios: { [original.record.record_id]: 50 },
    });
    const current = currentEvaluations(changed)[0];
    expect(current.metrics.net_value.value).toBe(-550);
    expect(original.metrics.net_value.value).toBe(200);
    expect(current.evaluation_id).not.toBe(original.evaluation_id);
    expect(
      changed.evaluations.find(
        (e) => e.evaluation_id === original.evaluation_id,
      )?.record.rework_hours_change,
    ).toBeNull();
    const next = structuredClone(changed);
    next.bundle!.charter_clauses[0].threshold = 99;
    next.bundle!.charter_clauses[0].version = "edited";
    const final = withSnapshots(next);
    expect(final.ruleSnapshots[original.fingerprint][0].threshold).toBe(10);
    expect(final.evaluations.length).toBeGreaterThan(
      changed.evaluations.length,
    );
  });
  it("deduplicates identical snapshots, keeps their original timestamp and restores the same report identity", () => {
    const state = withSnapshots({
      ...emptyState(),
      bundle: createDemoBundle(),
    });
    const original = currentEvaluations(state)[0];
    const again = withSnapshots(state);
    expect(again.evaluations).toHaveLength(3);
    expect(currentEvaluations(again)[0].created_at).toBe(original.created_at);
    const brief = createTemplateBrief(
      buildBriefPayload(original, state.bundle!.charter_clauses),
    );
    const recorded = addMemo(state, brief);
    expect(recorded.audit[0].evaluation_id).toBe(original.evaluation_id);
    expect(recorded.memos[0].evaluation_id).toBe(original.evaluation_id);
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, v: string) => storage.set(key, v),
    });
    expect(saveState(recorded)).toBeNull();
    const restored = readState();
    expect(restored.error).toBeNull();
    expect(currentEvaluations(restored.state)[0].evaluation_id).toBe(
      brief.evaluation_id,
    );
    expect(restored.state.audit).toEqual(recorded.audit);
    expect(
      withSnapshots({
        ...restored.state,
        scenarios: { [original.record.record_id]: 20 },
      }).memos[0].evaluation_id,
    ).not.toBe(
      currentEvaluations(
        withSnapshots({
          ...restored.state,
          scenarios: { [original.record.record_id]: 20 },
        }),
      )[0].evaluation_id,
    );
  });
  it("starts clean after reset and gives actionable storage errors rather than crashing", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => "{broken",
      setItem: () => {
        throw Error("quota");
      },
    });
    expect(readState().state.bundle).toBeNull();
    expect(readState().error).toContain("could not be restored");
    expect(saveState(emptyState())).toContain("full");
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        key === STORAGE_KEY
          ? JSON.stringify({
              version: 1,
              bundle: createDemoBundle(),
              evaluations: {},
            })
          : null,
    });
    expect(readState().error).not.toBeNull();
    const reset = withSnapshots({
      ...emptyState(),
      bundle: createDemoBundle(),
    });
    expect(reset.memos).toEqual([]);
    expect(reset.audit).toEqual([]);
    expect(reset.draft).toBe("");
  });
  it("cancels a slow request when the active evaluation changes and never substitutes the old brief", async () => {
    const state = withSnapshots({
      ...emptyState(),
      bundle: createDemoBundle(),
    });
    const support = currentEvaluations(state)[0],
      engineering = currentEvaluations(state)[1];
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener("abort", () =>
              reject(new DOMException("cancelled", "AbortError")),
            );
          }),
      ),
    );
    const first = requestBrief(
      buildBriefPayload(support, state.bundle!.charter_clauses),
      { signal: controller.signal },
    );
    controller.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify(
              createTemplateBrief(
                buildBriefPayload(support, state.bundle!.charter_clauses),
              ),
            ),
          ),
      ),
    );
    const switched = await requestBrief(
      buildBriefPayload(engineering, state.bundle!.charter_clauses),
    );
    expect(switched.evaluation_id).toBe(engineering.evaluation_id);
    expect(switched.sections[0].text).toContain("-£2,650.00");
    expect(switched.reason).toContain("did not match");
  });
});
