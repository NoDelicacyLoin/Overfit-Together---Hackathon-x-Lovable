# Overfit Together — WMG × Lovable Hackathon

Challenge 06: **Clarity**, an AI investment review prototype for comparing adoption, operating effort, estimated value and quality, then assigning evidence collection for the next decision.

## Team navigation

| Folder | Contents |
| --- | --- |
| [Hackathon materials](docs/hackathon-materials/README.md) | Original organiser-provided event guide and challenges |
| [Team specifications](docs/team-specs/README.md) | Original team-provided Word and PDF specs |
| [Application specification](docs/application/product-spec.md) | Combined product, metrics and data contract |
| [Implementation](docs/application/implementation.md) | Application architecture and configuration |
| [Visual design](docs/application/visual-design.md) | Design rules, tokens and where the styles live |
| [Demo](docs/demo/README.md) | Presentation guide, screenshots and sample reports |
| [Data](data/README.md) | Team datasets and preparation code |

## Run Clarity

From the repository root, with a Node.js version compatible with Vite 8:

```sh
npm --prefix app ci
npm --prefix app start
```

Open **http://127.0.0.1:5173**. The launcher starts the frontend on **5173** and the backend on **8787**; Ctrl+C stops both. Choose **Load Northwind Demo** or **Reset Demo** to begin.

The root `index.html` is the browser entry. Double-clicking that file does not start the application services; start them with the command above, then use the local URL.

**Template only (offline)** is the default and needs no model key. For optional live evidence plans, create a repository-root `.env` using `app/.env.example` as the template, then restart. Existing `.env` files can remain in place. Credentials are backend-only and excluded from Git; only eligible synthetic aggregates can be sent to a provider.

## Repository layout

```text
index.html                Browser entry
app/
  frontend/               Browser UI and downloadable templates
  backend/                API and model adapter
  shared/                 Common metrics, rules and brief contracts
  tests/                  Automated checks
  tools/                  Application launcher and development helpers
  config/                 Build, type and lint configuration
docs/
  hackathon-materials/    Organiser-provided originals
  team-specs/             Team specification originals
  application/            Application specification and implementation notes
  demo/                   Demo guide and presentation assets
data/
  datasets/               Team research data and source notes
  code/                   Data preparation and exploration scripts
```

## Development

```sh
npm --prefix app test
npm --prefix app run typecheck
npm --prefix app run lint
npm --prefix app run build
```

Generated output stays under `.codex/temp/`. Personal notes, credentials, dependencies, Loop files and internal review records stay out of Git.

Northwind, its identities, inputs and policies are fictional. This is a local demonstrator; capacity value is not realised cash savings or causal ROI. It does not execute budget, subscription or access changes. Git does not automatically synchronise browser data or the team's main Lovable project.
