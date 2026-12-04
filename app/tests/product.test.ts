import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  aggregateEvaluations,
  createDemoBundle,
  evaluate,
  missingInputSources,
  valueBridge,
} from "../shared/domain";
import type { Bundle, Evaluation, MetricRecord } from "../shared/domain";
import { decisionPlan, pilotContext, qualityGate } from "../shared/domain/product";
import {
  DecisionGates,
  MoneyBridge,
  ReworkBasis,
  ScenarioExplorer,
} from "../frontend/src/DecisionExplanation";
import { CostReview, DecisionBoard } from "../frontend/src/ReviewDesk";
import { DepartmentReport } from "../frontend/src/Reports";
import {
  buildBriefPayload,
  createTemplateBrief,
  recommendedNextStep,
} from "../frontend/src/api/brief";

const FIXED_TIME = "2026-12-04T12:00:00.000Z";
const noop = () => {};
const demo = () => createDemoBundle();

function record(pilot: string, overrides: Partial<MetricRecord> = {}) {
  const r: MetricRecord = {
    ...structuredClone(
      demo().metric_records.find((row) => row.pilot_id === pilot)!,
    ),
    ...overrides,
  };
  // These probes are explicitly synthetic and confirmed, so a missing-source
  // branch cannot accidentally hide the behaviour each business case tests.
  r.provenance = Object.fromEntries(
    Object.entries(r)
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
          kind: "synthetic" as const,
          source_ref: `product-regression/${pilot}/${key}`,
          note: "Synthetic product acceptance input; not real audited data.",
        },
      ]),
  );
  return r;
}

function assess(r: MetricRecord, minutes?: number, bundle = demo()) {
  return evaluate(r, bundle.charter_clauses, {
    dataset_version: bundle.dataset_version,
    created_at: FIXED_TIME,
    ...(minutes === undefined ? {} : { scenarioMinutes: minutes }),
  });
}

function direct(overrides: Partial<MetricRecord> = {}) {
  return record("support", {
    rework_hours_change: 0,
    baseline_rework_hours: null,
    current_correction_count: null,
    rework_minutes_scenarios: null,
    baseline_errors: 8,
    current_errors: 8,
    ...overrides,
  });
}

function bridgeValues(e: Evaluation) {
  return valueBridge(e).map(({ value }) => value);
}

function text(markup: string) {
  return markup
    .replace(/<[^>]*>/g, " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&gt;", ">")
    .replaceAll("&lt;", "<")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ");
}

function costs(e: Evaluation) {
  return text(
    renderToStaticMarkup(
      createElement(CostReview, {
        bundle: demo(),
        evaluation: e,
        clauses: demo().charter_clauses.filter(
          (c) => c.pilot_id === e.pilot_id,
        ),
        onInspect: noop,
        onScenario: noop,
        onSave: noop,
        onClauses: noop,
      }),
    ),
  );
}

function report(e: Evaluation, bundle: Bundle = demo()) {
  const payload = buildBriefPayload(e, bundle.charter_clauses);
  return text(
    renderToStaticMarkup(
      createElement(DepartmentReport, {
        bundle,
        evaluation: e,
        clauses: payload.clauses,
        brief: createTemplateBrief(payload),
        stale: false,
        actor: { name: "Synthetic Finance reviewer", role: "Finance" },
        onInspect: noop,
        onPrint: noop,
        textExport: noop,
      }),
    ),
  );
}

describe("explicit report scope", () => {
  it("keeps a one-record portfolio labelled as a portfolio", () => {
    const bundle = demo(),
      evaluation = assess(bundle.metric_records[0]);
    const props = {
      bundle,
      evaluations: [evaluation],
      summary: aggregateEvaluations([evaluation], {
        expected_pilot_ids: [evaluation.pilot_id],
      }),
      partial: false,
      missing: [],
      onOpen: () => {},
      onPolicy: () => {},
      onReport: () => {},
      onInspect: () => {},
      actorRole: "CFO",
      actionCount: 0,
      onActions: () => {},
    };
    const portfolio = renderToStaticMarkup(
      createElement(DecisionBoard, { ...props, reportScope: "portfolio" }),
    );
    const department = renderToStaticMarkup(
      createElement(DecisionBoard, { ...props, reportScope: "department" }),
    );
    expect(portfolio).toContain("portfolio report");
    expect(portfolio).not.toContain("department brief");
    expect(department).toContain("department brief");
  });
});

