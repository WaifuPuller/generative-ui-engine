# AGENTS.md — AI Assistant & Contributor Architectural Guide

> **Target Audience**: AI Coding Assistants (ChatGPT, Claude, Gemini, Cursor, Copilot, Antigravity) and Human Software Engineers.  
> **Purpose**: Provides immediate, holistic context on the architecture, strict design invariants, pipeline flow, and extension patterns without requiring a complete repository scan.

---

## 1. Project Overview

**Generative UI Engine** is an enterprise-grade AI-powered dashboard generator that transforms tabular datasets (CSV files) and natural-language prompts into rich, interactive analytical dashboards.

* **Core Goal**: Bridge raw business data and executive visual dashboards instantly using LLM reasoning.
* **The Zero-Runtime-Code-Generation Philosophy**: Traditional AI UI generators often ask LLMs to emit executable React, JSX, or HTML/JavaScript snippets (`eval()`, dynamic `dangerouslySetInnerHTML`, or runtime transpilation). This introduces massive security risks (XSS, arbitrary code execution), unpredictable layout breaks, hydration mismatches, and untestable runtime failures.
* **Declarative Specification Paradigm**: In this engine, Gemini **never** emits executable code. Gemini acts solely as a **deterministic visual planner**, producing a strongly-typed JSON specification called `DashboardSpec`. The client-side application then renders this specification using a pre-compiled, audited, and responsive React widget library.

---

## 2. Core Architectural Philosophy & Invariants

All contributors and AI assistants must uphold these core principles:

1. **Zero Runtime Code Execution**: Never introduce `eval()`, runtime AST compilation, dynamic JSX evaluation, or un-sanitized HTML injection.
2. **Fixed Widget Vocabulary**: The visual system supports exactly five pre-compiled, highly-optimized widget types:
   * `metric_card`
   * `line_chart`
   * `bar_chart`
   * `pie_chart`
   * `data_table`
3. **Strict Bounds (1–5 Widgets)**: Every generated dashboard must contain between **1 and 5 widgets**. Dashboards with 0 or >5 widgets are rejected by the validator.
4. **Pure Validation Layer**: The Schema Validator (`lib/server/validator.ts`) is a pure function. It accepts `(spec, analysis)` and returns `{ valid: boolean, errors: ValidationError[] }`. It performs **zero** side effects, **no** API calls, **no** mutations, and **no** automatic fallback generation.
5. **Deterministic Fallback Engine**: If Gemini is unreachable, rate-limited (HTTP 429), or fails validation after retry, the server automatically produces a mathematically sound, 5-widget specification based on deterministic dataset heuristics. The user **never** encounters a blank or broken screen.
6. **Thin API Orchestration**: The API route (`app/api/generate-dashboard/route.ts`) is strictly an orchestration coordinator. It does not contain domain business logic, prompt templates, or validation algorithms.
7. **Read-Only Dashboard Renderer**: `components/DashboardRenderer.tsx` and all widget components are pure presentation layers. They never mutate, alter, or inject properties into the `DashboardSpec`.
8. **Mathematical & Semantic Consistency**: Rate, percentage, and ratio columns (e.g. `ChurnRate`, `Discount`, `Margin`) must use `avg` aggregation and matching titles (e.g., *"Average Customer Churn Rate"*). Summing rate metrics across rows is mathematically invalid.

---

## 3. End-to-End Pipeline

```mermaid
flowchart TD
    A[User CSV Upload] --> B[CSV Analyzer\nlib/csv-analyzer.ts]
    B --> C[Column Utilities & Metadata\nlib/column-utils.ts]
    C --> D[Prompt Builder\nlib/prompt-builder.ts]
    D --> E[Gemini Response Schema\nlib/gemini-schema.ts]
    E --> F[Gemini 1.5/2.0 API Call\nai.models.generateContent]
    F --> G{Schema Validator\nlib/server/validator.ts}
    G -- Valid (0 Errors) --> K[Return DashboardSpec]
    G -- Invalid (Errors Found) --> H[Retry Prompt Builder\nlib/prompt-builder.ts]
    H --> I[Gemini Single Retry Call]
    I --> J{Re-Validation}
    J -- Valid --> K
    J -- Invalid / API Error --> L[Deterministic Fallback\nlib/server/fallback.ts]
    L --> K
    K --> M[DashboardRenderer\ncomponents/DashboardRenderer.tsx]
    M --> N[Fixed Widget Library\ncomponents/widgets/*]
    N --> O[Interactive User Dashboard]
```

