// @vitest-environment jsdom
import { createElement, useState } from "react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DataPrep } from "../frontend/src/DataPrep";
import { emptyState } from "../frontend/src/state";
import {
  createDemoBundle,
  evaluate,
  readCSV,
  validateBundle,
} from "../shared/domain";
import {
  buildWorkspaceBundle,
  businessCSVTemplate,
  createBlankMonthlyBundle,
  createWorkspaceDraft,
  createWorkspaceRelationship,
  parseBusinessCSV,
  suggestedBusinessMappings,
  workspaceErrors,
} from "../frontend/src/workspace";
import type { WorkspaceDraft } from "../frontend/src/workspace";
import type { AppState } from "../frontend/src/state";

afterEach(cleanup);
type ImportHandler = ComponentProps<typeof DataPrep>["onConfirm"];
function company(): WorkspaceDraft {
  const draft = createWorkspaceDraft();
  draft.companyName = "Acme Software";
  draft.relationships = [
    {
      ...createWorkspaceRelationship("acme-support"),
      name: "Helpdesk pilot",
      department: "Customer Service",
      tool: "Resolve AI",
      startDate: "2026-10-01",
    },
    {
      ...createWorkspaceRelationship("acme-dev"),
      name: "Developer pilot",
      department: "Engineering",
      tool: "Resolve AI",
      startDate: "2026-10-01",
    },
  ];
  return draft;
}
describe("company setup and business CSV identity", () => {
  it("has no Northwind identity, invented baseline, or inherited demo policy", () => {
    const bundle = buildWorkspaceBundle(company());
    expect(bundle.company_name).toBe("Acme Software");
    expect(JSON.stringify(bundle)).not.toMatch(/northwind|demo-policy/i);
    expect(bundle.charter_clauses).toHaveLength(10);
    expect(bundle.charter_clauses.every((c) => c.threshold === null)).toBe(
      true,
    );
    expect(
      bundle.pilots.every((p) => p.baseline_ref.startsWith("Unknown")),
    ).toBe(true);
    expect(bundle.tools).toHaveLength(1);
    expect(bundle.teams).toHaveLength(2);
  });
  it("refuses CSV parsing with no explicitly selected company", () => {
    expect(() =>
      parseBusinessCSV("pilot,month,seats\nsupport,2026-11,10", {}, null),
    ).toThrow(/Choose the active company/);
  });
  it("matches business labels to new relationships and preserves Unknown, zero and signed time", () => {
    const context = buildWorkspaceBundle(company());
    const text =
      "investment,month,licensed_seats,active_users,subscription_gbp,api_gbp,review_hours_change\nHelpdesk,2026-11,20,0,500,, -3\nDev team,2026-11,5,4,0,0,1";
    const mapping = suggestedBusinessMappings(readCSV(text).headers);
    const bundle = parseBusinessCSV(text, mapping, context, {
      pilotMappings: {
        Helpdesk: context.pilots[0].pilot_id,
        "Dev team": context.pilots[1].pilot_id,
      },
    });
    const result = validateBundle(bundle);
    expect(result.validRows).toHaveLength(2);
    expect(result.validRows[0]).toMatchObject({
      pilot_id: "pilot-acme-support",
      active_users: 0,
      api_gbp: null,
      review_hours_change: -3,
    });
    expect(result.validRows[1]).toMatchObject({
      pilot_id: "pilot-acme-dev",
      subscription_gbp: 0,
      api_gbp: 0,
    });
    expect(new Set(result.validRows.map((r) => r.record_id)).size).toBe(2);
    expect(
      evaluate(result.validRows[0], bundle.charter_clauses).metrics.net_value
        .value,
    ).toBeNull();
  });
  it("quarantines an unmatched relationship while retaining the good row", () => {
    const context = buildWorkspaceBundle(company());
    const bundle = parseBusinessCSV(
      "pilot,month,seats\nknown,2026-11,10\nforeign,2026-11,8",
      {},
      context,
      { pilotMappings: { known: context.pilots[0].pilot_id } },
    );
    const result = validateBundle(bundle);
    expect(result.validRows).toHaveLength(1);
    expect(result.coverage).toMatchObject({ total: 2, partial: true });
    expect(
      result.issues.some((i) => i.code === "unknown_reference" && i.row === 2),
    ).toBe(true);
  });
  it("does not accept an explicitly unmatched internal ID or a mapping to another company", () => {
    const context = buildWorkspaceBundle(company());
    const text = "pilot,month\npilot-acme-support,2026-11";
    const result = validateBundle(
      parseBusinessCSV(text, {}, context, {
        pilotMappings: { "pilot-acme-support": "" },
      }),
    );
    expect(result.validRows).toHaveLength(0);
    expect(() =>
      parseBusinessCSV(text, {}, context, {
        pilotMappings: { "pilot-acme-support": "support" },
      }),
    ).toThrow(/outside the selected company/);
  });
  it("requires explicit single-investment mapping when CSV has no identity column", () => {
    const context = buildWorkspaceBundle(company());
    expect(() => parseBusinessCSV("seats,active\n10,5", {}, context)).toThrow(
      /explicitly choose/,
    );
    const result = validateBundle(
      parseBusinessCSV("seats,active\n10,5", {}, context, {
        defaultPilotId: context.pilots[1].pilot_id,
        defaultMonth: "2026-11",
      }),
    );
    expect(result.validRows[0]).toMatchObject({
      pilot_id: "pilot-acme-dev",
      month: "2026-11",
      seats: 10,
    });
  });
  it("rejects known net-hour columns mapped as gross execution savings", () => {
    const context = buildWorkspaceBundle(company());
    expect(() =>
      parseBusinessCSV(
        "pilot,month,net_hours\npilot-acme-support,2026-11,25",
        { net_hours: "execution_hours_saved" },
        context,
      ),
    ).toThrow(/End-to-end net hours/);
    for (const heading of [
      "Net hours saved (hours/month)",
      "END-to-END hours",
      "Total hours saved",
      "Hours saved after review and rework",
    ]) {
      expect(suggestedBusinessMappings([heading])[heading]).toBeUndefined();
      expect(() =>
        parseBusinessCSV(
          `pilot,month,${heading}\npilot-acme-support,2026-11,25`,
          { [heading]: "execution_hours_saved" },
          context,
        ),
      ).toThrow(/End-to-end net hours/);
    }
  });
  it("suggests common business headings independent of case, whitespace and column position", () => {
    const headers = [
      "Department",
      "AI tool",
      "Reporting month (YYYY-MM)",
      "Paid seats (count)",
      "Active users (count)",
      "AI subscription cost (GBP/month)",
      "AI API cost (GBP/month)",
      "Other AI cost (GBP/month)",
      "Allocated setup and training (GBP/month)",
      "Labour cost rate (GBP/hour)",
      "Gross execution hours saved (hours/month)",
      "Additional review hours vs baseline (hours/month)",
      "Additional rework hours vs baseline (hours/month)",
      "Baseline errors (distinct tasks)",
      "Baseline QA checked (distinct tasks)",
      "Current errors (distinct tasks)",
      "Current QA checked (distinct tasks)",
      "Confirmed critical errors (distinct tasks)",
      "Comparable QA samples",
      "Quality definition",
      "Evidence classification",
      "Source reference",
      "Evidence note",
      "Company",
    ];
    const mapping = suggestedBusinessMappings(headers);
    expect(Object.keys(mapping)).toHaveLength(22);
    expect(mapping).toMatchObject({
      Department: "pilot_id",
      "Reporting month (YYYY-MM)": "month",
      "Active users (count)": "active_users",
      "AI subscription cost (GBP/month)": "subscription_gbp",
      "Evidence note": "source_note",
      "Evidence classification": "source_kind",
    });
    expect(mapping["AI tool"]).toBeUndefined();
    expect(mapping.Company).toBeUndefined();
    const reversed = [...headers].reverse();
    const reordered = reversed.map(
      (h) => `  ${h.toUpperCase().replaceAll(" ", "   ")}  `,
    );
    const renamed = suggestedBusinessMappings(reordered);
    for (const [i, h] of reordered.entries())
      expect(renamed[h]).toBe(mapping[reversed[i]]);
    expect(
      suggestedBusinessMappings([
        "Business unit",
        "MONTH",
        "Active Users",
        "Subscription cost (£ per month)",
      ]),
    ).toEqual({
      "Business unit": "pilot_id",
      MONTH: "month",
      "Active Users": "active_users",
      "Subscription cost (£ per month)": "subscription_gbp",
    });
  });
  it("keeps explicit incompatible units and unknown columns unmapped", () => {
    const headers = [
      "Subscription cost (USD/month)",
      "AI API cost (GBP/week)",
      "Gross execution hours saved (minutes/month)",
      "Revenue growth",
      "AI tool",
      "Application",
      "constructor",
    ];
    expect(suggestedBusinessMappings(headers)).toEqual({});
  });
  it("parses renamed and reordered business columns without losing signed values or row notes", () => {
    const context = buildWorkspaceBundle(company());
    const text =
      "Source reference,Business unit,Active users (count),Month,Additional rework hours vs baseline (hours/month),Additional review hours vs baseline (hours/month),Gross execution hours saved (hours/month),AI subscription cost (GBP/month),AI API cost (GBP/month),Other AI cost (GBP/month),Allocated setup and training (GBP/month),Labour cost rate (GBP/hour),Evidence classification,Evidence note\nsource-a,Dev,8,2026-11,-10,-5,20,300,0,0,0,30,synthetic,Stages are disjoint\nsource-b,Helpdesk,,2026-11,,,15,120,0,0,0,30,synthetic,Unknown review and rework";
    const mapping = suggestedBusinessMappings(readCSV(text).headers);
    const bundle = parseBusinessCSV(text, mapping, context, {
      pilotMappings: {
        Dev: context.pilots[1].pilot_id,
        Helpdesk: context.pilots[0].pilot_id,
      },
    });
    const result = validateBundle(bundle);
    expect(result.validRows).toHaveLength(2);
    const complete = evaluate(
      result.validRows[0],
      bundle.charter_clauses.filter(
        (c) => c.pilot_id === result.validRows[0].pilot_id,
      ),
    );
    expect(complete.metrics.net_value.value).toBe(750);
    expect(complete.metrics.productivity_roi_pct.value).toBe(250);
    expect(result.validRows[0].provenance.rework_hours_change).toMatchObject({
      kind: "synthetic",
      source_ref: "source-a",
      note: "Stages are disjoint",
    });
    expect(result.validRows[1].review_hours_change).toBeNull();
    expect(result.validRows[1].active_users).toBeNull();
    expect(
      evaluate(result.validRows[1], []).metrics.net_value.value,
    ).toBeNull();
  });
  it("does not guess duplicated columns or invalid company metadata", () => {
    const draft = company();
    draft.relationships[0].startDate = "2026-02-30";
    draft.relationships[1].name = draft.relationships[0].name;
    draft.relationships[0].thresholds.adoption_min_pct = "101";
    expect(workspaceErrors(draft).join(" ")).toMatch(/valid start date/);
    expect(workspaceErrors(draft).join(" ")).toMatch(/unique/);
    expect(workspaceErrors(draft).join(" ")).toMatch(/valid % threshold/);
    const context = buildWorkspaceBundle(company());
    expect(() =>
      parseBusinessCSV(
        "pilot,month,a,b\npilot-acme-support,2026-11,2,3",
        { a: "seats", b: "seats" },
        context,
      ),
    ).toThrow(/same target field/);
  });
  it("creates a blank monthly review with every numeric input Unknown and no verdict", () => {
    const bundle = createBlankMonthlyBundle(
      buildWorkspaceBundle(company()),
      "2026-11",
    );
    expect(bundle.metric_records).toHaveLength(2);
    for (const r of bundle.metric_records) {
      expect(r.seats).toBeNull();
      expect(r.subscription_gbp).toBeNull();
      expect(r.review_hours_change).toBeNull();
      expect(r.provenance).toEqual({});
      expect(r.review_status).toBe("unreviewed");
      const e = evaluate(
        r,
        bundle.charter_clauses.filter((c) => c.pilot_id === r.pilot_id),
      );
      expect(e.metrics.net_value.value).toBeNull();
      expect(e.states.quality.status).toBe("unknown");
    }
    expect(() => createBlankMonthlyBundle(bundle, "2026-13")).toThrow(
      /Choose the month/,
    );
  });
  it("exports an unfilled business template with only this company's names", () => {
    const context = buildWorkspaceBundle(company());
    const text = businessCSVTemplate(context, "2026-11");
    const { headers, rows } = readCSV(text);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveLength(headers.length);
    expect(rows[0][0]).toBe("Helpdesk pilot");
    expect(rows[0][2]).toBe("");
    expect(text).not.toMatch(/Northwind|1500/);
    const parsed = parseBusinessCSV(
      text,
      suggestedBusinessMappings(headers),
      context,
      {
        pilotMappings: {
          "Helpdesk pilot": context.pilots[0].pilot_id,
          "Developer pilot": context.pilots[1].pilot_id,
        },
      },
    );
    expect(validateBundle(parsed).validRows).toHaveLength(2);
  });
});
describe("business import confirmation", () => {
  function Harness({
    confirm,
    existing = false,
  }: {
    confirm: Mock<ImportHandler>;
    existing?: boolean;
  }) {
    const [state, setState] = useState<AppState>(() => ({
      ...emptyState(),
      bundle: existing ? createDemoBundle() : null,
    }));
    return createElement(DataPrep, {
      state,
      update: (fn) => setState(fn),
      onDemo: () => {},
      onConfirm: confirm,
      actor: {
        id: "finance-alex",
        name: "Alex Morgan",
        role: "Finance Director",
      },
    });
  }
  it("lets a new business user establish and import a company without JSON", () => {
    const confirm = vi.fn<ImportHandler>();
    render(createElement(Harness, { confirm, existing: true }));
    fireEvent.click(
      screen.getByRole("button", { name: "Set up a new company" }),
    );
    const set = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    set("New company name", "Acme Software");
    set("Investment 1 name", "Helpdesk pilot");
    set("Investment 1 department", "Service");
    set("Investment 1 tool", "Resolve AI");
    set("Investment 1 start date", "2026-10-01");
    set(
      "Dataset contents",
      "investment,month,licensed_seats,active_users,subscription_gbp,execution_hours_saved\nHelpdesk pilot,2026-11,20,8,500,25",
    );
    expect(screen.getByLabelText("Investment for Helpdesk pilot")).toBeTruthy();
    set("CSV fallback source reference", "Acme synthetic exercise");
    set("CSV fallback source kind", "synthetic");
    const button = screen.getByRole("button", {
      name: "Confirm dataset",
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(
      screen.getByLabelText(/I reviewed the company\/investment mapping/),
    );
    fireEvent.click(
      screen.getByLabelText(/I reviewed the baseline and time evidence/),
    );
    fireEvent.click(screen.getByLabelText(/I reviewed the company thresholds/));
    expect(button.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Confirm execution stage savings"));
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledOnce();
    const [bundle, partial, total, accounting] = confirm.mock.calls[0];
    expect(bundle.company_name).toBe("Acme Software");
    expect(bundle.pilots[0].name).toBe("Helpdesk pilot");
    expect(JSON.stringify(bundle)).not.toMatch(/Northwind/);
    expect(bundle.metric_records[0].review_hours_change).toBeNull();
    expect(partial).toBe(true);
    expect(total).toBe(1);
    expect(accounting?.allocatedCosts).toBe(false);
    fireEvent.click(screen.getByLabelText("Confirm allocated monthly costs"));
    fireEvent.click(button);
    expect(confirm.mock.calls[1][1]).toBe(false);
    expect(confirm.mock.calls[1][3]).toMatchObject({
      allocatedCosts: true,
      grossExecution: true,
    });
  });
});
