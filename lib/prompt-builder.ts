import { CSVAnalysisResult, ValidationError } from "./types";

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
1. WIDGET COUNT: You MUST return between 1 and 5 widgets (minimum: 1, maximum: 5). EXACTLY 3, 4, or 5 widgets.
2. FIXED VOCABULARY & MANDATORY PROPERTIES:
   - "line_chart": Requires 'title', 'reasoning', 'x_column' (date/temporal column), 'y_column' (numeric column).
   - "bar_chart": Requires 'title', 'reasoning', 'x_column' (categorical column), 'y_column' (numeric column).
   - "pie_chart": Requires 'title', 'reasoning', 'column' (categorical column).
   - "metric_card": Requires 'title', 'reasoning', 'column' (numeric column), 'aggregation' ("sum" | "avg" | "count" | "max" | "min").
     * CRITICAL: 'aggregation' MUST NOT be omitted for metric_card. For example: { "type": "metric_card", "title": "Total Revenue", "reasoning": "Executive revenue KPI", "column": "Revenue", "aggregation": "sum" }
   - "data_table": Requires 'title', 'reasoning', 'columns' (non-empty array of valid column names).
3. COLUMN FIDELITY: Every column name referenced in any widget MUST EXACTLY match one of the available columns: [${analysis.columns.map((c) => `"${c}"`).join(", ")}]. Do NOT invent, append, or modify column names.
4. SEMANTIC AGGREGATIONS & TITLE CONSISTENCY (CRITICAL):
   - For columns representing rates, percentages, averages, ratios, margins, conversions, or churn (for example, column names containing 'rate', 'percent', 'percentage', 'avg', 'average', '%', 'ratio', 'margin', 'conversion', 'churn'), PREFER 'aggregation': "avg" rather than "sum" unless the user explicitly requests cumulative totals. Summing rate or percentage metrics across rows is mathematically invalid.
   - Widget titles MUST accurately reflect the chosen aggregation (e.g. "Average Customer Churn Rate" for avg, "Total Revenue" for sum, "Maximum Active Users" for max).
   - NEVER generate a title such as "Average X" if the aggregation is "sum".
   - The title, aggregation, reasoning, and displayed value must remain semantically consistent.
5. EXPLAINABILITY: Every widget MUST include a non-empty 1-sentence 'reasoning' explaining why this widget type and columns were chosen to fulfill the user's request.
6. COHESION: Prefer a balanced executive layout, such as 1-2 Metric Cards for high-level KPIs, 1-2 Charts for trends and distribution, and 1 Data Table for auditability.`;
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

  return `You are an expert Executive Dashboard Architect.
Your previous dashboard specification failed server-side validation with ${errors.length} error(s).

### PREVIOUS FAILED SPECIFICATION:
${JSON.stringify(failedSpec, null, 2)}

### VALIDATION ERRORS DETECTED:
${formattedErrors}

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
