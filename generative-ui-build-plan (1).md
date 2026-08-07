# Generative UI Engine — Full Build Spec
*(Hand this whole document to your Ai Agent as project context before starting.)*

## Project Summary

**What we're building:** A system where a user uploads a CSV and types a plain-English request (e.g., "track my sales trends"). An LLM analyzes the data and request, and outputs a structured JSON specification describing a dashboard. Our app validates that JSON and renders it using a fixed set of pre-built React chart components.

**What makes this NOT brittle:** The AI never generates or executes code. It only ever picks from a small, fixed menu of widget types and maps them to real column names from the uploaded file. If the AI's output is invalid, we retry once, then fall back to a safe default — the demo can never show a blank/broken screen.

**Framing for judges:** This is a "Generative UI Engine" — dashboards are just its first application. The AI makes design decisions (which widgets, which columns, which chart types); the app decides how to safely render those decisions.

---

## Full Architecture

```
User uploads CSV + types request
            │
            ▼
      CSV Analyzer
(parses file, detects column types:
 numeric / categorical / date)
            │
            ▼
   Prompt Builder
(combines user request + column names
 + detected types into LLM prompt)
            │
            ▼
      LLM Call
(outputs JSON: dashboard title, widgets,
 reasoning per widget)
            │
            ▼
   Schema Validator
(checks structure, widget types, column
 references all exist)
            │
     valid? ──── no ──→ retry once with
      │                 error appended
     yes                     │
      │                 still invalid?
      │                      │
      │                     yes ──→ fallback dashboard
      ▼                                    │
  Dashboard Renderer ◄──────────────────────┘
(fixed React components draw real
 charts from JSON + actual CSV data)
            │
            ▼
   Interactive Dashboard shown to user,
   with a short "why I built it this way"
   explanation panel
```

---

## JSON Schema (final version, with reasoning field)

```json
{
  "title": "Sales Dashboard",
  "widgets": [
    {
      "type": "line_chart",
      "title": "Revenue over Time",
      "x_column": "Month",
      "y_column": "Revenue",
      "reasoning": "Month is a temporal column, so a line chart best shows the trend over time."
    },
    {
      "type": "bar_chart",
      "title": "Revenue by Category",
      "x_column": "Category",
      "y_column": "Revenue",
      "reasoning": "Category is categorical, so a bar chart compares values across groups clearly."
    },
    {
      "type": "pie_chart",
      "title": "Category Breakdown",
      "column": "Category",
      "reasoning": "Shows proportion of each category relative to the whole."
    },
    {
      "type": "metric_card",
      "title": "Total Profit",
      "column": "Profit",
      "aggregation": "sum",
      "reasoning": "Profit is a numeric column the user cares about tracking as a headline number."
    },
    {
      "type": "data_table",
      "title": "Raw Data",
      "columns": ["Month", "Revenue", "Profit"],
      "reasoning": "Lets the user inspect the underlying rows directly."
    }
  ]
}
```

**Fixed widget vocabulary — do not let the LLM invent new types:**
| Type | Required fields |
|---|---|
| `line_chart` | `x_column`, `y_column` |
| `bar_chart` | `x_column`, `y_column` |
| `pie_chart` | `column` |
| `metric_card` | `column`, `aggregation` (`sum`\|`avg`\|`count`\|`max`\|`min`) |
| `data_table` | `columns` (array) |

Every widget also has `type`, `title`, `reasoning`. Max 5 widgets per dashboard.

---

## Component 1: CSV Analyzer

