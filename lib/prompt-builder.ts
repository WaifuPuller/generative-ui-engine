import { CSVAnalysisResult, DatasetValidationError, ValidationError } from "./types";
import {
  DatasetRequirements,
  DEFAULT_ROW_COUNT,
  MAX_ALLOWED_ROWS,
} from "./request-spec";

/**
 * Constructs the prompt for dataset synthesis: used when the user describes what they
 * want to track but has not uploaded any file. Gemini invents a realistic dataset, which
 * then flows through the standard analyze -> generate -> validate pipeline unchanged.
 */
export function buildSynthesisPrompt(
  userPrompt: string,
  requirements?: DatasetRequirements
): string {
  const request =
    userPrompt && userPrompt.trim() !== ""
      ? userPrompt.trim()
      : "Create a general executive business performance dataset.";

  const rowCount = requirements?.requestedRows ?? DEFAULT_ROW_COUNT;
  const rowRule = requirements?.requestedRows
    ? `EXACTLY ${rowCount} rows. The user asked for this count explicitly — do not produce more or fewer.`
    : `Between ${DEFAULT_ROW_COUNT} and ${DEFAULT_ROW_COUNT + 6} rows.`;

  return `You are a Senior Data Architect who designs realistic sample datasets for executive analytics.

The user asked for a dashboard but provided NO data file. Your job is to invent the underlying dataset that such a dashboard would be built from — NOT the dashboard itself.

### USER REQUEST
"${request}"

### YOUR TASK
Design a realistic, internally consistent tabular dataset that a real company in this domain would actually have.

### RULE 0 — THE USER'S OWN SPECIFICATIONS ALWAYS WIN (READ FIRST)
Re-read the user request above and obey every concrete detail they gave, including:
  - specific column names ("columns: Month, Salaries, Rent, Cloud") — use those EXACT names, in that order,
  - a specific number of rows, months, or records,
  - specific categories or segments ("departments: Eng, Sales, Ops") — use exactly those values,
  - a specific date range or granularity (daily / weekly / monthly / quarterly, "2023 only", "last 6 months"),
  - specific value ranges, currencies, or units ("revenue between 10k and 50k", "amounts in INR"),
  - anything else they stated explicitly.
The numbered rules below are DEFAULTS for whatever the user did NOT specify. Wherever a
default conflicts with something the user asked for, the user wins — with one exception:
never exceed the row cap stated in rule 3, and never emit zero columns or zero rows.

### DEFAULT RULES (apply only where the user was silent)
1. COLUMN COUNT: Between 4 and 8 columns. If the user named specific columns, use theirs instead.
2. COLUMN MIX: Prefer at least ONE date column, at least TWO numeric columns, and at least ONE
   categorical column — this mix is what lets the dashboard render trends, comparisons, and KPIs.
   If the user's own column list leaves out a type, honour the user's list anyway; just make sure
   AT LEAST ONE column is numeric, since a dataset with no numbers cannot be charted at all.
3. ROW COUNT: ${rowRule} Never exceed ${MAX_ALLOWED_ROWS} rows under any circumstances.
4. POSITIONAL VALUES: Each row is an array of strings aligned to the 'columns' order. Every row MUST contain EXACTLY one value per column — no more, no fewer.
5. DATE FORMAT: Use ISO format only — "YYYY-MM-DD" or "YYYY-MM". Sort rows chronologically, oldest first.
6. NUMERIC FORMAT: Plain numbers only, e.g. "48200" or "12.4". Do NOT include currency symbols, thousands separators, percent signs, or units.
7. NO EMPTY VALUES: Every cell must be populated. Never emit "", "N/A", "null", or "-".
8. REALISM: Values must tell a believable story with genuine variation — growth, seasonality, or decline as the domain warrants. Do NOT emit flat, round, or obviously synthetic sequences like 100, 200, 300. Real business data is uneven.
9. CONSISTENCY: Derived columns must actually reconcile. If you include Revenue, Expenses, and Profit, then Profit MUST equal Revenue minus Expenses on every single row.
10. CATEGORICAL CARDINALITY: Keep categorical columns to 3-6 distinct values so pie and bar charts stay readable.

Design the dataset now.`;
}

/**
 * Retry prompt for dataset synthesis, built from structured dataset validation errors.
 */
