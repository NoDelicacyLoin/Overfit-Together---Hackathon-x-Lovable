# Historical dashboard research

This folder preserves the team's early data exploration and mock-dashboard generator. It is not used by Clarity at runtime.

| Material | Role |
| --- | --- |
| [Original data notes](data/README.md) | Earlier assumptions, formulas and three scenarios |
| [Workplace CSV](data/ai_agent_and_workplace.csv) | Previously committed exploratory input |
| [Mock JSON](data/mock_dashboard_data.json) | Earlier dashboard prototype output |
| [Python generator](code/clean_data.py) | Original generation/calibration script |

The historical ROI denominator, adoption thresholds and scenario values differ from the current application. For the current contract, use [product-spec.md](../../docs/product-spec.md), [implementation.md](../../docs/implementation.md) and `src/domain/`.

The Python script expects `data/AI_Agent_Adoption_Workplace_Productivity_2024_2026.csv`, which is not included. The CSV retained here has a different schema and is not a drop-in replacement. These files are preserved as source material, not represented as a reproducible current app pipeline. The nested `code/` and `data/` layout keeps the script's original relative-path behavior intact.

Current import examples are in [public/templates](../../public/templates), and the application generates its synthetic Northwind fixtures in [src/domain/fixtures.ts](../../src/domain/fixtures.ts).