# Clarity implementation and local handoff notes

These notes describe the current Clarity architecture, data contracts and local runtime. Start with the [product specification](product-spec.md) and [demo guide](../demo/README.md).

## Start and configure

Follow [README](../../README.md) for installation and startup: `npm --prefix app ci`, then `npm --prefix app start`. The launcher in `app/tools/start.ts` starts the frontend on 5173 and the backend on 8787. The root `index.html` loads `app/frontend/src/main.tsx`; opening the HTML file directly does not start either service.

For optional model access, use `app/.env.example` to prepare a repository-root `.env`. The backend resolves that path independently of the launch directory and loads it through `process.loadEnvFile`; existing shell variables take precedence. Vite does not load environment files. Restart after configuration changes. Credentials are backend-only and must not use a `VITE_` prefix or be committed.

Separate processes use `npm --prefix app run dev` and `npm --prefix app run backend`. Build output is `.codex/temp/repo-layout/dist/`; build metadata and caches also stay under `.codex/temp/repo-layout/`. `npm --prefix app run preview` normally serves 4173; optional live calls still need the backend. Keep `BRIEF_PORT` aligned with the proxy's 8787 target. Ctrl+C stops the combined launcher.

Template only (offline) is the default and displays **Offline template**. A failed or ineligible provider path displays **Template fallback** with a reason. Actual validated results display **Live AI brief** or **Cached AI brief**. Health readiness never proves a successful generation.

## Current modules

| Location | Responsibility |
|---|---|
| `app/frontend/src/App.tsx` | Workspace/period/scope navigation, actor-bound review, current/old report selection, export and handoff. |
| `app/frontend/src/ReviewDesk.tsx` | Prioritised decisions, role lenses and evidence responsibility. |
| `app/frontend/src/DecisionExplanation.tsx` | Shared-runtime money bridge, raw/derived rework basis, scenarios and independent financial/quality gates. |
| `app/frontend/src/DataPrep.tsx`, `WorkspaceSetup.tsx`, `workspace.ts` | Company/department/tool forms, CSV mapping, header suggestions and accounting/time confirmations. |
| `app/frontend/src/EvidencePlan.tsx` | Practical plan, current field basis, pitfalls and explicit follow-up draft. |
| `app/frontend/src/evidence-workflow.ts` | Group-specific versions, owner clarification, unresolved concerns and reviewer resolution. |
| `app/frontend/src/collaboration.ts`, `Collaboration.tsx` | Fictional actors, owned/date-bound actions, progress, reevaluation links and CFO closure. |
| `app/frontend/src/Reports.tsx` | Explicit department/portfolio scope, report/print output, human review and historical-mode disclosure. |
| `app/frontend/src/state.ts` | Local persistence/recovery, evaluation/rule history and audit/handoff export. |
| `app/shared/domain/` | Canonical types, provenance, Decimal calculations, rules, decision plans and synthetic fixtures. |
| `app/shared/contracts/` | Brief types, deterministic financial sections, measurement-plan contract and local guidance. |
| `app/frontend/src/api/brief.ts` | Client requests, response matching/cancellation and fallback. |
| `app/backend/src/` | Source recalculation, synthetic allowlist, model adapter, validation, retry/timeout and cache. |
| `app/frontend/src/styles/`, `display.tsx` | Visual layer: design tokens, bundled typefaces, component and view styles, display-only figure helpers. See [visual design](visual-design.md). |
| `app/config/` | Vite, TypeScript and lint configuration. |

Formula version remains **productivity-v2.2**. Current policy engine is **policy-v2.4-independent-adoption**. The new plan prompt/schema is **cfo-brief-v3.3-provider-shape-procedure**. Older reports without saved plans stay readable and are identified as earlier output; generating a current brief creates a new plan.

## Actors, scope and evidence review

Clarity is the product; the selected company is its workspace. The account menu changes the actor recorded in local work:

| Fictional persona | Responsibility |
|---|---|
| Alex Morgan / CFO | Coordinate decisions and record final action closure. |
| Jamie Chen / Finance | Review fees, allocation and valuation; review submitted time evidence. |
| Sam Taylor / Operations | Supply execution/review/correction evidence and perform collection work. |
| Priya Shah / Quality | Supply/review independent QA definitions, samples and limits. |

Role lenses change presentation of the same facts; persona switching changes the recorded actor. These local checks are not real authentication, production RBAC, tenant isolation or cloud collaboration.

