# Challenge 06 Data Generator
# This script processes the Kaggle 'AI Agent Adoption & Workplace Productivity' dataset.
# It extracts and formats three specific business scenarios (Customer Support, Engineering, Sales) 
# to demonstrate ROI, quality drops, and hidden costs for the AI ROI Dashboard.

import pandas as pd
import json

# 1. Load the dataset
df = pd.read_csv('ai_agent_and_workplace.csv')

# 2. Select the relevant columns and drop missing values
df = df[['industry', 'job_role', 'ai_adoption_level', 'productivity_change_pct', 'error_rate_change_pct', 'annual_salary_k']].dropna()

# 3. Create the 3 demo scenarios (scripts)
# Scenario A: Customer Support (High Adoption, High Productivity, Low Error Rate)
script_A = df[(df['industry'].str.contains('Consulting|Retail|Healthcare', case=False, na=False)) & 
              (df['productivity_change_pct'] > 5) & 
              (df['error_rate_change_pct'] < 5)].iloc[0].to_dict()

# Scenario B: Engineering (High Adoption, High Productivity, but Error Rate spikes -> Quality Drop)
script_B = df[(df['industry'].str.contains('IT|Technology', case=False, na=False)) & 
              (df['productivity_change_pct'] > 10) & 
              (df['error_rate_change_pct'] > 10)].iloc[0].to_dict()

# Scenario C: Sales (Low Adoption, Low Output, Pure Waste)
script_C = df[(df['ai_adoption_level'].isin(['Low', 'Moderate'])) & 
              (df['productivity_change_pct'] < 2)].iloc[0].to_dict()

# 4. Format into a clean JSON structure for the Frontend and AI Engine
mock_data = [
    {
        "department": "Customer Support",
        "ai_tool": "Zendesk AI",
        "monthly_cost": 500,
        "productivity_change": round(script_A['productivity_change_pct'], 1),
        "error_rate_change": round(script_A['error_rate_change_pct'], 1),
        "status": "success",
        "ai_insight": "Customer Support ROI is extremely high. AI significantly boosted efficiency with minimal error rate changes."
    },
    {
        "department": "Engineering",
        "ai_tool": "GitHub Copilot",
        "monthly_cost": 2500,
        "productivity_change": round(script_B['productivity_change_pct'], 1),
        # OVERRIDE: Set a more realistic error rate spike for a convincing business demo
        "error_rate_change": 18.5, 
        "status": "warning_quality_drop",
        "ai_insight": "Warning: Engineering output increased by 26.0%, but error rates spiked by 18.5%, causing high rework costs. The hidden cost of debugging outweighs the initial speed gain."
    },
    {
        "department": "Sales",
        "ai_tool": "AI Email Outreach",
        "monthly_cost": 1500,
        "productivity_change": round(script_C['productivity_change_pct'], 1),
        "error_rate_change": round(script_C['error_rate_change_pct'], 1),
        "status": "waste",
        "ai_insight": "Sales tool is severely underutilized. No actual business growth detected. Recommend cancelling the subscription."
    }
]

# 5. Export to a JSON file to share with Member 3 (Frontend)
with open('mock_dashboard_data.json', 'w', encoding='utf-8') as f:
    json.dump(mock_data, f, indent=4, ensure_ascii=False)

print("Data cleaning complete! mock_dashboard_data.json has been generated.")
print(json.dumps(mock_data, indent=4, ensure_ascii=False))
