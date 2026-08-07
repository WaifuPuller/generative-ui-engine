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
1. WIDGET COUNT: You MUST return between 1 and 5 widgets (minimum: 1, maximum: 5).
2. FIXED VOCABULARY: You may ONLY use these 5 exact widget types:
   - "line_chart": Requires 'x_column' (temporal/date) and 'y_column' (MUST be numeric).
   - "bar_chart": Requires 'x_column' (categorical) and 'y_column' (MUST be numeric).
   - "pie_chart": Requires 'column' (categorical/discrete distribution).
   - "metric_card": Requires 'column' (MUST be numeric unless aggregation is 'count') and 'aggregation' ('sum' | 'avg' | 'count' | 'max' | 'min').
   - "data_table": Requires 'columns' (non-empty array of valid column names).
3. COLUMN FIDELITY: Every column name referenced in any widget MUST EXACTLY match one of the available columns: [${analysis.columns.map((c) => `"${c}"`).join(", ")}]. Do NOT invent or abbreviate column names.
4. EXPLAINABILITY: Every widget MUST include a non-empty 1-sentence 'reasoning' explaining why this widget type and columns were chosen to fulfill the user's request.
5. COHESION: Prefer a balanced executive layout, such as 1-2 Metric Cards for high-level KPIs, 1-2 Charts for trends and distribution, and 1 Data Table for auditability.`;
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

  const columnList = analysis.columns.map((c) => `"${c}" (${analysis.columnTypes[c]})`).join(", ");

  return `Your previous dashboard specification failed server-side validation with ${errors.length} error(s).

### VALIDATION ERRORS DETECTED:
${formattedErrors}

### VALID DATASET COLUMNS:
Available Columns: [${columnList}]

### INSTRUCTIONS FOR CORRECTION:
1. Fix all validation errors listed above.
2. Ensure all referenced column names EXACTLY match one of the valid columns.
3. Ensure all line_chart and bar_chart y_columns are numeric columns.
4. Ensure all metric_card columns are numeric columns (unless aggregation is 'count').
5. Ensure the dashboard contains between 1 and 5 widgets.
6. Provide a valid 'title' and 1-sentence 'reasoning' for every widget.

Original User Request: "${originalUserPrompt || "Executive Dashboard"}"

Generate the complete, corrected dashboard JSON specification now.`;
}
