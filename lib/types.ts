export type ColumnType = "numeric" | "date" | "categorical";

export type ColumnTypeMap = Record<string, ColumnType>;

export interface CSVAnalysisResult {
  columns: string[];
  columnTypes: ColumnTypeMap;
  sampleRows: Record<string, any>[];
  totalRows: number;
}

export type WidgetType =
  | "line_chart"
  | "bar_chart"
  | "pie_chart"
  | "metric_card"
  | "data_table";

export type MetricAggregation = "sum" | "avg" | "count" | "max" | "min";

export interface BaseWidgetSpec {
  type: WidgetType;
  title: string;
  reasoning: string;
}

export interface LineChartWidgetSpec extends BaseWidgetSpec {
  type: "line_chart";
  x_column: string;
  y_column: string;
}

export interface BarChartWidgetSpec extends BaseWidgetSpec {
  type: "bar_chart";
  x_column: string;
  y_column: string;
}

export interface PieChartWidgetSpec extends BaseWidgetSpec {
  type: "pie_chart";
  column: string;
}

export interface MetricCardWidgetSpec extends BaseWidgetSpec {
  type: "metric_card";
  column: string;
  aggregation: MetricAggregation;
}

export interface DataTableWidgetSpec extends BaseWidgetSpec {
  type: "data_table";
  columns: string[];
}

export type WidgetSpec =
  | LineChartWidgetSpec
  | BarChartWidgetSpec
  | PieChartWidgetSpec
  | MetricCardWidgetSpec
  | DataTableWidgetSpec;

export interface DashboardSpec {
  title: string;
  widgets: WidgetSpec[];
}

/**
 * A single column declared by the dataset synthesizer.
 * NOTE: `type` is the model's *intent* only. Authoritative column types are always
 * re-derived by parseAndAnalyzeCSV() so synthesized data is classified by exactly
 * the same heuristics as an uploaded file.
 */
export interface SyntheticColumn {
  name: string;
  type: ColumnType;
}

/**
 * Raw synthesized dataset as returned by Gemini.
 * Rows are a string matrix (not objects) because a response_schema cannot express
 * an object with dynamic, dataset-dependent keys. Values are positional, aligned
 * to `columns` order.
 */
export interface SyntheticDataset {
  datasetTitle: string;
  domain: string;
  columns: SyntheticColumn[];
  rows: string[][];
}

export type DatasetValidationErrorCode =
  | "INVALID_DATASET_STRUCTURE"
  | "EMPTY_COLUMN_LIST"
  | "DUPLICATE_COLUMN"
  | "INSUFFICIENT_ROWS"
  | "ROW_WIDTH_MISMATCH"
  | "NO_NUMERIC_COLUMN";

export interface DatasetValidationError {
  code: DatasetValidationErrorCode;
  message: string;
  rowIndex?: number;
  field?: string;
}

export interface DatasetValidationResult {
  valid: boolean;
  errors: DatasetValidationError[];
}

// ---------------------------------------------------------------------------
// Natural-language data queries
//
// The model never computes an answer. It only translates a question into this
// spec, which is validated against the real schema and then executed in code by
// lib/query-executor.ts. Every number shown to the user is therefore arithmetic
// over actual rows, not a figure the model produced.
// ---------------------------------------------------------------------------

export type FilterOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "contains";

export interface QueryFilter {
  column: string;
  operator: FilterOperator;
  value: string;
}

export interface QuerySpec {
  /** The model's restatement of the question, shown so the user can see what was understood. */
  intent: string;
  /**
   * Whether the answer is one overall figure or a per-group breakdown.
   *
   * Marked REQUIRED in the Gemini response schema, because left optional the model defaults
   * to a grand total and silently answers "which month was highest?" with the wrong
   * question. It is optional on this type because validateQuerySpec always derives it from
   * the resolved groupBy when normalizing, so a validated spec is never missing it.
   */
  scope?: "overall" | "per_group";
  /** Numeric column being aggregated. Not required when aggregation is "count". */
  metric?: string;
  aggregation: MetricAggregation;
  /** Breakdown column. Required when scope is "per_group". */
  groupBy?: string;
  filters?: QueryFilter[];
  sort?: "asc" | "desc";
  limit?: number;
}

export interface QueryResultRow {
  label: string;
  value: number;
}

export interface QueryResult {
  spec: QuerySpec;
  /** Populated when the query groups by a column. */
  rows: QueryResultRow[];
  /** Populated when the query returns one overall figure. */
  scalar: number | null;
  /** Row count after filters, so the user can see how much data backs the answer. */
  matchedRows: number;
  /** Human-readable headline answer, formatted from the computed numbers. */
  answer: string;
}

export type QueryValidationErrorCode =
  | "INVALID_QUERY_STRUCTURE"
  | "MISSING_METRIC"
  | "MISSING_GROUP_BY"
  | "UNKNOWN_QUERY_COLUMN"
  | "NON_NUMERIC_METRIC"
  | "INVALID_QUERY_AGGREGATION"
  | "INVALID_FILTER"
  | "INVALID_LIMIT";

export interface QueryValidationError {
  code: QueryValidationErrorCode;
  message: string;
  field?: string;
}

export interface QueryValidationResult {
  valid: boolean;
  errors: QueryValidationError[];
  /** Column names resolved to their exact dataset casing, so execution cannot miss. */
  normalized?: QuerySpec;
}

export type ValidationErrorCode =
  | "INVALID_DASHBOARD_STRUCTURE"
  | "INVALID_WIDGET_COUNT"
  | "INVALID_WIDGET_TYPE"
  | "MISSING_REQUIRED_FIELD"
  | "UNKNOWN_COLUMN"
  | "INVALID_COLUMN_TYPE"
  | "INVALID_AGGREGATION"
  | "TITLE_AGGREGATION_MISMATCH"
  | "EMPTY_COLUMNS_LIST";

export interface ValidationError {
  code: ValidationErrorCode;
  message: string;
  widgetIndex?: number;
  field?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