describe("runtime value explanation rather than a fixture illustration", () => {
  it.each([
    [20, -400, 950],
    [35, -1150, 200],
    [50, -1900, -550],
  ])(
    "reconciles Support at %imin without rounding its repeating hours first",
    (minutes, rework, net) => {
      const raw = record("support");
      const before = structuredClone(raw);
      const e = assess(raw, minutes);
      expect(bridgeValues(e)).toEqual([3000, -150, rework, -1500]);
      expect(valueBridge(e).reduce((sum, part) => sum + part.value!, 0)).toBe(
        net,
      );
      expect(e.metrics.net_value.value).toBe(net);
      expect(e.record.rework_hours_change).toBeNull();
      expect(e.metrics.rework_hours_change.status).toBe("scenario");
      expect(raw).toEqual(before);
      expect(e.states.quality.status).toBe("warning");
      expect(e.recommendation).toBe("Fix");
      expect(qualityGate(e, demo().charter_clauses)).toMatchObject({
        actual: 10,
        max: 8,
        change: 6,
        delta: 5,
      });
    },
  );

  it("has an exact £200 bridge and exact zero at 39min without clearing independent QA", () => {
    const base = assess(record("support"), 35);
    expect(base.metrics.total_cost.value).toBe(2800);
    expect(base.metrics.productivity_roi_pct.value).toBeCloseTo(
      7.142857142857,
      10,
    );
    expect(base.metrics.rework_hours_change.value).toBeCloseTo(38 + 1 / 3, 12);
    expect(base.metrics.minutes_break_even.value).toBe(39);
    const zero = assess(record("support"), 39);
    expect(bridgeValues(zero)).toEqual([3000, -150, -1350, -1500]);
    expect(zero.metrics.net_value.value).toBe(0);
    expect(zero.metrics.productivity_roi_pct.value).toBe(0);
    expect(zero.metrics.net_hours.value).toBe(50);
    expect(zero.states.finance.status).toBe("break_even");
    expect(zero.states.quality).toEqual(base.states.quality);
    expect(zero.recommendation).toBe("Fix");
    const gates = text(
      renderToStaticMarkup(
        createElement(DecisionGates, {
          evaluation: base,
          clauses: demo().charter_clauses,
        }),
      ),
    );
    expect(gates).toContain("39.0 min");
    expect(gates).toContain("35.0 min");
    expect(gates).toContain("4.0 min below break-even");
    expect(gates).toContain(
      "Current error rate 10.00% / configured limit 8.00%",
    );
    expect(gates).toContain(
      "Financial improvement does not remove this warning",
    );
  });

  it("reconciles negative Engineering hours and never creates a negative cost per saved hour", () => {
    const e = assess(record("engineering"));
    expect(bridgeValues(e)).toEqual([4350, 0, -6000, -1000]);
    expect(e.metrics.net_value.value).toBe(-2650);
    expect(e.metrics.net_hours.value).toBe(-33);
    expect(e.metrics.productivity_roi_pct.value).toBeCloseTo(-37.857142857, 8);
    expect(e.metrics.cost_per_net_hour).toMatchObject({
      value: null,
      reason_code: "no_positive_hours",
    });
    expect(decisionPlan(e)).toMatchObject({
      priority: 0,
      title: "Review the rework burden",
      owner: "Operations + Quality",
    });
    expect(decisionPlan(e).why).toContain("90.00% adoption");
    expect(decisionPlan(e).why).toContain(
      "£6,000.00 additional labour exceeds £4,350.00 time benefit",
    );
  });

  it.each([
    {
      name: "review only",
      execution: 20,
      review: 40,
      rework: 0,
      bridge: [1000, -2000, 0, -1000],
      title: "Review the review burden",
      net: -2000,
    },
    {
      name: "execution deterioration",
      execution: -40,
      review: 0,
      rework: 0,
      bridge: [-2000, 0, 0, -1000],
      title: "Review execution deterioration",
      net: -3000,
    },
  ])(
    "names the actual largest burden for $name instead of blaming rework",
    ({ execution, review, rework, bridge, title, net }) => {
      const e = assess(
        record("engineering", {
          execution_hours_saved: execution,
          review_hours_change: review,
          rework_hours_change: rework,
        }),
      );
      expect(bridgeValues(e)).toEqual(bridge);
      expect(e.metrics.net_value.value).toBe(net);
      expect(e.metrics.labour_cost.value).toBeGreaterThan(
        e.metrics.time_benefit.value!,
      );
      expect(e.states.quality.status).toBe("warning");
      expect(decisionPlan(e)).toMatchObject({
        priority: 0,
        title,
        action: "Inspect workflow costs",
      });
      expect(decisionPlan(e).title).not.toContain("rework");
    },
  );

  it("treats signed review/rework improvements as positive bridge contributions", () => {
    const e = assess(
      direct({
        execution_hours_saved: 20,
        review_hours_change: -5,
        rework_hours_change: -10,
        subscription_gbp: 300,
      }),
    );
    expect(bridgeValues(e)).toEqual([600, 150, 300, -300]);
    expect(valueBridge(e).map(({ label }) => label)).toEqual([
      "Execution time value",
      "Review improvement",
      "Rework improvement",
      "AI tool costs",
    ]);
    expect(e.metrics.time_benefit.value).toBe(1050);
    expect(e.metrics.labour_cost.value).toBe(0);
    expect(e.metrics.total_cost.value).toBe(300);
    expect(e.metrics.net_value.value).toBe(750);
    expect(e.metrics.productivity_roi_pct.value).toBe(250);
    expect(e.metrics.net_hours.value).toBe(35);
  });

  it("shows execution deterioration as a deduction while preserving a separate review improvement", () => {
    const e = assess(
      direct({
        execution_hours_saved: -10,
        review_hours_change: -5,
        subscription_gbp: 300,
      }),
    );
    expect(bridgeValues(e)).toEqual([-300, 150, 0, -300]);
    expect(valueBridge(e)[0].label).toBe("Execution deterioration");
    expect(e.metrics.net_value.value).toBe(-450);
  });

  it("keeps raw W Unknown beside a separately labelled, documented scenario estimate", () => {
    const e = assess(record("support"));
    const basis = text(
      renderToStaticMarkup(createElement(ReworkBasis, { evaluation: e })),
    );
    expect(basis).toContain("Unknown · not supplied");
    expect(basis).toContain("Scenario estimate: 38.33 h more than baseline");
    expect(basis).toContain(
      "100 distinct tasks × 35.0 min ÷ 60 − 20.00 baseline hours",
    );
    expect(basis).toContain("Approved range 20–50 min/task");
    expect(basis).toContain("including repeated edits");
  });

  it("shows an incomplete bridge with known spend when no W, count or range is supplied", () => {
    const e = assess(
      record("support", {
        baseline_rework_hours: null,
        current_correction_count: null,
        rework_minutes_scenarios: null,
      }),
    );
    expect(bridgeValues(e)).toEqual([3000, -150, null, -1500]);
    expect(e.metrics.ai_cost.value).toBe(1500);
    expect(e.metrics.adoption_pct.value).toBe(80);
    expect(e.metrics.net_value.value).toBeNull();
    expect(e.metrics.productivity_roi_pct.value).toBeNull();
    expect(e.metrics.minutes_break_even.value).toBeNull();
    expect(e.metrics.rework_break_even_hours.value).toBe(45);
    expect(e.scenarios).toBeNull();
    expect(e.scenario_minutes).toBeNull();
    expect(e.states.quality.status).toBe("warning");
    expect(e.recommendation).toBe("Fix");
    const bridge = text(
      renderToStaticMarkup(createElement(MoneyBridge, { evaluation: e })),
    );
    expect(bridge).toContain("This bridge is incomplete");
    expect(bridge).toContain("missing values are not zero");
    const scenario = renderToStaticMarkup(
      createElement(ScenarioExplorer, { evaluation: e, onChange: noop }),
    );
    expect(text(scenario)).toContain("No approved correction-time range");
    expect(scenario).not.toContain('type="range"');
    expect(text(scenario)).not.toContain("35");
  });

  it("allows a supported break-even threshold without inventing a point ROI or range (BA-06B)", () => {
    const e = assess(record("support", { rework_minutes_scenarios: null }));
    expect(e.metrics.net_value.value).toBeNull();
    expect(e.metrics.productivity_roi_pct.value).toBeNull();
    expect(e.metrics.rework_break_even_hours.value).toBe(45);
    expect(e.metrics.total_rework_break_even_hours.value).toBe(65);
    expect(e.metrics.minutes_break_even.value).toBe(39);
    expect(e.scenarios).toBeNull();
    expect(e.scenario_minutes).toBeNull();
  });

  it("uses direct W without manufacturing approved assumptions or a slider", () => {
    const e = assess(direct({ rework_hours_change: 10 }));
    expect(e.record.rework_hours_change).toBe(10);
    expect(e.metrics.rework_hours_change.status).toBe("known");
    expect(e.scenario_minutes).toBeNull();
    expect(e.scenarios).toBeNull();
    expect(bridgeValues(e)).toEqual([3000, -150, -300, -1500]);
    expect(
      text(renderToStaticMarkup(createElement(ReworkBasis, { evaluation: e }))),
    ).toContain("Direct input is used");
    const scenario = renderToStaticMarkup(
      createElement(ScenarioExplorer, { evaluation: e, onChange: noop }),
    );
    expect(text(scenario)).toContain("a scenario range is not invented");
    expect(scenario).not.toContain('type="range"');
  });
});

