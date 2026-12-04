export * from "../../../shared/contracts/types";
export * from "../../../shared/contracts/template";
export * from "../../../shared/contracts/focus";
export * from "../../../shared/contracts/measurement-plan";

import { createTemplateBrief } from "../../../shared/contracts/template";
import {
  PROMPT_VERSION,
  SECTION_TITLES,
  type Brief,
  type BriefInput,
} from "../../../shared/contracts/types";
import { planMatchesSnapshot } from "../../../shared/contracts/measurement-plan";

function isMatchingBrief(value: unknown, payload: BriefInput): value is Brief {
  if (!value || typeof value !== "object") return false;
  const b = value as Brief;
  if (
    b.evaluation_id !== payload.evaluation.evaluation_id ||
    !Array.isArray(b.sections) ||
    b.sections.length !== 3 ||
    !["live", "cached", "template"].includes(b.mode) ||
    typeof b.request_id !== "string" ||
    typeof b.fingerprint !== "string" ||
    typeof b.created_at !== "string" ||
    b.prompt_version !== PROMPT_VERSION ||
    !planMatchesSnapshot(b.measurement_plan, payload) ||
    b.measurement_plan.origin !== (b.mode === "template" ? "local" : "model")
  )
    return false;
  const metrics = new Set(Object.keys(payload.evaluation.metrics));
  const clauses = new Set(payload.clauses.map((c) => c.clause_id));
  return b.sections.every(
    (s, i) =>
      s &&
      s.title === SECTION_TITLES[i] &&
      typeof s.text === "string" &&
      Array.isArray(s.metric_ids) &&
      Array.isArray(s.clause_ids) &&
      s.metric_ids.every((id) => metrics.has(id)) &&
      s.clause_ids.every((id) => clauses.has(id)),
  );
}

/** Works offline. A caller should discard any response whose evaluation_id is no longer selected. */
export async function requestBrief(
  payload: BriefInput,
  options: { signal?: AbortSignal; endpoint?: string } = {},
): Promise<Brief> {
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(
    () => controller.abort("Brief request timed out"),
    16000,
  );
  try {
    const response = await fetch(options.endpoint ?? "/api/generate-brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok)
      return createTemplateBrief(
        payload,
        "Local brief service unavailable; deterministic template used.",
      );
    const brief: unknown = await response.json();
    if (!isMatchingBrief(brief, payload))
      return createTemplateBrief(
        payload,
        "Brief response did not match this evaluation; deterministic template used.",
      );
    return brief;
  } catch {
    if (options.signal?.aborted)
      throw new DOMException("Brief request cancelled", "AbortError");
    return createTemplateBrief(
      payload,
      "Offline or brief service timed out; deterministic template used.",
    );
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}
