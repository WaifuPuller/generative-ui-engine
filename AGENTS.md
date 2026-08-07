# AGENTS.md — AI Assistant & Contributor Architectural Guide

> **Audience**: AI coding assistants and human engineers.
> **Purpose**: enough architectural context to make a correct change without reading the whole repo.

---

## 1. What this project is

**Generative UI Engine** turns a natural-language request into a working analytics dashboard,
with or without an uploaded dataset.

The governing constraint, from which everything else follows:

> **The model makes design decisions. It never writes code and never does arithmetic.**

Gemini emits strongly-typed JSON specifications — which widgets, which columns, which
aggregation. Pre-built React components render those specifications, and ordinary JavaScript
computes every number displayed. No `eval`, no runtime JSX, no injected HTML, and no figure
that came out of a language model.

This is not stylistic preference. It is what makes the system demonstrable live: there is no
user input that yields arbitrary code execution, a blank screen, or a fabricated number.

---

## 2. Core invariants

Preserve these during ordinary development.

1. **No code generation or execution.** Never introduce `eval`, runtime AST compilation,
   dynamic JSX evaluation, or unsanitised HTML injection. Never ask a model for TS/JSX/HTML.
2. **Fixed widget vocabulary.** Exactly five: `metric_card`, `line_chart`, `bar_chart`,
   `pie_chart`, `data_table`.
3. **1–5 widgets per dashboard.** Zero or more than five is rejected.
4. **Validators are pure.** `validateDashboardSpec`, `validateSyntheticDataset`, and
   `validateQuerySpec` take input and return `{ valid, errors }`. No API calls, no mutation,
   no side effects, no fallback generation.
5. **Repair happens before validation, never after.** Deterministic normalizers may rewrite a
   spec *on its way in*; nothing modifies a spec after it has been validated. What the
   validator approved is exactly what renders. (See §4 — this replaces an earlier, blunter
   "never mutate specs" rule that the normalizers would otherwise contradict.)
6. **One retry, then deterministic fallback.** At most one self-correction attempt before the
   rule-based engine takes over. The user never sees a blank or broken screen.
7. **Answers are computed, never quoted.** Query results come from `lib/query-executor.ts`
   running over real rows. The query response schema has no field able to carry an answer, so
   this is enforced structurally rather than by instruction.
8. **The renderer is read-only.** `DashboardRenderer` and all widgets are pure presentation.
9. **Semantic consistency.** Rate/percentage/ratio columns use `avg`; a title beginning
   "Average" must not carry `aggregation: "sum"`.

### Architectural evolution

These describe the current design and should hold through bug fixes, refactors, and
incremental features. They are **not** meant to freeze the architecture. If the user asks for
a significant new direction, explain why the architecture should evolve, describe the change
and its impact, preserve the principles that still earn their place, and distinguish clearly
between extending this MVP and starting a new major version.

---

## 3. The three pipelines

### A. Dashboard generation — `/api/generate-dashboard`

```mermaid
flowchart TD
    A[prompt + CSVAnalysisResult] --> B[buildSystemPrompt]
    B --> C[Gemini + dashboardResponseSchema]
    C --> D[normalizeDashboardSpec]
    D --> E{validateDashboardSpec}
    E -->|valid| F[return source: gemini]
    E -->|invalid| G[buildRetryPrompt with error codes]
    G --> H[Gemini retry]
    H --> I[normalize + validate]
    I -->|valid| J[return source: retry]
    I -->|invalid| K[generateDeterministicFallback]
    K --> L[return source: fallback]
```

### B. Dataset synthesis — `/api/synthesize-dataset`

Runs first when the user supplied no file. Gemini invents columns plus a **positional string
matrix** (a response schema cannot express objects with dataset-dependent keys). The server
serializes that to CSV and re-analyses it, so column types are always derived by
`parseAndAnalyzeCSV` rather than trusted from the model. Same generate → validate → retry →
deterministic-fallback shape as above.

