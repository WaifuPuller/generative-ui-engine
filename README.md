# Generative UI Engine ⚡

**Describe an analytics dashboard in plain English. Get a working one — even if you have no data.**

```
"Set up a dashboard to track my startup's burn rate"
        ↓
   a realistic dataset is designed, classified, and validated
        ↓
   a 5-widget executive dashboard renders from it
        ↓
   "which month had the highest payroll?"  →  2023-12 — 153K
```

![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue.svg?style=flat-square)
![Next.js](https://img.shields.io/badge/Next.js-14.2_App_Router-black.svg?style=flat-square)
![Gemini SDK](https://img.shields.io/badge/@google/genai-2.16-4285F4.svg?style=flat-square)
![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4-38B2AC.svg?style=flat-square)
![Recharts](https://img.shields.io/badge/Recharts-2.12-22C55E.svg?style=flat-square)

---

## The idea in one paragraph

Most "AI builds your UI" tools ask a model to emit React, JSX, or HTML and then run it. That
buys you arbitrary code execution, layout that breaks in ways you cannot predict, and bugs
you cannot unit test.

**Here the model never writes code and never does arithmetic.** It makes *design decisions* —
which widgets, which columns, which aggregation — and emits a strongly-typed JSON
specification. A pre-built, audited React widget library renders that specification, and
ordinary JavaScript computes every number on screen. The AI decides *what*; this codebase
decides *how*, and can prove it.

That single constraint is what makes the whole thing demonstrable live: there is no prompt a
user can write that produces a blank screen, a crash, or a fabricated number.

---

## What it does

### 1. Generates a dashboard from a prompt, with or without data

Upload a CSV and it builds a dashboard over your real numbers. Provide **no file at all** and
the engine designs a realistic dataset for the domain first, then dashboards it. The
synthesized data is serialized to CSV and fed through the *same* analyzer, validator, and
renderer as an uploaded file — there is no second, less-tested code path.

Explicit requirements in the prompt win over the engine's defaults:

> *"Track my startup burn rate with 12 rows and columns Month, Salaries, Rent, CloudSpend, Department"*

produces exactly those five columns and exactly twelve rows.

### 2. Answers questions about the data — without doing the maths

Ask *"which month had the highest payroll?"* and the model returns only a **query plan**
(`sum(Payroll) grouped by Month sorted desc`). That plan is validated against the real schema
and executed by [`lib/query-executor.ts`](lib/query-executor.ts) over the actual rows.

The response schema has no field capable of carrying an answer, so a hallucinated figure is
not merely discouraged — it is unrepresentable. Every result is displayed next to the plan
that produced it, so any number on screen can be checked.

If the dataset genuinely cannot answer the question, it says so instead of substituting a
column that happens to be numeric.

### 3. Survives its own dependencies failing

Gemini's free tier allows 20 requests per day *per model*. The engine walks an ordered chain
of models, moving on when one returns quota-exhausted, retired, or overloaded — so a demo
does not silently degrade halfway through.

---

## Reliability: four layers, in order

Each layer catches what the one before it cannot. This is the part worth understanding.

```mermaid
flowchart LR
    A[Model output] --> B[1. Response schema]
    B --> C[2. Deterministic normalizer]
    C --> D[3. Pure validator]
    D -->|valid| G[Render]
    D -->|invalid| E[4a. Structured retry]
    E --> C2[normalize + validate]
    C2 -->|valid| G
    C2 -->|invalid| F[4b. Deterministic fallback]
    F --> G
```

**1. Response schema** — Gemini is constrained at the API boundary, so output is always
well-formed JSON of the right shape. It cannot invent a widget type or an aggregation outside
the fixed vocabulary. It *can* still hallucinate a column name, so this is necessary and not
sufficient.

**2. Deterministic normalizer** — repairs mistakes that have exactly one sensible fix, in
code, before validation. A card titled *"Average Monthly Net Burn"* declaring `aggregation:
"sum"` is not an open design question; the intent is stated in the title. Column names are
also resolved to the dataset's exact casing here, because `"revenue"` passing validation and
then rendering as an empty chart is the worst class of bug — nothing reports it.

**3. Pure validator** — [`lib/server/validator.ts`](lib/server/validator.ts) is a pure
function of `(spec, analysis)`. No API calls, no mutation, no fallback generation. It
enforces the 1–5 widget bound, the fixed vocabulary, required fields, column existence, and
type compatibility, returning structured error codes with widget indices.

**4. Retry, then fallback** — validation errors are fed back to the model as *specific*
corrections ("Widget #2 references unknown column 'NPS'"), which fixes most cases in one
attempt. If it fails twice, a rule-based engine synthesizes a guaranteed-valid dashboard from
dataset heuristics. The user never sees a blank screen.

The query feature deliberately has **no fallback**. There is no honest way to guess what an
unparseable question meant, and a plausible invented calculation is exactly the failure this
design exists to prevent — so it reports that it could not interpret the question.

---

## Architecture

```mermaid
flowchart TD
    subgraph Client ["Client (Next.js App Router)"]
        P[Prompt Studio] --> API
        U[CSV Upload / Fixtures] --> AN[CSV Analyzer]
        AN --> SV[Schema Viewer]
        Q[Query Panel] -->|question| QAPI
        QAPI -->|validated plan| QE[Query Executor<br/>arithmetic runs here]
        R[Dashboard Renderer] --> W[Fixed 5-Widget Library]
        W --> AG[lib/aggregations.ts]
    end

    subgraph Server ["Server"]
        API["/api/generate-dashboard"] --> PB[Prompt Builder]
        PB --> GEM[Gemini + response_schema]
        GEM --> NORM[Spec Normalizer]
        NORM --> VAL{Validator}
        VAL -->|valid| SPEC[DashboardSpec]
        VAL -->|invalid| RETRY[Structured Retry]
        RETRY --> GEM
        VAL -->|invalid twice| FB[Deterministic Fallback]
        FB --> SPEC

        SYN["/api/synthesize-dataset"] --> GEM2[Gemini]
        GEM2 --> DVAL{Dataset Validator}
        DVAL -->|valid| CSV[CSV text]
        DVAL -->|invalid twice| DFB[Deterministic Dataset]
        DFB --> CSV

        QAPI["/api/query-data"] --> QVAL{Query Validator}
    end

    P -->|no file?| SYN
    CSV --> AN
    SPEC --> R
```

Note the shape: **synthesized data re-enters through the CSV analyzer**, so one pipeline
serves both paths.

---

## Project structure

```
├── app/
│   ├── api/
│   │   ├── generate-dashboard/   # Gemini → normalize → validate → retry → fallback
│   │   ├── synthesize-dataset/   # invents a dataset when no file is provided
│   │   └── query-data/           # question → validated query plan (no answer)
│   ├── globals.css · layout.tsx · page.tsx
├── components/
│   ├── CsvUploader.tsx           # upload, fixtures, provenance label, CSV download
│   ├── DatasetSchemaViewer.tsx   # colour-coded column classification
│   ├── QueryPanel.tsx            # ask questions; shows answer + the plan behind it
│   ├── PromptInput.tsx · PipelineStatusIndicator.tsx · DashboardRenderer.tsx
│   └── widgets/                  # the fixed vocabulary: line, bar, pie, metric, table
├── lib/
│   ├── csv-analyzer.ts           # parse + classify date / numeric / categorical
│   ├── csv-serializer.ts         # synthesized dataset → RFC 4180 CSV
│   ├── aggregations.ts           # all dashboard arithmetic
│   ├── query-executor.ts         # all query arithmetic
│   ├── request-spec.ts           # parses explicit user requirements from the prompt
│   ├── prompt-builder.ts         # every prompt in the system
│   ├── gemini-schema.ts · synthesis-schema.ts · query-schema.ts
│   ├── types.ts · column-utils.ts
│   └── server/
│       ├── validator.ts          # pure dashboard validation
│       ├── spec-normalizer.ts    # deterministic pre-validation repair
│       ├── dataset-validator.ts · dataset-fallback.ts
│       ├── query-validator.ts · query-normalizer.ts
│       ├── fallback.ts           # rule-based dashboard generator
│       └── gemini-client.ts      # model chain + automatic failover
├── public/fixtures/              # three sample CSVs
├── scripts/                      # test suites (see below)
└── docs/
    ├── technical-implementation-guide.md
    └── demo-script.md
```

---

## Quickstart

**Prerequisites:** Node 18.17+ (20+ recommended), and a [Google AI Studio](https://aistudio.google.com/) API key.

```bash
git clone https://github.com/WaifuPuller/generative-ui-engine.git
cd generative-ui-engine
npm install
cp .env.example .env.local
```

Add your key to `.env.local`:

```env
GEMINI_API_KEY=your_key_here
```

Then:

```bash
npm run dev
```

Open <http://localhost:3000> and type *"Set up a dashboard to track my startup's burn rate"* —
no file needed.

### Configuring models

Free-tier quota is metered **per project, per model** (20 requests/day). Because each model
carries its own budget, listing several multiplies your headroom and lets the app fail over
automatically:

```env
GEMINI_MODELS=gemini-3.5-flash,gemini-flash-latest,gemini-3-flash-preview
```

To see which models your key can currently reach — and get a ready-to-paste chain:

```bash
npm run verify:model
```

This matters more than it looks. A model that is out of quota fails *silently*: the route
catches the error and serves a deterministic fallback with HTTP 200, so a broken
configuration looks exactly like a working app until you notice every dashboard is heuristic.

---

## Testing

```bash
npm run test:unit      # 193 assertions, no API key or network required
npm run build          # production build + full type check
```

| Suite | Covers |
|---|---|
| `test-aggregations` | arithmetic, currency/percent parsing, chronological ordering |
| `test-analyzer` | column classification across all three fixtures |
| `test-validator-and-fallback` | 25 assertions — structure, bounds, vocabulary, crash safety |
| `test-normalizer` | 38 — aggregation realignment, de-duplication, column casing |
| `test-synthesis` | 55 — dataset generation, user specs, CSV round-trip, full no-file pipeline |
| `test-query` | 54 — query validation, execution, filters, group-by recovery |
| `test-failover` | 21 — chain resolution and per-status failover |

Query and aggregation results are checked against **independently computed expectations**, not
against whatever the implementation happens to return.

Live suites (these consume API quota):

```bash
npm run test:live      # prompt → dataset → dashboard, against the real model
npx tsx scripts/test-live-query.ts
npx tsx scripts/test-live-spec.ts
```

---

## Known limitations

Current constraints of the implementation, stated plainly:

1. **CSV only.** No SQL, Excel, Parquet, or JSON sources.
2. **One dataset at a time.** No joins or multi-source blending.
3. **In-browser processing.** Parsing, aggregation, and rendering happen client-side; very
   large files (50 MB / 100k rows) will strain the browser.
4. **Five widget types.** No scatter, heatmap, or geospatial visualisations.
5. **1–5 widgets per dashboard.** Prevents crowding and guarantees responsive layout, but
   rules out dense monitoring views.
6. **Single-series charts.** One numeric y-axis against one x-axis; no multi-line overlays or
   stacked bars.
7. **One retry.** Bounded to keep latency and token cost predictable.
8. **Generated datasets are capped at 200 rows.** Beyond that, synthesis latency becomes a
   demo risk and no widget in the vocabulary reads better.
9. **Stateless.** No accounts, persistence, or saved dashboards; refreshing resets everything.
10. **Dashboards are generated, not edited.** Conversational refinement of an existing
    dashboard is not implemented; the query panel is the interactive surface.

---

## Roadmap

- [ ] Conversational refinement — *"add churn"*, *"make it monthly"* — as a validated patch to the existing spec
- [ ] Multi-series charts and comparative overlays
- [ ] Client-side interactive filtering that re-aggregates in place
- [ ] Export to PDF / PNG
- [ ] SQL and warehouse connectors
- [ ] Streaming synthesis for progressive rendering

---

## License

MIT.