export function buildSynthesisRetryPrompt(
  userPrompt: string,
  errors: DatasetValidationError[],
  requirements?: DatasetRequirements
): string {
  const rowRule = requirements?.requestedRows
    ? `Emit EXACTLY ${requirements.requestedRows} rows — the user asked for this count explicitly.`
    : `Emit between ${DEFAULT_ROW_COUNT} and ${DEFAULT_ROW_COUNT + 6} rows.`;
  const formatted = errors
    .map((e, i) => {
      const loc = e.rowIndex !== undefined ? ` (row ${e.rowIndex})` : e.field ? ` (field: "${e.field}")` : "";
      return `${i + 1}. [${e.code}]${loc} ${e.message}`;
    })
    .join("\n");

  return `Your previous dataset failed structural validation with ${errors.length} error(s).

### VALIDATION ERRORS
${formatted}

### CORRECTION RULES
1. Fix every error listed above.
2. Keep obeying every explicit specification in the original user request — their column names,
   categories, date range, and units still take priority over any default.
3. Every row MUST contain EXACTLY one value per column, positionally aligned to 'columns'.
4. At least ONE column must be numeric, or nothing can be charted. Prefer also having a date
   column and a categorical column unless the user's own column list rules them out.
5. ${rowRule}
6. Numeric cells must be plain numbers with no symbols, separators, or units.
7. No empty, "N/A", or placeholder cells.

Original user request: "${userPrompt || "Create a general executive business dataset."}"

Generate the complete, corrected dataset now.`;
}

/**
 * Constructs the primary prompt for Gemini incorporating dataset metadata,
 * column types, sample preview rows, and strict schema/vocabulary constraints.
 */
export function buildSystemPrompt(
  userPrompt: string,
  analysis: CSVAnalysisResult
): string {
  const columnDescriptions = analysis.columns
    .map((col) => `  - "${col}" (type: ${analysis.columnTypes[col] || "categorical"})`)
    .join("\n");

  const samplePreview = JSON.stringify(analysis.sampleRows.slice(0, 3), null, 2);

  return `You are an expert Executive Dashboard Architect and Data Visualization Engine.
Your objective is to design a high-impact, cohesive analytics dashboard containing between 1 and 5 widgets tailored to the user's intent and dataset.

### DATASET SCHEMA & DETECTED COLUMNS
Total Rows: ${analysis.totalRows}
Available Columns and Classified Types:
${columnDescriptions}

Sample Data Rows:
${samplePreview}

### USER REQUEST / INTENT
"${userPrompt && userPrompt.trim() !== "" ? userPrompt.trim() : "Create an executive dashboard providing top-line metrics and trends."}"

### STRICT SPECIFICATION RULES (CRITICAL)
1. WIDGET COUNT: Return EXACTLY 4 or 5 widgets. Never more than 5. Fewer than 4 produces a sparse, unusable dashboard.
2. FIXED VOCABULARY & MANDATORY PROPERTIES:
   - "line_chart": Requires 'title', 'reasoning', 'x_column' (date/temporal column), 'y_column' (numeric column).
   - "bar_chart": Requires 'title', 'reasoning', 'x_column' (categorical column), 'y_column' (numeric column).
   - "pie_chart": Requires 'title', 'reasoning', 'column' (categorical column).
   - "metric_card": Requires 'title', 'reasoning', 'column' (numeric column), 'aggregation' ("sum" | "avg" | "count" | "max" | "min").
     * CRITICAL: 'aggregation' MUST NOT be omitted for metric_card. For example: { "type": "metric_card", "title": "Total Revenue", "reasoning": "Executive revenue KPI", "column": "Revenue", "aggregation": "sum" }
   - "data_table": Requires 'title', 'reasoning', 'columns' (non-empty array of valid column names).
3. COLUMN FIDELITY: Every column name referenced in any widget MUST EXACTLY match one of the available columns: [${analysis.columns.map((c) => `"${c}"`).join(", ")}]. Do NOT invent, append, or modify column names.
4. TITLE / AGGREGATION AGREEMENT (metric_card only — top cause of rejected specs):
   A title's leading word dictates its 'aggregation'. Always emit 'aggregation' explicitly.
     "Total"/"Gross"/"Overall" -> "sum"   |   "Average"/"Avg"/"Mean" -> "avg"
     "Maximum"/"Peak"/"Highest" -> "max"  |   "Minimum"/"Lowest" -> "min"
     "Number of"/"Count of" -> "count"
     ✗ { "title": "Average Monthly Net Burn", "aggregation": "sum" }  ← contradiction, rejected
     ✓ { "title": "Average Monthly Net Burn", "aggregation": "avg" }
   Any per-period figure ("Average Monthly Burn", "Average Order Value") is ALWAYS "avg".
   Rate/percentage/ratio/margin/conversion/churn columns MUST use "avg" — summing them is
   mathematically invalid.
5. EXPLAINABILITY: Every widget MUST include a non-empty 1-sentence 'reasoning' explaining why this widget type and columns were chosen to fulfill the user's request.
6. COHESION & VARIETY (MANDATORY LAYOUT SHAPE):
   Build a balanced executive layout using DIFFERENT widget types. A strong dashboard is:
     - 1-2 metric_card widgets covering DISTINCT headline KPIs (different columns),
     - 1 line_chart showing the primary metric trending over the date column,
     - 1 bar_chart or pie_chart breaking a metric down by a categorical column,
     - 1 data_table for row-level auditability.
   NEVER emit two widgets with the same type AND the same column(s) — duplicated widgets
   waste the 5-widget budget and make the dashboard look broken. Each widget must answer a
   DIFFERENT question about the data.`;
}

