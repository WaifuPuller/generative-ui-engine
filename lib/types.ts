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