All departments remains company scope. Portfolio reports save their department evaluation references and company context. Department selection is explicit. Missing records, incomplete financial inputs or unconfirmed allocations keep scope Partial. Known AI spend can cover more records than the financially complete subset; the UI explains these denominators. Subset ROI is not a complete company verdict.

Time, Quality and Finance are separate review groups. Their fingerprints follow group-specific values/sources and applicable policy. Unrelated edits do not falsely invalidate unchanged evidence. A request for evidence leaves an open concern across later edits. The owner submits clarification covering the open concerns for that group/version; its designated reviewer then confirms. Another group's review cannot resolve it. Notes, actors, time and history stay visible. Confirmation does not make estimates observed or certify an audit.

Actions hold owner, review date, evidence requirement, return condition, original assessment, linked reevaluations and history. Owners mark Ready for review. Closure needs the CFO demo persona, a note and the latest linked **current** evaluation for the same company/pilot/month. It binds the reviewed assessment; it does not change finance or QA. Later changes leave the historical closure intact and require reopening, a current link and new review. Closing a completed investigation may retain a negative result or QA warning if the decision note explains that outcome.

## Business data intake

Forms establish company/department/tool relationships before a business CSV or blank monthly review. JSON is advanced interchange, not a prerequisite. A new company does not inherit Northwind baseline, QA, policy or sources. Saved company workspaces are separate local contexts.

Business mapping normalises names/punctuation and includes the 22-header example. Suggestions are editable, not automatic confidence or unit conversion. GBP/month, hours/month, minutes per distinct correction task and percentage points remain explicit. Unsupported dollar/week columns are not silently converted. Booleans and null are parsed deliberately.

Preview retains raw/draft input and field/row issues. Invalid rows need correction or explicit isolation; partial import is declared. Blank means Unknown and explicit 0 means known zero. Source, comparison and policy confirmations do not manufacture missing measurements.

Execution savings must be gross execution-stage hours. Known end-to-end/net headers cannot be imported as execution savings and then have review/rework deducted again. Confirmation records that stages and fees do not overlap. Shared invoices are not automatically inferred/deduplicated by tool or source name. Unconfirmed allocation prevents a complete company conclusion. Idle subscription allocation is already in subscription cost and is not guaranteed cash recovery.

Setup/training is the amount **allocated to this month**, not the original one-off total. The user supplies the basis; the app does not decide accounting periods. Cash recovery, unpriced quality losses, revenue and payback are not invented from labour valuation.

Missing measurement, missing source and missing policy are different. Known spend/adoption can remain useful while N/ROI is Unknown. QA cannot be Within limits without applicable definitions/comparability/sample/policy. Plans request specific evidence and separately ask Finance/Quality to agree unconfigured policy rather than importing demo defaults.

## Financial and interpretation contract

~~~text
A = subscription + api + other_ai + setup_training_allocated
H = S − R − W
B = [max(S,0) + max(−R,0) + max(−W,0)] × L
C_labour = [max(−S,0) + max(R,0) + max(W,0)] × L
C = A + C_labour
N = B − C = H×L − A
Estimated Productivity ROI = 100×N/C, only when C>0
~~~

S is baseline minus current execution; R/W are current minus baseline review/rework. Signed improvements are benefits. A single calculation layer also supplies the explanation bridge; monetary zero is normalised. Thresholds use calculation precision, not display rounding.

| Synthetic November 2026 fixture | Outputs |
|---|---|
| Support | Raw W Unknown. 20/35/50 minutes gives N £950/£200/−£550. Base C £2,800 / ROI 7.14%, scenario W 38.33 h. Break-even 39 min; QA 4%→10% / +6pp remains Warning. |
| Engineering | Adoption 90%, B £4,350 / C £7,000 / N −£2,650 / ROI −37.86%, H −33 h; cost per positive net hour unavailable; QA Warning. |
| Sales | Adoption 6.67%, B £300 / C £1,917 / N −£1,617 / ROI −84.35%. Idle allocation £1,789.20 is not added again or called recovered cash. |
| Company at Support 35 | B £7,650 / C £11,717 / N −£4,067 / ROI −34.71%; scenario-based, compatible-period weighted totals. |

Demo limits are current errors ≤ 8%, deterioration ≤ 5pp, at least 100 checked tasks/group, critical ≤ 0 and adoption ≥ 10%. These are editable example policy, not industry standards. Known critical breaches warn immediately; missing evidence cannot pass. Positive finance does not clear QA. Confirmed positive value plus QA pass but low adoption calls for **Investigate demand**, not a financial-gap claim or automatic reduction.