### Stage Responsibilities

1. **CSV Analyzer** (`lib/csv-analyzer.ts`): Parses CSV via PapaParse, computes summary metrics, infers data types (`numeric`, `date`, `categorical`), detects temporal ordering, and extracts row samples.
2. **Column Utilities** (`lib/column-utils.ts`): Case-insensitive column resolution, type checkers, and semantic column role finders.
3. **Prompt Builder** (`lib/prompt-builder.ts`): Builds comprehensive, hardened system prompts injecting dataset summaries, column metadata, widget vocabularies, and rate aggregation rules. Also formats structured retry prompts on validation failure.
4. **Gemini Schema** (`lib/gemini-schema.ts`): Defines the OpenAPI-compatible JSON Schema enforcing structured output directly at the Gemini API level.
5. **Schema Validator** (`lib/server/validator.ts`): Evaluates root structure, widget count (1–5), column existence against parsed dataset, column data type compatibility, aggregation enums, and title-aggregation semantic consistency.
6. **Fallback Engine** (`lib/server/fallback.ts`): Deterministic rules engine generating a guaranteed-valid, 5-widget dashboard when external AI services fail.
7. **Dashboard Renderer** (`components/DashboardRenderer.tsx`): Coordinates responsive CSS Grid layout, empty states, and delegates widget rendering.
8. **Aggregation Utilities** (`lib/aggregations.ts`): Pure calculations (`sum`, `avg`, `count`, `max`, `min`), category grouping, frequency distribution, and number formatting.

---

## 4. Repository Structure

```
├── app/                              # Next.js App Router
│   ├── api/generate-dashboard/       # Orchestration endpoint (Gemini -> Validator -> Retry -> Fallback)
│   ├── favicon.ico
│   ├── globals.css                   # Tailwind and custom UI theme tokens
│   ├── layout.tsx                    # Root layout wrapper
│   └── page.tsx                      # Main single-page application UI
│
├── components/                       # React UI Components
│   ├── widgets/                      # Fixed Widget Library
│   │   ├── BarChartWidget.tsx        # Recharts responsive bar chart
│   │   ├── DataTableWidget.tsx       # Paginated, searchable tabular audit view
│   │   ├── LineChartWidget.tsx       # Recharts chronological line/area chart
│   │   ├── MetricCardWidget.tsx      # KPI executive summary card
│   │   └── PieChartWidget.tsx        # Recharts categorical distribution ring
│   ├── DashboardRenderer.tsx         # Pure specification-to-widget orchestrator
│   ├── FileUpload.tsx                # Drag-and-drop CSV uploader
│   ├── PipelineProgress.tsx          # Real-time multi-stage status indicator
│   └── PromptInput.tsx               # Natural language prompt query bar
│
├── docs/                             # In-depth architectural & implementation documentation
│   └── technical-implementation-guide.md
│
├── lib/                              # Shared Core Libraries & Utilities
│   ├── server/                       # Server-Only Modules
│   │   ├── fallback.ts               # Deterministic fallback engine (<= 5 widgets)
│   │   └── validator.ts              # Pure, deterministic Schema Validator
│   ├── aggregations.ts               # Mathematical calculation & grouping engine
│   ├── column-utils.ts               # Case-insensitive column matching & type detection
│   ├── csv-analyzer.ts               # Dataset profiling, type inference & sample extraction
│   ├── gemini-schema.ts              # Structured response schema for Gemini API
│   ├── prompt-builder.ts             # System prompt & structured retry prompt builder
│   └── types.ts                      # Universal TypeScript interfaces & enums
│
├── public/                           # Static Assets & Test Fixtures
│   └── fixtures/                     # Standard CSV benchmark datasets
│       ├── ecommerce_orders.csv
│       ├── saas_metrics.csv
│       └── sales_trends.csv
│
├── scripts/                          # Automated Verification & Regression Test Suites
│   ├── test-aggregations.ts          # Unit tests for mathematical aggregation functions
│   ├── test-analyzer.ts              # Unit tests for CSV analyzer & type inference
│   ├── test-api-route.ts             # API route orchestration & fallback verification
│   ├── test-live-gemini.ts           # Real Gemini API connectivity & structured schema verification
│   ├── test-phase5-scenarios.ts      # Multi-scenario retry loop & fallback test suite
│   ├── test-phase6-e2e.ts            # Complete end-to-end multi-fixture verification
│   ├── test-validator-and-fallback.ts# Validator edge-case & fallback completeness tests
│   └── verify-all-fixtures-qa.ts     # Comprehensive QA & semantic aggregation regression test
│
├── AGENTS.md                         # This file (AI Assistant & Contributor Guide)
├── README.md                         # Public repository overview & quickstart
├── package.json                      # Project dependencies and script shortcuts
└── tsconfig.json                     # TypeScript compiler configuration
```

