# Challenge 06 Data Generator: AI ROI & Impact Dashboard (Northwind Tech Solutions)
#
# What it does:
#   1. Reads the ORIGINAL Kaggle dataset (synthetic, CC0) from data/datasets/
#   2. Cleans job roles and computes per-department medians
#   3. Uses the Kaggle median Error_Rate as each department's pre-AI baseline
#   4. Builds 3 demo scenarios (Customer Support = win, Engineering = quality drop, Sales = waste)
#   5. Calculates value, ROI and alert status IN CODE, so numbers can never contradict each other
#   6. Writes data/datasets/mock_dashboard_data.json (strictly valid JSON)
#
# Run from repository root: python data/code/clean_data.py
# Output is reproducible (fixed random seed).

from pathlib import Path
import json

import numpy as np
import pandas as pd

np.random.seed(42)

REPO = Path(__file__).resolve().parents[1]
DATA_DIR = REPO / "datasets"
RAW_CSV = DATA_DIR / "AI_Agent_Adoption_Workplace_Productivity_2024_2026.csv"
OUT_JSON = DATA_DIR / "mock_dashboard_data.json"

NUM_COLS = ["Hours_Saved_Per_Week", "Productivity_Change_Percent", "Monthly_AI_Cost", "Error_Rate"]
WEEKS_PER_MONTH = 4.33

# Alert thresholds (Member 2 owns these; change here and re-run)
ERROR_RISE_RED_POINTS = 10   # error rate up by more than 10 percentage points -> red
UTILISATION_IDLE_PCT = 50    # fewer than 50% of paid seats active -> grey
# otherwise: ROI > 0 -> green, ROI <= 0 -> amber

# ---------------------------------------------------------------- 1. Load + clean
df = pd.read_csv(RAW_CSV)
missing = [c for c in ["Job_Role", *NUM_COLS] if c not in df.columns]
if missing:
    raise SystemExit(f"Missing columns in {RAW_CSV.name}: {missing}. Is this the original Kaggle file?")

role_mapping = {
    "software engineer": "engineering",
    "software developer": "engineering",
    "swe": "engineering",
    "customer support agent": "customer support",
    "sales representative": "sales",
    "account executive": "sales",
}
df["Job_Role"] = df["Job_Role"].astype(str).str.strip().str.lower().map(role_mapping)
df = df.dropna(subset=["Job_Role"])
for col in NUM_COLS:
    df[col] = pd.to_numeric(df[col], errors="coerce")
df = df.dropna(subset=NUM_COLS)                 # only drop rows missing the columns we use
df = df[df["Monthly_AI_Cost"] < 5000]           # remove extreme cost outliers

# ---------------------------------------------------------------- 2. Medians (calibration)
medians = df.groupby("Job_Role")[NUM_COLS].median().round(1)
counts = df.groupby("Job_Role").size()
print("--- Kaggle medians used for calibration ---")
print(medians.assign(n_records=counts).to_string())
print("-------------------------------------------")


def baseline_error(role: str) -> float:
    return float(medians.loc[role, "Error_Rate"])


# ---------------------------------------------------------------- 3. Trends
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def generate_trend(end_value, direction, label, noise=2.0):
    """12 monthly points; the last month (Dec) always equals end_value (the headline number)."""
    points = []
    for i in range(12):
        distance = 11 - i
        if direction == "up":        # lower in the past, rising to end_value
            val = end_value * (1 - distance * 0.03)
        elif direction == "down":    # higher in the past, falling to end_value
            val = end_value * (1 + distance * 0.03)
        else:                        # flat
            val = end_value
        val = end_value if i == 11 else val + np.random.normal(0, noise)
        points.append({"month": MONTHS[i], label: round(max(0.0, val), 1)})
    return points


