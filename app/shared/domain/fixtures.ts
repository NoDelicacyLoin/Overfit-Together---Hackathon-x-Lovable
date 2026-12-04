import type { Bundle, MetricRecord, Provenance } from "./types";
import { createCharterClauses } from "./validation";

function record(
  pilot_id: string,
  overrides: Partial<MetricRecord>,
): MetricRecord {
  const result: MetricRecord = {
    record_id: `${pilot_id}-2026-11`,
    pilot_id,
    month: "2026-11",
    seats: null,
    active_users: null,
    sessions: null,
    subscription_gbp: null,
    api_gbp: 0,
    other_ai_gbp: 0,
    setup_training_allocated_gbp: 0,
    labour_rate_gbp: null,
    execution_hours_saved: null,
    review_hours_change: null,
    rework_hours_change: null,
    baseline_errors: null,
    baseline_checked: null,
    current_errors: null,
    current_checked: null,
    quality_definition_id: "northwind-distinct-task-error-v1",
    quality_comparable: true,
    critical_errors: 0,
    baseline_rework_hours: null,
    current_correction_count: null,
    rework_minutes_scenarios: null,
    time_sample_sizes: null,
    time_comparability_note:
      "Synthetic comparable-task inputs; no causal effect has been established.",
    review_status: "confirmed",
    provenance: {},
    ...overrides,
  };
  result.provenance = Object.fromEntries(
    Object.entries(result)
      .filter(
        ([key, value]) =>
          value !== null &&
          ![
            "record_id",
            "pilot_id",
            "month",
            "provenance",
            "review_status",
          ].includes(key),
      )
      .map(([key]) => [
        key,
        {
          kind: "synthetic",
          source_ref: `northwind-demo-v2/${pilot_id}/${key}`,
          note: "Fictional Northwind fixture defined in Product Spec v2; confirmed demo setting, not an audit.",
        } satisfies Provenance,
      ]),
  );
  return result;
}

export function createDemoBundle(): Bundle {
  const pilots = [
    {
      pilot_id: "support",
      team_id: "team-support",
      tool_id: "tool-support",
      name: "Customer Support AI drafting",
      start_date: "2026-09-01",
      baseline_ref:
        "Comparable account and billing tickets; baseline execution 12 min vs current 6 min across 1,000 tasks; each timing group n=40. Baseline review 10h vs current 15h. Rework baseline 40 tasks ×30min=20h; current corrected tasks=100.",
      charter_version: "demo-policy-v1",
    },
    {
      pilot_id: "engineering",
      team_id: "team-engineering",
      tool_id: "tool-engineering",
      name: "Engineering AI coding assistant",
      start_date: "2026-09-01",
      baseline_ref:
        "Synthetic comparable coding tasks, distinct-task QA definition and disjoint time stages.",
      charter_version: "demo-policy-v1",
    },
    {
      pilot_id: "sales",
      team_id: "team-sales",
      tool_id: "tool-sales",
      name: "Sales AI outreach assistant",
      start_date: "2026-09-01",
      baseline_ref:
        "Synthetic comparable outreach tasks; estimated time value is not realised cash saving.",
      charter_version: "demo-policy-v1",
    },
  ];
  return {
    dataset_version: "northwind-demo-v2",
    company_name: "Northwind SaaS",
    teams: [
      {
        team_id: "team-support",
        name: "Customer Support",
        department: "Customer Support",
        headcount: 10,
      },
      {
        team_id: "team-engineering",
        name: "Engineering",
        department: "Engineering",
        headcount: 20,
      },
      {
        team_id: "team-sales",
        name: "Sales",
        department: "Sales",
        headcount: 30,
      },
    ],
    tools: [
      {
        tool_id: "tool-support",
        name: "ReplyCraft AI",
        category: "Support drafting",
        vendor: "Synthetic vendor",
      },
      {
        tool_id: "tool-engineering",
        name: "CodeFlow AI",
        category: "Code assistant",
        vendor: "Synthetic vendor",
      },
      {
        tool_id: "tool-sales",
        name: "ReachPilot AI",
        category: "Sales outreach",
        vendor: "Synthetic vendor",
      },
    ],
    pilots,
    metric_records: [
      record("support", {
        seats: 10,
        active_users: 8,
        subscription_gbp: 1500,
        labour_rate_gbp: 30,
        execution_hours_saved: 100,
        review_hours_change: 5,
        rework_hours_change: null,
        baseline_errors: 8,
        baseline_checked: 200,
        current_errors: 20,
        current_checked: 200,
        baseline_rework_hours: 20,
        current_correction_count: 100,
        rework_minutes_scenarios: { low: 20, base: 35, high: 50 },
        time_sample_sizes: { baseline: 40, current: 40 },
        time_comparability_note:
          "1,000 comparable account/billing tickets. Execution minutes: baseline 12, current 6; timing samples n=40 per group. Review: 10h baseline, 15h current. Error counts come from an independent QA sample, not reopened-ticket totals.",
      }),
      record("engineering", {
        seats: 20,
        active_users: 18,
        subscription_gbp: 1000,
        labour_rate_gbp: 50,
        execution_hours_saved: 87,
        review_hours_change: 0,
        rework_hours_change: 120,
        baseline_errors: 80,
        baseline_checked: 1000,
        current_errors: 265,
        current_checked: 1000,
      }),
      record("sales", {
        seats: 30,
        active_users: 2,
        subscription_gbp: 1917,
        labour_rate_gbp: 30,
        execution_hours_saved: 10,
        review_hours_change: 0,
        rework_hours_change: 0,
        baseline_errors: 20,
        baseline_checked: 1000,
        current_errors: 20,
        current_checked: 1000,
      }),
    ],
    charter_clauses: pilots.flatMap((p) => createCharterClauses(p.pilot_id)),
    ticket_samples: [
      {
        ticket_id: "synthetic-support-01",
        pilot_id: "support",
        period: "current",
        excerpt:
          "SYNTHETIC: An account billing draft required a corrected invoice date before the agent sent it.",
        reopened: false,
        correction_confirmed: true,
        critical_error: false,
        review_status: "confirmed",
      },
      {
        ticket_id: "synthetic-support-02",
        pilot_id: "support",
        period: "current",
        excerpt:
          "SYNTHETIC: A ticket reopened because the customer supplied new information; no drafting error was confirmed.",
        reopened: true,
        correction_confirmed: false,
        critical_error: false,
        review_status: "confirmed",
      },
    ],
  };
}
