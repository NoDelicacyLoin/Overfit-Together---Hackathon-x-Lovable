import type { BriefInput } from "./types";
import { missingInputSources } from "../domain/validation";

export type BriefFocusId =
  | "correction_effort"
  | "stage_rework"
  | "seat_demand"
  | "measurement_gaps"
  | "controlled_comparison";
export interface BriefFocus {
  focus_id: BriefFocusId;
  measurement_rationale: string;
  concepts: { findings: string[][]; uncertainty: string[][] };
}

const FOCUSES: Record<BriefFocusId, Omit<BriefFocus, "focus_id">> = {
  correction_effort: {
    measurement_rationale:
      "Distinct correction tasks use total-edit duration scenarios; independent task-check samples have a separate evidence basis.",
    concepts: {
      findings: [["distinct"], ["correction"], ["timing"]],
      uncertainty: [["independent"], ["task"], ["sample"]],
    },
  },
  stage_rework: {
    measurement_rationale:
      "Execution, review and rework are separate time stages; comparable task definitions are necessary to interpret the comparison without double counting.",
    concepts: {
      findings: [["execution"], ["review"], ["rework"], ["stage"]],
      uncertainty: [["comparability", "comparison"], ["stage"]],
    },
  },
  seat_demand: {
    measurement_rationale:
      "Licensed seat allocation and actual workflow demand are separate measurement questions; seat activity alone does not describe workflow requirements.",
    concepts: {
      findings: [["licensed"], ["seat"], ["allocation"]],
      uncertainty: [["workflow"], ["demand"], ["measurement", "comparison"]],
    },
  },
  measurement_gaps: {
    measurement_rationale:
      "Missing, unconfirmed or unconfigured evidence leaves a gap in the comparison basis; absence is not a measured zero or a policy pass.",
    concepts: {
      findings: [
        ["missing", "unconfirmed", "unconfigured"],
        ["input", "evidence", "measurement"],
      ],
      uncertainty: [
        ["comparison", "comparability", "measurement"],
        ["basis", "gap"],
      ],
    },
  },
  controlled_comparison: {
    measurement_rationale:
      "Comparable task definitions and consistent measurement boundaries delimit the descriptive comparison; any expansion remains a human decision.",
    concepts: {
      findings: [["comparable"], ["task"]],
      uncertainty: [["measurement"], ["comparison", "sample"]],
    },
  },
};

/** Driver selection uses verified inputs and code states; it is never an LLM verdict. */
export function briefFocus(payload: BriefInput): BriefFocus {
  const e = payload.evaluation;
  let focus_id: BriefFocusId;
  if (
    e.record.review_status !== "confirmed" ||
    missingInputSources(e.record).length > 0 ||
    e.metrics.net_value.value === null ||
    e.metrics.productivity_roi_pct.value === null ||
    [e.states.finance, e.states.adoption, e.states.quality].some(
      (s) => s.status === "unknown",
    )
  )
    focus_id = "measurement_gaps";
  else if (e.recommendation === "Scale candidate")
    focus_id = "controlled_comparison";
  else if (e.scenarios !== null) focus_id = "correction_effort";
  else if (e.states.adoption.status === "low") focus_id = "seat_demand";
  else if (
    (e.record.rework_hours_change ?? 0) > 0 ||
    (e.record.review_hours_change ?? 0) > 0
  )
    focus_id = "stage_rework";
  else focus_id = "controlled_comparison";
  return structuredClone({ focus_id, ...FOCUSES[focus_id] });
}

/** Fixture examples are deterministic, distinct and derived from the code-selected focus. */
export function focusCommentary(focus_id: BriefFocusId): {
  findings: string;
  uncertainty: string;
} {
  const examples: Record<
    BriefFocusId,
    { findings: string; uncertainty: string }
  > = {
    correction_effort: {
      findings:
        "Distinct correction timing preserves the measurement basis for repeated edits.",
      uncertainty:
        "Independent task samples separate correction assumptions from comparison evidence.",
    },
    stage_rework: {
      findings:
        "Execution, review and rework stages have separate measurement boundaries.",
      uncertainty:
        "Stage comparability depends on consistent task definitions across the comparison.",
    },
    seat_demand: {
      findings:
        "Licensed seat allocation and workflow demand describe distinct measurement questions.",
      uncertainty:
        "Actual workflow demand provides context for the seat allocation comparison.",
    },
    measurement_gaps: {
      findings:
        "Missing or unconfirmed inputs leave gaps in the measurement basis.",
      uncertainty:
        "The comparison basis depends on documented evidence for these measurement gaps.",
    },
    controlled_comparison: {
      findings:
        "Comparable tasks define the scope of the measurement comparison.",
      uncertainty:
        "Consistent measurement boundaries support interpretation across comparable task samples.",
    },
  };
  return { ...examples[focus_id] };
}