The output is CSV text, which means **synthesized data re-enters the normal pipeline** and no
downstream code knows or cares where it came from.

### C. Natural-language query — `/api/query-data`

```mermaid
flowchart TD
    A[question + analysis] --> B[buildQueryPrompt]
    B --> C[Gemini + querySpecSchema]
    C --> D{answerable == false?}
    D -->|yes| E[refuse, explain what is missing]
    D -->|no| F[normalizeQuerySpec]
    F --> G{validateQuerySpec}
    G -->|valid| H[return plan only]
    G -->|invalid| I[one structured retry]
    I -->|still invalid| J[report: could not interpret]
    H --> K[executeQuery runs client-side over real rows]
```

**This route returns no numbers.** It has deliberately no deterministic fallback: guessing at
an unparseable question would manufacture exactly the confident-wrong-answer the design
exists to prevent.

---

## 4. Why normalizers exist

Model mistakes fall into two classes, and conflating them wastes retries and degrades demos.

**Genuine design errors** — a hallucinated column, a categorical column on a numeric axis.
Only the model can resolve these, so they go through the retry loop.

**Mechanically unambiguous contradictions** — exactly one sensible repair exists. These are
fixed in code, before validation:

| Normalizer | Repairs |
|---|---|
| `spec-normalizer.ts` | Title/aggregation contradictions (*"Average …"* + `sum`); duplicate widgets; column names resolved to exact dataset casing |
| `query-normalizer.ts` | A `scope: "per_group"` query missing its `groupBy`, when the user named a real column in their question |

Each was added in response to an **observed live failure**, not speculatively. The
title/aggregation case caused the headline demo to fall back to a heuristic dashboard twice
in a row; prompt hardening alone did not fix it. The casing case passed validation and then
rendered empty charts, reporting nothing.

Rules for adding a normalizer: the repair must be deterministic, must have exactly one
defensible outcome, must run **before** validation, and must be logged so it is auditable.
Anything requiring judgement belongs in the retry loop instead.

---

## 5. Repository structure

```
├── app/
│   ├── api/generate-dashboard/route.ts   # orchestration only, no domain logic
│   ├── api/synthesize-dataset/route.ts
│   ├── api/query-data/route.ts
│   ├── globals.css · layout.tsx · page.tsx
├── components/
│   ├── CsvUploader.tsx                   # upload, fixtures, provenance label, download
│   ├── DashboardRenderer.tsx             # spec → widgets, read-only
│   ├── DatasetSchemaViewer.tsx
│   ├── PipelineStatusIndicator.tsx
│   ├── PromptInput.tsx
│   ├── QueryPanel.tsx                    # question UI; renders answer + the plan
│   └── widgets/
│       ├── BarChartWidget.tsx · LineChartWidget.tsx · PieChartWidget.tsx
│       ├── MetricCardWidget.tsx · DataTableWidget.tsx
│       └── WidgetCard.tsx                # shared shell + reasoning caption
├── lib/
│   ├── aggregations.ts                   # dashboard arithmetic + chronological ordering
│   ├── query-executor.ts                 # query arithmetic
│   ├── csv-analyzer.ts · csv-serializer.ts · column-utils.ts
│   ├── prompt-builder.ts                 # every prompt in the system
│   ├── gemini-schema.ts · synthesis-schema.ts · query-schema.ts
│   ├── request-spec.ts                   # explicit user requirements from the prompt
│   ├── types.ts
│   └── server/
│       ├── validator.ts · spec-normalizer.ts · fallback.ts
│       ├── dataset-validator.ts · dataset-fallback.ts
│       ├── query-validator.ts · query-normalizer.ts
│       └── gemini-client.ts              # model chain + failover
├── public/fixtures/                      # sales_trends · saas_metrics · ecommerce_orders
├── scripts/                              # test suites
└── docs/
    ├── technical-implementation-guide.md # phase-by-phase engineering record
    └── demo-script.md                    # presentation runbook
```