---

## 5. Important Module Interactions

| From Module | To Module | Purpose / Relationship |
| :--- | :--- | :--- |
| `app/page.tsx` | `lib/csv-analyzer.ts` | Profiles uploaded CSV on client side prior to API dispatch. |
| `app/page.tsx` | `/api/generate-dashboard` | Sends prompt + `CSVAnalysisResult` to obtain validated spec. |
| `app/page.tsx` | `components/DashboardRenderer.tsx`| Passes validated spec and raw data for presentation. |
| `api/generate-dashboard` | `lib/prompt-builder.ts` | Constructs system prompt and structured retry prompts. |
| `api/generate-dashboard` | `lib/server/validator.ts` | Validates Gemini candidate output. |
| `api/generate-dashboard` | `lib/server/fallback.ts` | Fallback safeguard if Gemini fails or exhausts retries. |
| `components/widgets/*` | `lib/aggregations.ts` | Calculates metrics, groups rows, and formats values for display. |

---

## 6. Strict Project Invariants (Must Never Be Broken)

1. **No Code Generation**: Under no circumstances should an LLM prompt request or accept raw TypeScript, JSX, or HTML.
2. **Schema Invariant**: Every widget must have a non-empty `type`, `title`, and `reasoning`.
3. **Column Invariant**: Widgets must reference only valid columns existing in `analysis.columns`.
4. **Widget Count Invariant**: Generated dashboards must contain between **1 and 5 widgets**.
5. **Single Retry Only**: The API route allows at most **one** self-correction retry before falling back to the deterministic fallback engine.
6. **No Client Side Spec Mutations**: `DashboardRenderer` must never modify or inject widgets; what the server validates is what the client renders.
7. **Semantic Aggregation Guard**: Rate and percentage columns must use `avg` aggregation. Titles indicating averages must never use `sum` aggregations.
8. **Architectural Evolution**

The invariants above define the architecture of the current MVP and should be preserved during routine development, bug fixes, refactoring, maintenance, and incremental feature additions.

However, these rules are **not intended to permanently freeze the project's architecture**.

If the user explicitly requests a major redesign, a new product direction, or a significant expansion of capabilities, architectural evolution is appropriate.

In such cases:

- Clearly explain why the existing architecture should evolve.
- Describe the proposed architectural changes and their impact.
- Preserve existing principles where they continue to provide value.
- Prefer deliberate, well-justified evolution over unnecessary rewrites.
- Clearly distinguish between extending the current MVP and creating a new major version of the project.

The objective is to protect the architecture from accidental drift during normal development while allowing intentional evolution when the project's goals change.

---

## 7. Extension Guide

### How to Add a New Widget Type (e.g., `scatter_plot`)

To safely introduce a new widget without breaking existing contracts:

