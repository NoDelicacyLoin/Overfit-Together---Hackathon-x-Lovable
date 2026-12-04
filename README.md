# Overfit Together — WMG × Lovable Hackathon

Team repository for Challenge 06: original hackathon materials, team specifications, research and the Clarity prototype.

## Team materials

- [Official hackathon materials](resources/README.md): organiser-provided event guide and challenge release sheet, with original filenames.
- [Team specifications](docs/team-specs/README.md): the original Word and PDF specs supplied by the team.

## Clarity prototype

Overfit Together's WMG × Lovable Challenge 06 prototype. Clarity helps a CFO compare AI adoption, operating effort, estimated value and independent quality checks, then assign the evidence needed for the next review.

![Clarity investment review](docs/assets/clarity-demo/investment-review.jpg)

## Run

Use a Node.js version compatible with Vite 8. From the repository root:

```sh
npm ci
npm start
```

Open **http://127.0.0.1:5173**. The launcher also starts the local API on port **8787**. Ctrl+C stops both. Choose **Load Northwind Demo** to begin; the company menu offers **Reset Demo**. The [demo guide](docs/demo-guide.md) provides a short presentation path.

The default **Template only (offline)** mode runs the complete decision workflow without a model key. For optional live evidence plans, copy `.env.example` to `.env`, enter your provider settings, then restart `npm start`. Keys stay on the server; `.env` is ignored. Use ordinary variable names such as `AI_API_KEY`, never a `VITE_` secret. Only eligible synthetic aggregates can be sent to the provider.

Dependencies, build output and local verification artifacts are excluded from Git. The project npm cache and generated outputs live under `.codex/temp/`. On the project's Windows working copy, keep the repository and any explicitly configured temporary directories on F:.

## Demo workflow

1. Review the three departments. High adoption can coexist with negative value; positive finance can coexist with a quality warning.
2. Open Support: **£3,000 − £150 review − £1,150 rework − £1,500 tool = £200**. Compare the 35-minute assumption with the 39-minute financial break-even point.
3. Prepare a department brief. Financial facts come from code; optional AI proposes collection methods and questions. Required boundaries and AI suggestions are attributed separately.
4. Explicitly save a follow-up with an owner and review date. Supply new evidence or a clearly labelled demo assumption, link the new evaluation, then record the CFO's review.
5. Download a department or portfolio report. Unknown values and incomplete financial scope remain explicit.

Northwind, its collaborators, inputs and policies are fictional. This is a local shared-device prototype with demo identities. Estimated capacity value is not realised cash savings or causal ROI. It does not execute budget, subscription or access changes.

## Documentation

| Read | Purpose |
| --- | --- |
| [Demo guide](docs/demo-guide.md) | Presentation flow, role handoff and export |
| [Team specification originals](docs/team-specs/README.md) | Original team-provided Word and PDF documents |
| [Application specification](docs/product-spec.md) | AI-assisted base metrics, data and product contract |
| [Implementation](docs/implementation.md) | Current architecture, data intake, provider and persistence |
| [Official hackathon materials](resources/README.md) | Organiser-provided event and challenge documents |
| [Historical research](research/legacy-dashboard/README.md) | Earlier data work, clearly separated from the application |

Presentation backups: [Support explanation](docs/assets/clarity-demo/support-explanation.jpg), [four-page brief](docs/assets/clarity-demo/support-decision-brief.pdf), [text handoff](docs/assets/clarity-demo/support-decision-brief.txt).

## Repository layout

```text
src/                    React UI, domain calculations and local state
server/                 Server-only model adapter and API
public/templates/       Current CSV/JSON import examples
tests/                  Automated domain, workflow and provider checks
scripts/                Start, fingerprint and local browser-test helpers
docs/team-specs/         Original team-provided specifications
docs/                   Application documentation and presentation assets
resources/hackathon/    Original organiser-provided materials
research/legacy-dashboard/  Earlier code and data; not loaded by the app
```

Personal notes, agent planning, review iterations, credentials, dependencies and generated build/test output stay local. Git does not automatically synchronise browser data, the team's main Lovable project or a personal knowledge base.

## Development

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

Build output is `.codex/temp/delivery/dist/`. `npm run preview` serves it on port 4173; `npm run dev` and `npm run server` can run the two development processes separately.