Unknown has null plus a reason. Zero denominator, nonpositive net hours, insufficient samples and unsupported policy units have explicit behavior. Without W or an approved range, known spend/adoption and supported break-even thresholds remain visible while complete N/ROI stays Unknown. Reopened events, correction counts and QA errors use different definitions; calendar duration is not hands-on labour. No statistical confidence, causal effect or unsupported payback is generated.

## Practical plan and provider trust boundary

The financial brief retains three deterministic English sections bounded to 200 words. A separate practical plan is bound to that evaluation. Current schema is **cfo-brief-v3.3-provider-shape-procedure**.

Code chooses step/method identity, owner role, required fields, references, reason and fixed collection boundaries. Support selects distinct-task correction timing plus independent QA; Engineering uses disjoint stages and QA; Sales uses demand and contract/allocation checks. Missing-source and missing-policy paths remain separate. Names and row order do not choose the plan.

For each step the provider returns raw **model_additions** for collection_method, question, pitfall and reassess_when. The server validates these additions **before composition** for exact method/role/field/reference coverage, safety, useful case-specific wording and required concepts; fixed guidance is not credited toward those checks. Generic filler, quantities, destructive/external instructions or policy-changing claims cannot become acceptable by appending safe code text. Provider additions are bounded to 360 words in total.

Only after that independent validation does code combine the raw additions with immutable **code_guidance** to form the complete plan. Both are saved. The UI separates **Required boundary** and **AI suggestion** at each relevant field; the text export retains the combined instructions and separately attributable AI additions. Offline local guidance has no model contribution and is not labelled AI work.

The model cannot calculate financial facts, infer causes, set policy, choose sample sizes, fill missing values, assert evidence collection, clear warnings or recommend changing budget/access. Validation is a checked boundary, not proof that every remaining sentence is true.

The server recalculates source records/charter before trusting metrics, states or versions. Only completely sourced, allowlisted synthetic aggregates are eligible for the compatible provider. Arbitrary names, source notes, ticket excerpts and clause prose are excluded; imported or locally assumed records remain local. Credentials are server-only.

The provider has a 15-second deadline and at most one validation retry. Failure preserves deterministic facts and useful local guidance with an explicit fallback reason. Validated results cache by complete evaluation/input/config/model/endpoint/prompt identity, up to 100 entries; restart clears cache. Client cancellation/sequence and matching prevent cross-department response replacement. Changed inputs/policy make old reports Stale, disable current review/plan reuse and preserve old citations.

**Use this plan in a follow-up** opens a draft. Assignment, Save, evidence collection and human review remain explicit. Proposed collection work is not new evidence.

## Persistence, print and handoff

State retains localStorage key northwind-impact-v1 for compatibility. It contains active/saved workspaces, intake drafts/mappings, scenarios, immutable evaluations/rules, memos/plans, evidence events, accounting declarations, personas/actions and portfolio reports. Page/period/department are preserved. URL context is local navigation, not a cloud data share.

Invalid saved content pauses automatic saving and offers **Download saved data** before intentional replacement. Navigation/draft editing does not silently overwrite recovery text. Reset restores clean Northwind 35 and clears local imports/reports/actions. Clear-all-workspaces requires confirmation.

Department and portfolio downloads preserve readable scope, figures, limitations and review context. The department handoff includes the plan's method/question/pitfall/return condition. **Activity and handoff records → Export full audit and handoff** includes active/saved workspaces, evaluation/rule history, memos/plans, evidence reviews, accounting confirmation, actions and raw import context. Files are explicit downloads; no email, chat or cloud message is sent.

Printing opens the report-only preview before native printing. A sample [four-page PDF](../demo/assets/support-decision-brief.pdf) and [text handoff](../demo/assets/support-decision-brief.txt) are available as presentation backups.

The UI log is append-only, not tamper-proof storage. Names are demo actor records, not authenticated signatures. Exclude secrets, personal notes and disposable artifacts from public packages.

## Verification and maintenance

Run `npm --prefix app test`, `npm --prefix app run typecheck`, `npm --prefix app run lint` and `npm --prefix app run build` from the repository root.

The team's [data and preparation code](../../data/README.md) are preserved separately and do not feed current fixtures or calculations. The main Lovable project remains owned by the designated teammate; a Git push does not synchronise it automatically. Keys, personal notes, local planning and generated build/test output are excluded from version control.
