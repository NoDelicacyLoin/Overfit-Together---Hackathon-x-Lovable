# Release validation

Validated on 4 December 2026 for the local hackathon demonstrator. This record covers working software and synthetic scenarios; it is not a production security certification or customer validation.

## Tested application

Reviewed working-tree fingerprint: `018d2586cfb43fd136a79fe4f516f2dac5ac8c9cb3ac9efc436963aa8a8789b9`.

Git-normalised source fingerprint: `d4ae2a606b1664255f2857a8b9ed70217cbff573fa6a2c101bd3dbc2ca0379a2`.

The publication cleanup changes documentation and the locations of historical research and source materials. Git normalises CRLF to LF in `src/InputsEditor.tsx` and `public/templates/metric-records.csv`; these are the only runtime-file byte differences from the reviewed working tree. Application logic, tests, template content, package files and runtime configuration are otherwise identical. Fingerprints include line endings, so a checkout's configured newline policy can change its working-tree hash.

| Check | Result |
| --- | --- |
| Automated suite | 319 tests passed |
| TypeScript, ESLint, build | Passed |
| UX, visual, XAI and business reviews | Passed, with relevant final-source difference checks |
| Fresh holistic review | A new reviewer was created after the focused reviews passed; its findings were fixed and independently rechecked |
| Final fresh safety and compatibility probes | 28 passed; 117 measurement-plan tests passed independently |

Reproduce the engineering checks from the repository root:

```sh
npm ci
npm test
npm run typecheck
npm run lint
npm run build
npx tsx scripts/fingerprint.ts
```

The fingerprint command covers runtime source, tests, scripts, templates and package/configuration files. It writes its local manifest under `.codex/temp/`; generated evidence and machine-specific process logs are not published.

## Exercised behavior

- Support base: net capacity value £200, ROI 7.14%, independent quality Warning. The 20/35/50-minute scenarios yield £950/£200/−£550; financial break-even is 39 minutes per corrected task.
- Engineering: −£2,650 with 90% adoption. Sales: −£1,617 with 6.67% adoption. Portfolio: −£4,067 / £11,717 counted cost = −34.71% ROI.
- New-company business CSV: explicit relationships and sources, usable partial data, invalid-row isolation, missing values retained as Unknown, and no inherited Northwind policies. A net-hours column cannot be remapped to gross execution savings and then have review/rework deducted again.
- Separate evidence disputes, owner clarification and designated review; explicit plan-to-task saving; actor, due date and progress persistence; current-evaluation CFO review before closure.
- Later evidence changes preserve historical closure and restore the task to the active review queue. Homepage, navigation, assigned work and desk counts agree.
- Explicit company/department report scope, financially complete subsets, stale-report protections, browser Back/focus, recovery without overwriting invalid saved data, mobile navigation and actual text/PDF exports.
- Raw AI suggestions are checked before combination with code guidance. Generic suggestions, unsupported numbers, destructive/access instructions, strategic verdicts and negation/coordinator bypasses were tested. Normal collection procedures and legitimate cautions remain usable. This does not prove every possible natural-language error can be detected; proposals remain subject to human review.

## Real provider evidence

A genuine synthetic Support request used prompt `cfo-brief-v3.3-provider-shape-procedure`. It returned HTTP 200, validated model output on the first attempt in 1,984 ms, and a matching repeat returned the same plan from cache. The actual network transaction belongs to earlier source `f00df126d3a7fc7b79e36ff814ddead6de45b92c1303af65b8394a7413ba9ebd`.

After the final guard repairs, the identical saved raw response was independently revalidated under the final source. Its plan, deterministic sections and client snapshot match exactly. No additional paid generation is implied by that offline recheck.

- [Sanitised provider/cache record](evidence/live-provider-check.json)
- [Final-validator compatibility record](evidence/current-validator-check.json)
- [Actual four-page model brief](assets/clarity-demo/support-decision-brief.pdf)
- [Actual text download](assets/clarity-demo/support-decision-brief.txt)

Earlier rejected responses were explicitly shown as fallback and are not counted as successful AI. Complete development logs, review iterations and browser recordings remain local rather than becoming broken links in this repository.

## Scope

The application is a local demonstrator with synthetic data and fictional personas. It has no production authentication, cloud team synchronisation or automatic budget/subscription/access actions. Physical printing, real CFO usability studies, causal impact, payment willingness and investment interest were not verified. These limits are shown in the product and [demo guide](demo-guide.md).
