# Data and preparation code

Team data work is kept together here:

| Material | Contents |
| --- | --- |
| [Dataset notes](datasets/README.md) | Source notes, assumptions and example scenarios |
| [Workplace CSV](datasets/ai_agent_and_workplace.csv) | Exploratory workplace input |
| [Dashboard JSON](datasets/mock_dashboard_data.json) | Generated research/demo output |
| [Python generator](code/clean_data.py) | Data cleaning and dashboard-data generation |

The generator expects `datasets/AI_Agent_Adoption_Workplace_Productivity_2024_2026.csv`, which is not included. The workplace CSV retained here has a different schema and is not a drop-in replacement. Run the script from the repository root with `python data/code/clean_data.py` only after supplying its expected input and Python dependencies.

These research files are separate from the current application's runtime data. Their ROI denominator, adoption thresholds and example values differ from the [application specification](../docs/application/product-spec.md). Current import examples are in [app/frontend/public/templates](../app/frontend/public/templates); the synthetic Northwind fixtures are defined in [app/shared/domain/fixtures.ts](../app/shared/domain/fixtures.ts).
