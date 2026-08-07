# Generative UI Engine ⚡

An enterprise-grade, deterministic AI application that turns raw tabular CSV data into tailored, fully interactive executive dashboards using **Google Gemini 3.5 Structured Outputs**, strict server-side schema validation, automated self-correction retries, and a zero-crash fallback engine.

![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue.svg?style=flat-square)
![Next.js](https://img.shields.io/badge/Next.js-14.2_App_Router-black.svg?style=flat-square)
![Gemini SDK](https://img.shields.io/badge/@google/genai-2.16-4285F4.svg?style=flat-square)
![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4-38B2AC.svg?style=flat-square)
![Recharts](https://img.shields.io/badge/Recharts-2.12-22C55E.svg?style=flat-square)

---

## 🏛️ System Architecture

The engine follows a strict unidirectional data flow designed for maximum reliability and demo stability:

```mermaid
flowchart TD
    subgraph Client ["Client Layer (Next.js App Router)"]
        A[CSV Upload & Drag-Drop] --> B[CSV Analyzer Engine]
        B --> C[Dataset Schema Viewer]
        C --> D[Natural-Language Prompt Studio]
        D -->|POST /api/generate-dashboard| E[API Orchestration Layer]
        K[DashboardRenderer.tsx] -->|Read-Only Render| L[Fixed Widget Library<br/>LineChart | BarChart | PieChart | MetricCard | DataTable]
    end

    subgraph Server ["Server Pipeline (/api/generate-dashboard)"]
        E --> F[Prompt Builder<br/>Schema + Few-Shot + Rules]
        F --> G[Google Gemini 3.5<br/>response_schema Enforcement]
        G --> H{Server Schema Validator<br/>1-5 Widget Limit & Column Fidelity}
        H -->|✓ Valid| J[Return DashboardSpec]
        H -->|✗ Invalid (1st Attempt)| I[Structured Retry Prompt<br/>Error Codes + Widget Indices]
        I --> G
        H -->|✗ Invalid (2nd Attempt)| M[Deterministic Fallback Engine]
        M --> J
    end

    J --> K
```

---

## ✨ Key Features & Design Principles

- **🔒 Strict 5-Widget Fixed Vocabulary**: All dashboard elements map strictly to 5 pre-built, robust React widgets:
  - `line_chart` (Chronological trends over temporal axes)
  - `bar_chart` (Categorical comparisons and numeric distributions)
  - `pie_chart` (Proportional composition of low-cardinality categories)
  - `metric_card` (High-level aggregated business KPIs: `sum`, `avg`, `count`, `max`, `min`)
  - `data_table` (Structured columnar breakdown of multi-field records)
- **🎯 Deterministic Server-Side Validation**: Pure validation module enforcing column existence, data type compatibility, required fields, and the strict **1–5 widget limit**.
- **🔄 Intelligent Single-Retry Self-Correction**: When Gemini produces an invalid specification, specific structured error codes (e.g. `UNKNOWN_COLUMN`, `INVALID_TYPE_FOR_AXIS`) are fed back into Gemini for targeted auto-correction.
- **🛡️ Zero-Crash Deterministic Fallback**: If LLM generation or retries fail (or when offline/out of quota), the deterministic engine synthesizes a valid, rule-based dashboard directly from dataset heuristics.
- **📊 Pure Read-Only Presentation**: The `DashboardRenderer` and individual widgets are completely decoupled from business logic and LLM orchestration.
- **⚡ In-Memory Client Aggregation**: Dataset rows are processed on the fly using standalone math utilities (`lib/aggregations.ts`), ensuring instantaneous chart rendering.

---

## 📁 Project Structure

```
├── app/
│   ├── api/
│   │   └── generate-dashboard/
│   │       └── route.ts          # Server orchestration (Gemini → Validate → Retry → Fallback)
│   ├── favicon.ico
│   ├── globals.css               # Modern dark aesthetics & Tailwind tokens
│   ├── layout.tsx                # App root layout with font configuration
│   └── page.tsx                  # Main interactive application UI & state machine
├── components/
│   ├── CsvUploader.tsx           # Drag-and-drop file ingestion + sample fixture quick-loaders
│   ├── DatasetSchemaViewer.tsx   # Color-coded column type profiler & sample records preview
│   ├── DashboardRenderer.tsx     # Read-only orchestrator with Schema JSON inspector modal
│   ├── PipelineStatusIndicator.tsx # Visual multi-stage execution tracker
│   ├── PromptInput.tsx           # Natural-language prompt textarea & suggestion chips
│   └── widgets/                  # Self-contained, responsive visualization widgets
│       ├── BarChartWidget.tsx
│       ├── DataTableWidget.tsx
│       ├── LineChartWidget.tsx
│       ├── MetricCardWidget.tsx
│       ├── PieChartWidget.tsx
│       └── WidgetCard.tsx        # Standardized container card with reasoning captions
├── lib/
│   ├── aggregations.ts           # Pure math utility for metric aggregation (sum, avg, count, max, min)
│   ├── column-utils.ts           # Shared metadata helpers (existence, type-checks)
│   ├── csv-analyzer.ts           # Dataset profiler (numeric, date, categorical classification)
│   ├── gemini-schema.ts          # Strict Gemini response_schema JSON definition
│   ├── prompt-builder.ts         # Dedicated system & structured retry prompt builder
│   ├── types.ts                  # Core TypeScript domain models & validation interfaces
│   └── server/
│       ├── fallback.ts           # Deterministic rule-based dashboard generator (capped <= 5 widgets)
│       └── validator.ts          # Pure server-side schema validator with structured error codes
├── public/
│   └── fixtures/                 # Static sample CSV test datasets
│       ├── ecommerce_orders.csv  # 15 orders across categories, status, discounts
│       ├── saas_metrics.csv      # 18 monthly SaaS growth records (MRR, churn, signups)
│       └── sales_trends.csv      # 18 financial records (Revenue, profit, expenses)
├── scripts/                      # Automated test suites
│   ├── test-aggregations.ts      # Unit tests for aggregation functions
│   ├── test-analyzer.ts          # Unit tests for CSV analyzer
│   ├── test-api-route.ts         # Mock tests for server API route
│   ├── test-live-gemini.ts       # Live Gemini SDK integration test
│   ├── test-phase5-scenarios.ts  # End-to-end failure/retry/fallback scenario tests
│   ├── test-phase6-e2e.ts        # Multi-dataset & multi-prompt full pipeline verification
│   └── test-validator-and-fallback.ts # Validator & Fallback unit tests
├── .env.example                  # Environment configuration template
├── package.json
└── README.md
```

---

## 🚀 Quickstart & Installation

### Prerequisites

- **Node.js**: `v18.17.0` or higher (Node v20+ recommended)
- **npm** or **yarn** / **pnpm**
- **Google Gemini API Key**: [Get a key from Google AI Studio](https://aistudio.google.com/)

### 1. Clone the Repository

```bash
git clone https://github.com/WaifuPuller/generative-ui-engine.git
cd generative-ui-engine
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env.local` file in the project root:

```bash
cp .env.example .env.local
```

Add your Gemini API Key:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

### 4. Launch the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Automated Testing & Verification

The repository includes comprehensive automated test suites covering all architectural layers:

```bash
# Run all unit tests (Aggregations, CSV Analyzer, Validator & Fallback Engine)
npm run test:unit

# Run full end-to-end multi-dataset verification (Sales, SaaS, E-Commerce)
npm run test:e2e

# Validate production Next.js build and TypeScript types
npm run build
```

---

## 💡 Demo Workflow

1. **Ingest Tabular Data**:
   - Drag and drop any custom `.csv` file into the upload zone, or click one of the quick-loader fixtures:
     - 📈 **Sales Trends** (`sales_trends.csv`)
     - 🚀 **SaaS Metrics** (`saas_metrics.csv`)
     - 🛒 **E-Commerce Orders** (`ecommerce_orders.csv`)
2. **Review Schema Profile**:
   - Inspect detected columns categorized into 📅 *Date*, 🔢 *Numeric*, and 🏷️ *Categorical* types.
   - Click "Preview sample records" to inspect the top raw rows.
3. **Submit Natural-Language Prompt**:
   - Enter your analytics request or click one of the quick suggestions:
     - *"Show executive revenue trends and category performance."*
     - *"Summarize key business KPIs and historical progression."*
     - *"Compare product categories and highlight top volume drivers."*
4. **Interactive Dashboard Synthesis**:
   - Watch the multi-stage tracker progress through Ingestion $\rightarrow$ Gemini Synthesis $\rightarrow$ Validation $\rightarrow$ Assembly.
   - Interact with live charts, hover over tooltips, inspect reasoning captions, or open the **"Inspect Schema JSON"** modal to view the underlying specification.

---

## 🔮 Future Roadmap

- [ ] **Multi-Series Visualizations**: Support multi-line comparisons on a shared temporal axis.
- [ ] **Dynamic Data Filtering**: Interactive range and category filter bars that re-aggregate widgets dynamically on the client.
- [ ] **Export & Share**: Direct export to PDF reports and PNG dashboard snapshots.
- [ ] **Streaming Structured Output**: Real-time token streaming for progressive widget rendering during LLM synthesis.
- [ ] **SQL & Database Connectors**: Direct connectors for PostgreSQL, BigQuery, and Snowflake schemas.

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).