1. **Update Types** (`lib/types.ts`):
   * Add `"scatter_plot"` to `WidgetType`.
   * Define `ScatterPlotWidgetSpec` extending `BaseWidgetSpec` with required fields (e.g., `x_column: string`, `y_column: string`).
   * Add `ScatterPlotWidgetSpec` to the `WidgetSpec` union.
2. **Update Response Schema** (`lib/gemini-schema.ts`):
   * Add `"scatter_plot"` to the `type` enum.
   * Add any specific property requirements under widget properties.
3. **Update Prompt Builder** (`lib/prompt-builder.ts`):
   * Document the new widget's purpose, rules, and required fields in `buildSystemPrompt()`.
4. **Update Schema Validator** (`lib/server/validator.ts`):
   * Add `"scatter_plot"` to `VALID_WIDGET_TYPES`.
   * Add a `case "scatter_plot":` block verifying field presence, column existence, and numeric type checks.
5. **Create UI Component** (`components/widgets/ScatterPlotWidget.tsx`):
   * Create self-contained, responsive card component with empty/error state handling and reasoning tooltip.
6. **Register in Dashboard Renderer** (`components/DashboardRenderer.tsx`):
   * Import and add `case "scatter_plot":` in the widget switch statement.
7. **Update Fallback & Tests**:
   * Add unit tests in `scripts/test-validator-and-fallback.ts` and `scripts/test-phase6-e2e.ts`.

---

### How to Add a New Aggregation Method (e.g., `median`)

1. **Update Types** (`lib/types.ts`): Add `"median"` to `MetricAggregation`.
2. **Update Aggregation Engine** (`lib/aggregations.ts`): Implement `calculateMedian(...)` and add `"median"` handling in `calculateAggregation(...)`.
3. **Update Schema & Validator**:
   * Add `"median"` to `VALID_AGGREGATIONS` in `lib/server/validator.ts`.
   * Add `"median"` to `gemini-schema.ts` enum.
4. **Update Prompt Builder** (`lib/prompt-builder.ts`): Inform Gemini when `median` is preferred.
5. **Add Tests** (`scripts/test-aggregations.ts`): Verify mathematical correctness with even/odd row counts.

---

## 8. Testing & Quality Assurance

All test suites are located in `scripts/` and run using `npx tsx`:

```bash
# 1. Unit Tests: Aggregations and mathematical utilities
npx tsx scripts/test-aggregations.ts

# 2. Unit Tests: CSV profiling and type inference
npx tsx scripts/test-analyzer.ts

# 3. Validation & Fallback Test Suite (21 test cases)
npx tsx scripts/test-validator-and-fallback.ts

# 4. Phase 5 Gemini Scenarios (First-pass, retry, fallback)
npx tsx scripts/test-phase5-scenarios.ts

# 5. Full End-to-End Multi-Dataset Verification (20 assertions)
npx tsx scripts/test-phase6-e2e.ts

# 6. Comprehensive Cross-Fixture QA Regression Suite
npx tsx scripts/verify-all-fixtures-qa.ts

# 7. Production Next.js Type Check & Build
npm run build
```

> **Requirement**: Any PR or architectural change must pass `npm run build` and all scripts in `scripts/` with 100% success rate before merging.

---

## 9. Current Project Status

* **Status**: Production-Ready / MVP Complete (Phases 1 through 6 fully implemented and verified).
* **Build State**: Next.js 14 production build (`npm run build`) passes with zero TypeScript errors or warnings.
* **Reliability Layer**: 100% verified across direct Gemini generation, single structured self-correction retry, and deterministic fallback paths.
* **Semantic Fidelity**: Mathematical consistency guardrails active and verified across all sample fixtures.

---

## 10. Important References

* [README.md](file:///d:/Generative%20UI%20Engine/README.md) — Quickstart, environment setup, and visual demo workflow.
* [docs/technical-implementation-guide.md](file:///d:/Generative%20UI%20Engine/docs/technical-implementation-guide.md) — Comprehensive phase-by-phase engineering ledger documenting every function, trade-off, and verified test result.
