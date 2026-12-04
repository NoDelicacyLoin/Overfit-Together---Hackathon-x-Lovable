import { DEMO_PERSONAS } from "./collaboration";
import { validateBundle } from "../../shared/domain";
const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown) =>
  object(v) && Object.values(v).every((x) => typeof x === "string");
const textFields = (v: Record<string, unknown>, keys: string[]) =>
  keys.every((k) => typeof v[k] === "string");
const arrayOf = (v: unknown, test: (v: unknown) => boolean) =>
  Array.isArray(v) && v.every(test);
const actor = (v: unknown) =>
  object(v) && textFields(v, ["id", "name", "role"]);
/** A corrupt new workflow must enter recovery, never overwrite the saved raw text. */
export function validWorkflowStorage(s: Record<string, unknown>): boolean {
  if (
    !object(s.scenarios) ||
    Object.values(s.scenarios).some(
      (v) => typeof v !== "number" || !Number.isFinite(v) || v < 0,
    ) ||
    !strings(s.mappings) ||
    !object(s.ruleSnapshots) ||
    Object.values(s.ruleSnapshots).some((v) => !Array.isArray(v))
  )
    return false;
  if (s.workspaceDraft !== undefined) {
    const d = s.workspaceDraft;
    if (
      !object(d) ||
      !textFields(d, ["companyName", "defaultPilotId", "defaultMonth"]) ||
      !strings(d.pilotMappings) ||
      !arrayOf(
        d.relationships,
        (v) =>
          object(v) &&
          textFields(v, [
            "id",
            "name",
            "department",
            "tool",
            "category",
            "vendor",
            "startDate",
            "baseline",
          ]) &&
          strings(v.thresholds),
      )
    )
      return false;
  }
  if (s.collaboration !== undefined) {
    const c = s.collaboration;
    if (
      !object(c) ||
      !DEMO_PERSONAS.some((p) => p.id === c.active_persona_id) ||
      !arrayOf(
        c.actions,
        (v) =>
          object(v) &&
          textFields(v, [
            "action_id",
            "title",
            "route",
            "evidence_required",
            "review_condition",
            "owner_persona_id",
            "review_date",
            "company_name",
            "dataset_version",
            "pilot_id",
            "month",
            "initial_evaluation_id",
            "status",
            "created_at",
            "updated_at",
          ]) &&
          Array.isArray(v.linked_evaluation_ids) &&
          v.linked_evaluation_ids.every((id) => typeof id === "string") &&
          Array.isArray(v.history) &&
          object(v.created_by) &&
          object(v.updated_by),
      )
    )
      return false;
  }
  if (
    s.evidenceReviews !== undefined &&
    !arrayOf(
      s.evidenceReviews,
      (v) =>
        object(v) &&
        textFields(v, [
          "id",
          "company_name",
          "evaluation_id",
          "pilot_id",
          "month",
          "group",
          "status",
          "created_at",
          "note",
        ]) &&
        actor(v.actor),
    )
  )
    return false;
  if (
    s.portfolioReports !== undefined &&
    !arrayOf(
      s.portfolioReports,
      (v) =>
        object(v) &&
        textFields(v, ["id", "company_name", "month", "created_at"]) &&
        actor(v.prepared_by) &&
        Array.isArray(v.evaluation_ids) &&
        v.evaluation_ids.every((id) => typeof id === "string") &&
        Array.isArray(v.missing_pilots) &&
        typeof v.partial === "boolean",
    )
  )
    return false;
  if (s.savedWorkspaces !== undefined) {
    if (!object(s.savedWorkspaces)) return false;
    for (const saved of Object.values(s.savedWorkspaces)) {
      if (!object(saved) || !object(saved.bundle) || !object(saved.scenarios))
        return false;
      const result = validateBundle(saved.bundle);
      if (!result.bundle || result.issues.some((i) => i.severity === "error"))
        return false;
    }
  }
  return true;
}