---

## 6. Key module relationships

| From | To | Why |
|---|---|---|
| `app/page.tsx` | `/api/synthesize-dataset` | Only when no dataset is loaded |
| `app/page.tsx` | `/api/generate-dashboard` | Sends prompt + analysis + CSV |
| `QueryPanel` | `/api/query-data` → `query-executor` | Model plans; the panel executes locally |
| all three routes | `server/gemini-client` | Shared model chain and failover |
| routes | `prompt-builder` | No prompt text lives in a route |
| routes | normalizer → validator | Always in that order |
| widgets | `lib/aggregations` | All displayed numbers |

---

## 7. Extension guides

### Adding a widget type (e.g. `scatter_plot`)

1. `lib/types.ts` — add to `WidgetType`, define its spec interface, add to the `WidgetSpec` union.
2. `lib/gemini-schema.ts` — extend the `type` enum and any new properties.
3. `lib/prompt-builder.ts` — document its purpose and required fields in `buildSystemPrompt`.
4. `lib/server/validator.ts` — add to `VALID_WIDGET_TYPES` and add a `case` verifying fields,
   column existence, and type compatibility.
5. `components/widgets/ScatterPlotWidget.tsx` — self-contained, with an empty state.
6. `components/DashboardRenderer.tsx` — add the `case`.
7. Consider `lib/server/fallback.ts` and add tests to `scripts/test-validator-and-fallback.ts`.

### Adding an aggregation (e.g. `median`)

1. `lib/types.ts` — add to `MetricAggregation`.
2. `lib/aggregations.ts` and `lib/query-executor.ts` — implement it in **both**.
3. `lib/server/validator.ts` and `lib/server/query-validator.ts` — add to the valid lists.
4. `lib/gemini-schema.ts` and `lib/query-schema.ts` — extend both enums.
5. `lib/server/spec-normalizer.ts` — add a title hint if the word implies it.
6. Tests in `scripts/test-aggregations.ts` and `scripts/test-query.ts`.

### Working on model configuration

Resolve the model chain via `getModelChain()` / `getPrimaryModel()` — **never** capture it in a
module-level constant. ES imports are hoisted above calls like `loadEnvConfig()`, so a
constant reads `process.env` before `.env.local` has loaded and silently ignores the override.
That bug existed and was invisible: setting `GEMINI_MODEL` appeared to work while changing
nothing.

---

## 8. Testing

```bash
npm run test:unit        # 193 assertions, offline
npm run build            # production build + type check
npm run verify:model     # which models the key can currently reach
npm run test:live        # live: prompt → dataset → dashboard (uses quota)
```

Any change should keep `npm run test:unit` and `npm run build` green.

**Testing conventions worth preserving:**

- Assert against **independently computed expectations**, not against what the implementation
  returns. The query suite recomputes totals from the fixture directly.
- Test what must *not* happen, not only what must. The normalizer suites assert the cases
  where nothing should be rewritten — that is where over-eager repair would hide.
- Offline suites must not require an API key. Live behaviour belongs in `test-live-*`.

---

## 9. Practical notes

- **Failures are silent by design.** Every route catches model errors and returns HTTP 200
  with a deterministic fallback. A wrong model id, an exhausted quota, or a dead network all
  look like a working app. When something seems off, check `source` in the response and the
  server logs before assuming the code is wrong.
- **Free-tier quota is 20 requests/day per model.** One full demo run costs about four.
- **`.env.local` is gitignored** and holds the key. Never read, print, or commit it.

---

## 10. References

- [README.md](README.md) — overview, quickstart, reliability model
- [docs/technical-implementation-guide.md](docs/technical-implementation-guide.md) — phase-by-phase record
- [docs/demo-script.md](docs/demo-script.md) — presentation runbook