# ---------------------------------------------------------------- 4. Scenario inputs
# Scenario assumptions are set by the team (see data/README.md); only the error-rate
# baselines come from Kaggle medians.
departments = [
    {
        "department": "Customer Support",
        "ai_tool": "Zendesk AI",
        "seats_purchased": 8,
        "active_users": 8,
        "monthly_cost": 1250,
        "productivity_change_pct": 12.0,
        "total_hours_saved": 150,
        "rework_hours": 0,
        "hourly_rate": 30,
        "error_rate_baseline": baseline_error("customer support"),
        "error_rate_change_points": -3.5,
        "trend": ("up", "hours_saved", 150, 2.0),
    },
    {
        "department": "Engineering",
        "ai_tool": "GitHub Copilot",
        "seats_purchased": 20,
        "active_users": 19,
        "monthly_cost": 1000,
        "productivity_change_pct": 26.0,
        "total_hours_saved": 87,
        "rework_hours": 120,
        "hourly_rate": 50,
        "error_rate_baseline": baseline_error("engineering"),
        "error_rate_change_points": 18.5,
        "trend": ("up", "rework_hours", 120, 2.0),
    },
    {
        "department": "Sales",
        "ai_tool": "AI Email Outreach",
        "seats_purchased": 30,
        "active_users": 12,
        "monthly_cost": 1917,
        "productivity_change_pct": 1.9,   # within normal monthly variation -> treated as no measurable value
        "total_hours_saved": 0,
        "rework_hours": 0,
        "hourly_rate": 25,
        "error_rate_baseline": baseline_error("sales"),
        "error_rate_change_points": 1.6,
        "trend": ("flat", "hours_saved", 0, 0.0),
    },
]

# ---------------------------------------------------------------- 5. Derived metrics (single source of truth)
for d in departments:
    direction, label, end_value, noise = d.pop("trend")
    d["utilization_rate"] = round(d["active_users"] / d["seats_purchased"] * 100)
    d["error_rate_current"] = round(d["error_rate_baseline"] + d["error_rate_change_points"], 1)
    d["value_of_hours_saved"] = d["total_hours_saved"] * d["hourly_rate"]
    d["rework_cost"] = d["rework_hours"] * d["hourly_rate"]
    d["net_value"] = d["value_of_hours_saved"] - d["rework_cost"] - d["monthly_cost"]
    d["roi_percentage"] = round(d["net_value"] / d["monthly_cost"] * 100)
    d["cost_per_active_user"] = round(d["monthly_cost"] / d["active_users"], 2)

    if d["error_rate_change_points"] > ERROR_RISE_RED_POINTS:
        d["status"], d["alert_color"] = "warning_quality_drop", "red"
    elif d["utilization_rate"] < UTILISATION_IDLE_PCT or d["total_hours_saved"] == 0:
        d["status"], d["alert_color"] = "waste", "grey"
    elif d["roi_percentage"] > 0:
        d["status"], d["alert_color"] = "success", "green"
    else:
        d["status"], d["alert_color"] = "review", "amber"

    d["trend_metric"] = label
    d["trend_data"] = generate_trend(end_value, direction, label, noise)

total_cost = sum(d["monthly_cost"] for d in departments)
total_net = sum(d["net_value"] for d in departments)

mock_data = {
    "company_profile": {
        "name": "Northwind Tech Solutions",
        "employees": 150,
        "monthly_total_ai_budget": total_cost,
        "annual_total_ai_budget": total_cost * 12,
        "portfolio_net_value_per_month": total_net,
        "baseline": "12 months pre-AI",
        "currency": "GBP",
        "period": "monthly",
        "data_note": "Fictional company. Synthetic demo data; error-rate baselines calibrated on the "
                     "Kaggle 'AI Agent Adoption & Workplace Productivity 2024-2026' dataset (synthetic, CC0).",
    },
    "calibration": {
        "source": "Kaggle: eishatuzzuhra/ai-agent-adoption-and-workplaceproductivity20242026",
        "median_error_rate_pct": {r: float(medians.loc[r, "Error_Rate"]) for r in medians.index},
        "median_hours_saved_per_week_per_person": {r: float(medians.loc[r, "Hours_Saved_Per_Week"]) for r in medians.index},
        "records_used": {r: int(counts[r]) for r in counts.index},
    },
    "departments": departments,
}

# ---------------------------------------------------------------- 6. Export
OUT_JSON.write_text(json.dumps(mock_data, indent=2, ensure_ascii=False), encoding="utf-8")
json.loads(OUT_JSON.read_text(encoding="utf-8"))  # self-check: valid JSON

print(f"\nWrote {OUT_JSON.relative_to(REPO)}")
for d in departments:
    print(f"  {d['department']:<17} ROI {d['roi_percentage']:>5}%  net £{d['net_value']:>6}/mo  "
          f"error {d['error_rate_baseline']}% -> {d['error_rate_current']}%  [{d['alert_color']}]")
print(f"  Portfolio: cost £{total_cost}/mo, net £{total_net}/mo")
