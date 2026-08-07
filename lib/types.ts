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