**Purpose:** Before calling the LLM, inspect the uploaded CSV and classify each column. This makes LLM output more reliable (it doesn't have to guess types) and it's the input to the prompt builder.

**Logic:**
- Parse CSV with PapaParse → array of row objects.
- For each column, sample the values and classify:
  - **date**: values parse successfully with `Date.parse()` or match common date patterns (YYYY-MM-DD, MM/DD/YYYY, month names).
  - **numeric**: values parse as numbers (allow currency symbols/commas, strip and parse).
  - **categorical**: everything else, or numeric-looking but with low cardinality (e.g., a "Rating 1-5" column could be treated as categorical — optional refinement, don't overthink it, default to numeric if it parses as a number).
- Output: `{ columnName: "date" | "numeric" | "categorical" }` for every column.

This output gets passed straight into the prompt.

---

## Component 2: Prompt Builder + LLM Call

**System prompt (use exactly, adjust column examples as needed):**

```
You are a dashboard configuration generator. Given a user's request and 
a list of available data columns with their types, output ONLY valid JSON 
matching this exact schema — no markdown, no code fences, no explanation 
outside the JSON.

Schema:
{
  "title": string,
  "widgets": [
    {
      "type": "line_chart" | "bar_chart" | "pie_chart" | "metric_card" | "data_table",
      "title": string,
      "reasoning": string (one sentence explaining why this widget/column choice fits the data and request),
      ...type-specific fields using ONLY column names from the provided list
    }
  ]
}

Widget field requirements:
- line_chart: x_column, y_column
- bar_chart: x_column, y_column
- pie_chart: column
- metric_card: column, aggregation (sum|avg|count|max|min)
- data_table: columns (array of column names)

Available columns and types: {column_list_with_types}

Rules:
- Only use column names exactly as given, spelled exactly as given.
- Prefer date columns for line_chart x-axis.
- Prefer numeric columns for y-axis and metric_card.
- Choose 3-5 widgets that best match the user's request.
- Respond with raw JSON only, nothing else.

User request: {user_request}
```

**Call flow:**
1. Send system prompt (with columns/types/request filled in) to the LLM API.
2. Parse the response as JSON. Strip markdown code fences if present, as a safety net (`response.replace(/```json|```/g, '').trim()`).
3. Pass result to validator.

### Gemini `response_schema` (use this for API-level enforcement, not just the prompt)

Gemini can force structurally valid JSON if you pass both `response_mime_type: "application/json"` and a `response_schema`. This doesn't replace your validator (it can't enforce "this column name must exist in the CSV," or "line_chart needs x_column and y_column but pie_chart needs column") — but it guarantees you always get back a well-formed object with the right top-level shape, so you're not fighting malformed JSON on top of everything else.

Because widget types have different required fields, keep every widget field optional at the schema level (the prompt still tells the model which fields go with which type) and let your validator do the type-specific required-field check:

```javascript
const dashboardSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    widgets: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["line_chart", "bar_chart", "pie_chart", "metric_card", "data_table"]
          },
          title: { type: "string" },
          reasoning: { type: "string" },
          x_column: { type: "string" },
          y_column: { type: "string" },
          column: { type: "string" },
          aggregation: {
            type: "string",
            enum: ["sum", "avg", "count", "max", "min"]
          },
          columns: {
            type: "array",
            items: { type: "string" }
          }
        },
        required: ["type", "title", "reasoning"],
        propertyOrdering: ["type", "title", "reasoning", "x_column", "y_column", "column", "aggregation", "columns"]
      }
    }
  },
  required: ["title", "widgets"],
  propertyOrdering: ["title", "widgets"]
};
```

**Example API call (Node.js, `@google/genai` SDK):**

```javascript
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

async function generateDashboardSpec(userRequest, columnsWithTypes) {
  const systemPrompt = buildSystemPrompt(userRequest, columnsWithTypes); // your prompt from above

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: systemPrompt,
    config: {
      response_mime_type: "application/json",
      response_schema: dashboardSchema
    }
  });

  const spec = JSON.parse(response.text);
  return spec; // still pass this into your Schema Validator (Component 3) before rendering
}
```

Note: because every widget field is optional at the schema level, your validator remains essential — it's the layer that actually checks "does this `line_chart` have both `x_column` and `y_column`" and "does `Category` really exist in this CSV." The `response_schema` just guarantees you're validating well-formed JSON instead of catching parse errors too.

---

## Component 3: Schema Validator + Retry + Fallback

**Validation checks, in order:**
1. Does it parse as valid JSON? If not → treat as invalid.
2. Does `title` exist and is a string?
3. Is `widgets` an array, length 1–5?
4. For each widget: is `type` one of the 5 allowed types?
5. For each widget: are all required fields present for that type?
6. For each widget: does every referenced column name exactly match a column that exists in the uploaded CSV?

**On failure:**
- Retry the LLM call **once**, appending to the prompt: `"Your previous response was invalid: {specific error}. Only use these exact column names: {column_list}. Respond with corrected JSON only."`
- If the retry also fails validation → use the **fallback dashboard**:
  ```json
  {
    "title": "Data Overview",
    "widgets": [
      { "type": "data_table", "title": "Your Data", "columns": [/* first 5 columns */], "reasoning": "Showing your raw data while we adjust the dashboard." },
      { "type": "bar_chart", "title": "Overview", "x_column": "/* first categorical/date column */", "y_column": "/* first numeric column */", "reasoning": "A general overview of your data." }
    ]
  }
  ```
- This guarantees the demo never shows a blank or broken screen, even if the LLM misbehaves live on stage.

---

## Component 4: Dashboard Renderer

**Tech:** React + recharts.

```jsx
function DashboardRenderer({ spec, data }) {
  return (
    <div>
      <h1>{spec.title}</h1>
      <div className="grid">
        {spec.widgets.map((widget, i) => (
          <div key={i} className="widget-card">
            <Widget widget={widget} data={data} />
            <p className="reasoning">{widget.reasoning}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Widget({ widget, data }) {
  switch (widget.type) {
    case "line_chart": return <LineChartWidget {...widget} data={data} />;
    case "bar_chart": return <BarChartWidget {...widget} data={data} />;
    case "pie_chart": return <PieChartWidget {...widget} data={data} />;
    case "metric_card": return <MetricCard {...widget} data={data} />;
    case "data_table": return <DataTable {...widget} data={data} />;
    default: return null;
  }
}
```

Each widget component (`LineChartWidget`, `BarChartWidget`, etc.) takes the raw parsed CSV rows plus its own field mappings (`x_column`, `y_column`, etc.) and renders the appropriate recharts component. `MetricCard` computes its own aggregation (`sum`/`avg`/`count`/`max`/`min`) over the specified column client-side.

The `reasoning` text renders as a small caption under each widget — this is your explainability feature, and it costs nothing extra since it's already part of the JSON from one LLM call.

---

## Tech Stack

- **Frontend:** Next.js (React), Tailwind for styling
- **CSV parsing:** PapaParse
- **Charts:** recharts
- **LLM calls:** Gemini API, model `gemini-2.5-flash` with `response_schema` enforcement (see Component 2) — server-side API route, not client-side, to keep API keys safe. Google AI Pro subscribers get elevated rate limits over the free tier for development in AI Studio; verify your actual limits by test-firing ~15-20 calls in hour 0 rather than assuming — either way, free-tier limits (10-15 RPM) are already enough for a demo making one call per generation.
- **State:** plain React state (useState) — no need for anything heavier at this scope

---

## What's CORE (must be done) vs STRETCH (only if ahead of schedule)

**Core — build this, in this order:**
1. CSV upload + parsing + column type detection
2. All 5 static widget components, tested with hardcoded fake data first
3. LLM call + prompt
4. Validator + retry + fallback
5. Full pipeline wired together
6. Reasoning captions displayed under each widget
7. Basic polish: loading states, error states, clean landing screen

**Stretch — only attempt after core is fully working and demo-tested, and only in this priority order:**
1. Export dashboard as JSON (download button) — ~10 min, do this first if you have any spare time, it's nearly free
2. Excel (.xlsx) support alongside CSV, via SheetJS — moderate effort, adds a second file-parsing path to test
3. Natural-language dashboard editing ("make the revenue chart blue," "replace the pie chart with a bar chart") — this is a real second feature (targeted JSON patch + re-render), budget real time for it, only start if you're ahead by hour 12

**Explicitly skip — don't build these, they're decoration without substance:**
- Fake "confidence %" scores with no real computation behind them — if a judge asks how it's computed and the honest answer is "it isn't," that's worse than not having it at all.

---

## 24-Hour Timeline (updated)

| Hours | Task |
|---|---|
| 0–1 | Repo setup, Next.js skeleton, CSV upload + PapaParse working, log parsed data to console |
| 1–2 | Build CSV Analyzer (column type detection: date/numeric/categorical) |
| 2–4 | Build all 5 widget components with **hardcoded fake data** — get visuals right before AI is involved |
| 4–6 | Wire up LLM API call with the full system prompt (including reasoning field), log raw responses, iterate until output is consistently valid |
| 6–7 | Build validator + retry-once + fallback dashboard logic |
| 7–9 | Connect full pipeline: upload → analyze → prompt → LLM → validate → render with real data |
| 9–10 | Add reasoning captions to widget UI |
| 10–12 | Test with 3-4 different CSVs and phrasings, find where the LLM gets confused, tighten prompt/column-type hints |
| 12–14 | Polish UI/UX, loading states, error states, landing screen |
| 14–15 | **Buffer block** — fix whatever broke, don't add new features here |
| 15–17 | Stretch features IF core is fully solid: export JSON, then Excel support, then NL editing (in that priority order, stop whenever time runs low) |
| 17–19 | Prepare demo: pick 2-3 CSVs + request phrasings you KNOW work well, rehearse the full flow start to finish |
| 19–20 | Write the pitch/explanation for judges (see below) |
| 20–24 | Final bug fixes only, sleep buffer, do not touch working code late |

---

## The Pitch (memorize this)

> "This is a Generative UI Engine — dashboards are just its first application. Instead of hardcoding layouts, the AI analyzes your data and request, decides which widgets and columns make sense, and explains its reasoning for each choice. Our system then safely renders that decision using pre-built, tested components — so the AI is making design decisions, but our app controls exactly how those decisions get executed. That's what makes it reliable enough to demo live."

---

## Instructions for Claude Code

When building this, work in the task order given in the "CORE" list above, not all at once. For each step:
1. Build it with hardcoded/fake inputs first and confirm it renders correctly.
2. Only then wire it to the real upstream component.
3. Test the validator's retry and fallback paths deliberately (feed it deliberately broken JSON) — don't just assume they work.
4. Keep the widget type list fixed at exactly the 5 listed — do not add more types mid-build, it increases LLM error surface for no real benefit at this scope.