describe("business causes and next evidence follow data, scope and policy", () => {
  it("renames and reorders all departments and pilots without changing their explanations", () => {
    const before = demo();
    const expected = Object.fromEntries(
      before.metric_records.map((r) => [r.pilot_id, decisionPlan(assess(r))]),
    );
    const renamed = structuredClone(before);
    const ids: Record<string, string> = {
      support: "pilot-a9",
      engineering: "pilot-b7",
      sales: "pilot-c3",
    };
    const names: Record<string, string> = {
      "team-support": "Research",
      "team-engineering": "Revenue",
      "team-sales": "Operations",
    };
    renamed.company_name = "Cedar Synthetic Ltd";
    renamed.teams = renamed.teams
      .map((team) => ({
        ...team,
        name: names[team.team_id],
        department: names[team.team_id],
      }))
      .reverse();
    renamed.pilots = renamed.pilots
      .map((p) => ({
        ...p,
        pilot_id: ids[p.pilot_id],
        name: `Independent ${ids[p.pilot_id]}`,
      }))
      .reverse();
    renamed.metric_records = renamed.metric_records
      .map((r) => ({
        ...r,
        record_id: ids[r.pilot_id] + "-row",
        pilot_id: ids[r.pilot_id],
      }))
      .reverse();
    renamed.charter_clauses = renamed.charter_clauses
      .map((c) => ({
        ...c,
        pilot_id: ids[c.pilot_id],
        clause_id: ids[c.pilot_id] + ":" + c.rule_key,
      }))
      .reverse();
    for (const [originalId, newId] of Object.entries(ids)) {
      const e = assess(
        renamed.metric_records.find((r) => r.pilot_id === newId)!,
        undefined,
        renamed,
      );
      expect(decisionPlan(e)).toEqual(expected[originalId]);
      expect(pilotContext(renamed, e).name).toBe(names[`team-${originalId}`]);
    }
  });

  it("changes the explanation, bridge and evaluation identity when an assumption changes", () => {
    const low = assess(record("support"), 20),
      high = assess(record("support"), 50);
    expect(low.evaluation_id).not.toBe(high.evaluation_id);
    expect(bridgeValues(low)).not.toEqual(bridgeValues(high));
    expect(decisionPlan(low).why).toContain("£950.00");
    expect(decisionPlan(high).why).toContain("-£550.00");
    expect(low.record.current_errors).toBe(high.record.current_errors);
    expect(low.states.quality).toEqual(high.states.quality);
  });

  it("investigates low adoption with £2,800 positive value rather than inventing a financial loss (BA-01)", () => {
    const r = direct({
      seats: 100,
      active_users: 2,
      execution_hours_saved: 100,
      review_hours_change: 0,
      rework_hours_change: 0,
      subscription_gbp: 200,
    });
    expect(missingInputSources(r)).toEqual([]);
    const e = assess(r);
    expect(e.metrics.net_value.value).toBe(2800);
    expect(e.metrics.productivity_roi_pct.value).toBe(1400);
    expect(e.metrics.adoption_pct.value).toBe(2);
    expect(e.states.finance.status).toBe("positive");
    expect(e.states.quality.status).toBe("within_limits");
    expect(e.states.adoption.status).toBe("low");
    expect(e.recommendation).toBe("Investigate");
    const plan = decisionPlan(e);
    expect(plan.title).toBe("Validate demand for a profitable pilot");
    expect(plan.why).toContain("Low use alone does not establish waste");
    expect(plan.action).toBe("Review actual seat demand");
    expect(plan.evidence).toContain("low-frequency high-value use");
    expect(plan.why).not.toMatch(/financial gap|negative value|no value/i);
    expect(recommendedNextStep(e)).toContain(
      "Investigate: Review actual seat demand",
    );
    const fullerUse = assess({ ...r, active_users: 80 });
    expect(fullerUse.metrics.net_value).toEqual(e.metrics.net_value);
    expect(fullerUse.metrics.productivity_roi_pct).toEqual(
      e.metrics.productivity_roi_pct,
    );
    const brief = report(e);
    expect(brief).toContain("£2,800.00");
    expect(brief).toContain("1,400.00%");
    expect(brief).toContain("Validate demand for a profitable pilot");
    expect(brief).not.toMatch(
      /alongside the financial gap|cancel the subscription|reduce investment/i,
    );
  });

  it("requires missing adoption policy evidence instead of showing an expansion headline", () => {
    const bundle = demo();
    bundle.charter_clauses = bundle.charter_clauses.filter(
      (c) => c.rule_key !== "adoption_min_pct",
    );
    const e = assess(
      direct({ review_hours_change: 0, subscription_gbp: 200 }),
      undefined,
      bundle,
    );
    expect(e.metrics.net_value.value).toBe(2800);
    expect(e.states.quality.status).toBe("within_limits");
    expect(e.states.adoption.status).toBe("unknown");
    expect(e.recommendation).toBe("Investigate");
    expect(decisionPlan(e).action).toBe("Review company policy");
    expect(decisionPlan(e).title).not.toMatch(/expansion/i);
  });

  it("keeps known spend and QA visible while directing unknown rework to evidence gaps", () => {
    const e = assess(direct({ rework_hours_change: null }));
    expect(e.metrics.ai_cost.value).toBe(1500);
    expect(e.metrics.adoption_pct.value).toBe(80);
    expect(e.metrics.net_value.value).toBeNull();
    expect(e.states.quality.status).toBe("within_limits");
    expect(e.recommendation).toBe("Investigate");
    expect(decisionPlan(e).action).toBe("Review evidence gaps");
    expect(decisionPlan(e).evidence).toContain("net value");
    expect(decisionPlan(e).title).not.toMatch(/expansion/i);
  });
});