/**
 * Constructs a precise retry prompt from structured validator errors,
 * giving Gemini exact context on which widget index, field, and constraint failed.
 */
export function buildRetryPrompt(
  originalUserPrompt: string,
  failedSpec: any,
  errors: ValidationError[],
  analysis: CSVAnalysisResult
): string {
  const formattedErrors = errors
    .map((err, i) => {
      const location = err.widgetIndex !== undefined
        ? `Widget #${err.widgetIndex}${err.field ? ` (field: "${err.field}")` : ""}`
        : err.field
        ? `Field: "${err.field}"`
        : "Dashboard Root";
      return `${i + 1}. [${location}] Error Code: ${err.code} — ${err.message}`;
    })
    .join("\n");

  const columnDescriptions = analysis.columns
    .map((col) => `  - "${col}" (type: ${analysis.columnTypes[col] || "categorical"})`)
    .join("\n");

  // Title/aggregation mismatches are the most common rejection and the least likely to be
  // fixed by restating the general rule, so emit a concrete per-widget repair instruction
  // naming the exact offending title and both acceptable resolutions.
  const mismatchErrors = errors.filter((e) => e.code === "TITLE_AGGREGATION_MISMATCH");
  const mismatchBlock =
    mismatchErrors.length === 0
      ? ""
      : `

### MANDATORY TARGETED REPAIRS (TITLE / AGGREGATION CONTRADICTIONS)
You wrote a title beginning with "Average"/"Avg" while setting 'aggregation' to "sum". That is a
direct contradiction and is the reason this specification was rejected.

For EACH widget listed below, you MUST apply option A or option B — do NOT resubmit it unchanged:
${mismatchErrors
  .map((e) => {
    const idx = e.widgetIndex !== undefined ? e.widgetIndex : "?";
    const title = (failedSpec?.widgets?.[e.widgetIndex as number]?.title as string) || "(unknown title)";
    return `  • Widget #${idx} — title "${title}"
      Option A (usually correct): keep the title, change "aggregation" to "avg".
      Option B: keep "aggregation": "sum", and rewrite the title to begin with "Total".`;
  })
  .join("\n")}

If the metric is conceptually a per-period or per-unit figure — an average monthly burn, an
average order value, a mean spend — then option A is correct. Choose "avg".`;

  return `You are an expert Executive Dashboard Architect.
Your previous dashboard specification failed server-side validation with ${errors.length} error(s).

### PREVIOUS FAILED SPECIFICATION:
${JSON.stringify(failedSpec, null, 2)}

### VALIDATION ERRORS DETECTED:
${formattedErrors}
${mismatchBlock}

### VALID DATASET COLUMNS AND TYPES:
${columnDescriptions}

### STRICT CORRECTION RULES (CRITICAL):
1. Fix all validation errors listed above.
2. Every column name referenced in any widget MUST EXACTLY match one of the valid column names: [${analysis.columns.map((c) => `"${c}"`).join(", ")}]. Do NOT invent or modify column names.
3. For "line_chart": 'x_column' MUST be date/temporal, 'y_column' MUST be numeric.
4. For "bar_chart": 'x_column' MUST be categorical, 'y_column' MUST be numeric.
5. For "pie_chart": 'column' MUST be categorical.
6. For "metric_card": 'column' MUST be numeric (unless aggregation is 'count') AND 'aggregation' is MANDATORY (must be one of: "sum", "avg", "count", "max", "min"). You MUST include 'aggregation' on every metric_card (e.g. "aggregation": "sum").
   * For rate, percentage, ratio, conversion, or churn columns, use 'aggregation': "avg".
   * Titles must match aggregations (never write "Average X" with aggregation "sum").
7. For "data_table": 'columns' MUST be a non-empty array of valid column names.
8. Every widget MUST have a 'title' and 1-sentence 'reasoning'.
9. Return between 1 and 5 widgets. Do NOT return more than 5 widgets.

Original User Request: "${originalUserPrompt || "Create an executive dashboard."}"

Generate the complete, corrected dashboard JSON specification now.`;
}
