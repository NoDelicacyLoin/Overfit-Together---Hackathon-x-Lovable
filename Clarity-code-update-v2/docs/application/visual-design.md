# Clarity visual design

How the interface is styled, and the rules to keep when changing it or when prompting Lovable. The visual layer changes presentation only: figures, wording, policy and tests come from the shared domain and are untouched.

## Idea

Each AI investment is treated as a review file in front of a finance committee: a finding in plain words, a ledger showing where the value goes, conditions checked one by one, and follow-ups with owners. The application chrome stays quiet so the content reads like a well-set working paper.

## Rules

1. **Colour reports state, nothing else.** Green is positive or within limits, amber needs investigation, red is negative or a warning. Everything else is petrol ink on white. Do not use colour to decorate.
2. **A status is a shape, a colour and a label.** Circle (positive), diamond (investigate), triangle (warning or negative), ring (neutral or unknown). The label is always present, so the interface still reads in greyscale and in print.
3. **Three voices of type.** Inter for the interface and figures. Source Serif 4 for what Clarity concludes or writes: findings, decision statements, brief text. Geist Mono for identifiers and formulas.
4. **Figures are set to be compared.** Tabular numerals, right-aligned amounts, a true minus sign, pence set smaller. Totals take the accounting rule: a single line above, a double line below.
5. **The value ledger is the signature.** "Where the value goes" draws every line where it starts and ends on one running total. Solid ink is benefit, hatching is a deduction, and the net is the only bar that takes a state colour. It appears on the department page, in costs and assumptions, and in the brief.
6. **Hairlines, not boxes.** Sections are separated by space and 1px rules. A heavy ink rule sits under a column head or above a total. Shadows are used only for layers above the page (menus, drawer, dialog, toast) and for the brief sheet.
7. **Fewer marks.** No gradients, no decorative icons, no capitals for labels, sentence case throughout.

## Where things live

| Path | Contents |
| --- | --- |
| `app/frontend/src/styles/tokens.css` | Colour, type, radius and shadow tokens |
| `app/frontend/src/styles/fonts.css` | Bundled typefaces (latin subsets from npm, so the app renders the same offline and in print) |
| `app/frontend/src/styles/base.css` | Element defaults and layout helpers |
| `app/frontend/src/styles/shell.css` | Sidebar, top bar, period and scope row, narrow-screen header |
| `app/frontend/src/styles/components.css` | Buttons, fields, status signals, panels, notices, metric tiles, tables |
| `app/frontend/src/styles/review.css` | Investment review, department decision, costs and assumptions |
| `app/frontend/src/styles/brief.css` | Decision briefs, evidence plan, print preview |
| `app/frontend/src/styles/followup.css` | Follow-up composer and follow-up desk |
| `app/frontend/src/styles/data.css` | Data and evidence, company setup, input and charter editors |
| `app/frontend/src/styles/overlays.css` | Evidence drawer, confirmation dialog, toast |
| `app/frontend/src/styles/print.css` | A4 print of a brief |
| `app/frontend/src/display.tsx` | Display-only helpers: the brand mark, `Fig` (minus sign and small pence) and `typo` (prose) |

`styles/index.css` imports the files in order. The earlier `styles.css`, `collaboration.css` and `workspace.css` are replaced by this folder.

## Markup added for the design

All additions are presentational and read existing values; none changes a calculation.

- **Investment review:** column heads on the decision queue; net value in its own column; the row action is a link under the conditions. "Adoption alongside value" now shows seats in use next to time benefit and accounted cost on one scale, so a cost that exceeds its benefit is visible as a hatched red remainder.
- **Value ledger (`MoneyBridge`):** a bar per line, positioned on the running total.
- **Quality gate (`DecisionGates`):** a small meter under each comparison, with the configured limit marked.
- **Scenario slider (`ScenarioExplorer`):** the approved range and the break-even point are marked on the slider's own scale.
- **Evidence plan:** AI suggestions carry the class `plan-suggestion` so they can be set apart from required boundaries.

## Colour tokens

| Token | Value | Use |
| --- | --- | --- |
| `--ink-900` | `#0e2a33` | Text, primary buttons, heavy rules |
| `--ink-700` / `--ink-500` / `--ink-400` | `#2c4651` / `#5a6f79` / `#66797f` | Secondary and tertiary text (all at least 4.5:1 on white) |
| `--line` / `--line-strong` | `#e3e8ea` / `#cbd4d8` | Hairlines, field borders |
| `--canvas` / `--sunken` | `#f6f8f8` / `#eef2f2` | Sidebar and quiet fills |
| `--accent` | `#0f5e66` | Links, focus, selection |
| `--positive` / `--warning` / `--negative` | `#1b6e4f` / `#8a5300` / `#b4232f` | State only |

## Design B: the monitor (kept for comparison)

A second visual language on the same markup, in `app/frontend/src/styles-b/`. It changes no logic and no copy.
Design A remains the default; the team picks one before the final build and the other can be deleted.

- Open the app with `?design=b` to see it (dark). Add `&theme=light` for its light theme. `?design=a` switches back.
  The choice is remembered on the device. Printing always uses design A's print sheet.
- Navigation moves from a sidebar to a bar and a row of tabs, so the page runs wider.
- Content sits in cards on a darker page; depth is lightness, with no gradients or glow.
- One typeface (Geist), heavier and larger for figures. No serif.
- A state that sums up a whole block is a filled chip. States inside a block keep design A's shape, colour and label.
- On the investment review, each decision is a card whose four conditions (finance, quality, adoption, evidence)
  run the full width in the same order, so one column can be read down the queue.
- A generated brief is still a light sheet, in either theme.

Files: `tokens.css` (both palettes), `shell.css` (bar and tabs), `components.css`, `pages.css`.
Every rule is scoped to `html[data-design="b"]` inside `@media screen`.

## Design C: three questions (kept for comparison)

Built after reading how the products closest to this one present their boards. It borrows four ideas and none of
their look: panels headed by the question they answer; one ledger where each department keeps its line; the next
decision named at the top; and the arithmetic shown beside the result with a link to how it is worked out.

- Open the app with `?design=c`. Files are in `app/frontend/src/styles-c/` (`tokens.css`, `board.css`, `fonts.css`).
- It keeps design B's layout and components: `styles-b/shell.css`, `components.css` and `pages.css` apply to both.
- A white page, filled panels without outlines, ink for type and controls, Hanken Grotesk throughout.
- The investment review opens with three panels: what AI cost, what it gave back, whether it is paying back.
  Cost and benefit bars share one scale. This part has its own markup, `AnswerBoard.tsx`, shown only in design C
  (`useDesign()` in `display.tsx` reads which design is on). The per-department chart further down is not shown
  in design C because the panels already carry it.
- Departments have identity colours (three hues away from the state colours, checked for colour-blind separation;
  a fourth department and beyond share a neutral). State colours keep their meaning and always carry a mark and a label.

Designs A and B gained one thing in the markup: under the headline net value on the investment review, portfolio time
benefit and total accounted cost are drawn on one scale, and the two neighbouring tiles carry a one-line basis.