describe("monthly cost and business interpretation boundaries", () => {
  it("keeps Sales idle allocation within the subscription and leaves recoverable cash unknown (BA-02)", () => {
    const e = assess(record("sales"));
    expect(e.metrics.ai_cost.value).toBe(1917);
    expect(e.metrics.idle_seats.value).toBe(28);
    expect(e.metrics.idle_subscription_cost.value).toBe(1789.2);
    expect(e.metrics.total_cost.value).toBe(1917);
    expect(e.metrics.net_value.value).toBe(-1617);
    expect(e.metrics.productivity_roi_pct.value).toBeCloseTo(-84.35054773, 8);
    const ui = costs(e);
    expect(ui).toContain("Allocated idle subscription £1,789.20");
    expect(ui).toContain("Recoverable cash savings Unknown");
    expect(ui).toContain("Fixed contracts can prevent any current saving");
    expect(ui).toContain(
      "Idle allocation is included in subscription, never added again",
    );
    expect(decisionPlan(e).evidence).toContain(
      "Idle allocation is not guaranteed cash savings",
    );
    expect(report(e)).not.toMatch(/save £1,789|recover £1,789|cancel 28/i);
  });

  it("sums explicitly supplied 60/40 allocations without deduplicating departments by tool name (BA-03 arithmetic)", () => {
    const first = record("engineering", { subscription_gbp: 600 });
    const second = record("sales", { subscription_gbp: 400 });
    first.provenance.subscription_gbp.note =
      "Synthetic Finance-confirmed allocation: 60% of a £1,000 shared monthly bill.";
    second.provenance.subscription_gbp.note =
      "Synthetic Finance-confirmed allocation: 40% of the same £1,000 shared monthly bill.";
    const summary = aggregateEvaluations([assess(first), assess(second)]);
    expect(summary.metrics.ai_cost.value).toBe(1000);
    expect(summary.total_records).toBe(2);
    expect(summary.present_pilot_ids).toEqual(["engineering", "sales"]);
    // The arithmetic does not certify the input's allocation. UI confirmation
    // and its Partial gate require separate importer/application evidence.
  });

  it("values 25 released hours as capacity, without claiming realised wage savings (BA-04)", () => {
    const e = assess(
      direct({
        execution_hours_saved: 40,
        review_hours_change: 5,
        rework_hours_change: 10,
        subscription_gbp: 300,
      }),
    );
    expect(e.metrics.net_hours.value).toBe(25);
    expect(e.metrics.time_benefit.value).toBe(1200);
    expect(e.metrics.labour_cost.value).toBe(450);
    expect(e.metrics.total_cost.value).toBe(750);
    expect(e.metrics.net_value.value).toBe(450);
    expect(e.metrics.productivity_roi_pct.value).toBe(60);
    expect(bridgeValues(e)).toEqual([1200, -150, -300, -300]);
    expect(costs(e)).toContain("Net capacity released 25.00 h");
    expect(costs(e)).toContain("Recoverable cash savings Unknown");
    const brief = report(e);
    expect(brief).toContain("£450.00");
    expect(brief).toContain("60.00%");
    expect(brief).toContain("not realised cash or causal ROI");
    expect(brief).toContain("unpriced non-labour quality losses are excluded");
    expect(brief).not.toMatch(
      /saved £750|cash profit|wage savings|reduced payroll/i,
    );
  });

  it("uses only Finance's allocated monthly setup amount, discloses exclusions and does not calculate payback (BA-10)", () => {
    const r = direct({
      execution_hours_saved: 40,
      review_hours_change: 5,
      rework_hours_change: 10,
      subscription_gbp: 300,
      setup_training_allocated_gbp: 100,
    });
    r.provenance.setup_training_allocated_gbp.note =
      "Synthetic Finance assumption: one-off £1,200 allocated over 12 months; £100 assigned to November. Not a universal accounting rule.";
    const e = assess(r);
    expect(e.metrics.ai_cost.value).toBe(400);
    expect(e.metrics.net_hours.value).toBe(25);
    expect(e.metrics.time_benefit.value).toBe(1200);
    expect(e.metrics.labour_cost.value).toBe(450);
    expect(e.metrics.total_cost.value).toBe(850);
    expect(e.metrics.net_value.value).toBe(350);
    expect(e.metrics.productivity_roi_pct.value).toBeCloseTo(41.1764705882, 8);
    expect(bridgeValues(e)).toEqual([1200, -150, -300, -400]);
    expect(e.metrics.payback_months).toMatchObject({
      value: null,
      reason_code: "no_cashflow_basis",
    });
    const ui = costs(e);
    expect(ui).toContain("Setup / training allocated to this month £100.00");
    expect(ui).toContain("A one-off setup total is not added again");
    expect(ui).toContain("Payback Not calculated");
    expect(ui).toContain(
      "Revenue and unpriced non-labour quality losses are excluded",
    );
    const allThisMonth = assess({ ...r, setup_training_allocated_gbp: 1200 });
    expect(allThisMonth.metrics.ai_cost.value).toBe(1500);
    expect(allThisMonth.metrics.total_cost.value).toBe(1950);
    expect(allThisMonth.metrics.net_value.value).toBe(-750);
    expect(allThisMonth.evaluation_id).not.toBe(e.evaluation_id);
    expect(e.record.setup_training_allocated_gbp).toBe(100);
    expect(report(e)).toContain("£350.00");
  });
});
