import {
  CSVAnalysisResult,
  DashboardSpec,
  MetricAggregation,
  ValidationError,
  ValidationResult,
  WidgetType,
} from "../types";
import { findColumn, getColumnType } from "../column-utils";

const VALID_WIDGET_TYPES: WidgetType[] = [
  "line_chart",
  "bar_chart",
  "pie_chart",
  "metric_card",
  "data_table",
];

const VALID_AGGREGATIONS: MetricAggregation[] = [
  "sum",
  "avg",
  "count",
  "max",
  "min",
];

/**
 * Pure server-side validation function for a generated or received DashboardSpec.
 * Validates top-level structure, 1-5 widget count bounds, fixed vocabulary,
 * field completeness, column existence, and strict type compatibility.
 *
 * Guaranteed to have zero side effects, no API calls, and no automatic fallback generation.
 */
export function validateDashboardSpec(
  spec: any,
  analysis: CSVAnalysisResult
): ValidationResult {
  const errors: ValidationError[] = [];

  // 1. Root structure validation
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    return {
      valid: false,
      errors: [
        {
          code: "INVALID_DASHBOARD_STRUCTURE",
          message: "Dashboard specification must be a non-null object.",
        },
      ],
    };
  }

  // 2. Title validation
  if (typeof spec.title !== "string" || spec.title.trim() === "") {
    errors.push({
      code: "MISSING_REQUIRED_FIELD",
      message: "Dashboard specification requires a non-empty 'title' string.",
      field: "title",
    });
  }

  // 3. Widgets array and length bounds (strictly 1 to 5 widgets)
  if (!Array.isArray(spec.widgets)) {
    errors.push({
      code: "INVALID_DASHBOARD_STRUCTURE",
      message: "Dashboard 'widgets' property must be an array.",
      field: "widgets",
    });
    return { valid: false, errors };
  }

  if (spec.widgets.length === 0) {
    errors.push({
      code: "INVALID_WIDGET_COUNT",
      message: "Dashboard must contain at least 1 widget (minimum: 1, maximum: 5).",
      field: "widgets",
    });
  } else if (spec.widgets.length > 5) {
    errors.push({
      code: "INVALID_WIDGET_COUNT",
      message: `Dashboard exceeds the 5-widget maximum limit (received ${spec.widgets.length} widgets).`,
      field: "widgets",
    });
  }

  // 4. Validate each widget individually
  spec.widgets.forEach((widget: any, idx: number) => {
    if (!widget || typeof widget !== "object" || Array.isArray(widget)) {
      errors.push({
        code: "INVALID_DASHBOARD_STRUCTURE",
        message: `Widget at index ${idx} must be a non-null object.`,
        widgetIndex: idx,
      });
      return;
    }

    // Fixed Widget Type vocabulary check
    if (!VALID_WIDGET_TYPES.includes(widget.type)) {
      errors.push({
        code: "INVALID_WIDGET_TYPE",
        message: `Widget at index ${idx} has invalid type '${widget.type}'. Must be one of: ${VALID_WIDGET_TYPES.join(", ")}.`,
        widgetIndex: idx,
        field: "type",
      });
      return; // Skip further widget-specific checks if type is unknown
    }

    // Common Required Field: title
    if (typeof widget.title !== "string" || widget.title.trim() === "") {
      errors.push({
        code: "MISSING_REQUIRED_FIELD",
        message: `Widget at index ${idx} (${widget.type}) is missing a non-empty 'title'.`,
        widgetIndex: idx,
        field: "title",
      });
    }

    // Common Required Field: reasoning
    if (typeof widget.reasoning !== "string" || widget.reasoning.trim() === "") {
      errors.push({
        code: "MISSING_REQUIRED_FIELD",
        message: `Widget at index ${idx} (${widget.type}) is missing a non-empty 'reasoning' explanation.`,
        widgetIndex: idx,
        field: "reasoning",
      });
    }

    // Widget Type specific validation
    switch (widget.type as WidgetType) {
      case "line_chart": {
        // x_column
        if (typeof widget.x_column !== "string" || widget.x_column.trim() === "") {
          errors.push({
            code: "MISSING_REQUIRED_FIELD",
            message: `LineChartWidget at index ${idx} requires 'x_column'.`,
            widgetIndex: idx,
            field: "x_column",
          });
        } else {
          const matched = findColumn(analysis, widget.x_column);
          if (!matched) {
            errors.push({
              code: "UNKNOWN_COLUMN",
              message: `LineChartWidget at index ${idx} references unknown column '${widget.x_column}' for x_column. Available: [${analysis.columns.join(", ")}].`,
              widgetIndex: idx,
              field: "x_column",
            });
          }
        }

        // y_column
        if (typeof widget.y_column !== "string" || widget.y_column.trim() === "") {
          errors.push({
            code: "MISSING_REQUIRED_FIELD",
            message: `LineChartWidget at index ${idx} requires 'y_column'.`,
            widgetIndex: idx,
            field: "y_column",
          });
        } else {
          const matched = findColumn(analysis, widget.y_column);
          if (!matched) {
            errors.push({
              code: "UNKNOWN_COLUMN",
              message: `LineChartWidget at index ${idx} references unknown column '${widget.y_column}' for y_column. Available: [${analysis.columns.join(", ")}].`,
              widgetIndex: idx,
              field: "y_column",
            });
          } else {
            const colType = getColumnType(analysis, matched);
            if (colType !== "numeric") {
              errors.push({
                code: "INVALID_COLUMN_TYPE",
                message: `LineChartWidget at index ${idx} requires a numeric y_column, but '${matched}' is classified as '${colType}'.`,
                widgetIndex: idx,
                field: "y_column",
              });
            }
          }
        }
        break;
      }

      case "bar_chart": {
        // x_column
        if (typeof widget.x_column !== "string" || widget.x_column.trim() === "") {
          errors.push({
            code: "MISSING_REQUIRED_FIELD",
            message: `BarChartWidget at index ${idx} requires 'x_column'.`,
            widgetIndex: idx,
            field: "x_column",
          });
        } else {
          const matched = findColumn(analysis, widget.x_column);
          if (!matched) {
            errors.push({
              code: "UNKNOWN_COLUMN",
              message: `BarChartWidget at index ${idx} references unknown column '${widget.x_column}' for x_column. Available: [${analysis.columns.join(", ")}].`,
              widgetIndex: idx,
              field: "x_column",
            });
          }
        }

        // y_column
        if (typeof widget.y_column !== "string" || widget.y_column.trim() === "") {
          errors.push({
            code: "MISSING_REQUIRED_FIELD",
            message: `BarChartWidget at index ${idx} requires 'y_column'.`,
            widgetIndex: idx,
            field: "y_column",
          });
        } else {
          const matched = findColumn(analysis, widget.y_column);
          if (!matched) {
            errors.push({
              code: "UNKNOWN_COLUMN",
              message: `BarChartWidget at index ${idx} references unknown column '${widget.y_column}' for y_column. Available: [${analysis.columns.join(", ")}].`,
              widgetIndex: idx,
              field: "y_column",
            });
          } else {
            const colType = getColumnType(analysis, matched);
            if (colType !== "numeric") {
              errors.push({
                code: "INVALID_COLUMN_TYPE",
                message: `BarChartWidget at index ${idx} requires a numeric y_column, but '${matched}' is classified as '${colType}'.`,
                widgetIndex: idx,
                field: "y_column",
              });
            }
          }
        }
        break;
      }

      case "pie_chart": {
        if (typeof widget.column !== "string" || widget.column.trim() === "") {
          errors.push({
            code: "MISSING_REQUIRED_FIELD",
            message: `PieChartWidget at index ${idx} requires 'column'.`,
            widgetIndex: idx,
            field: "column",
          });
        } else {
          const matched = findColumn(analysis, widget.column);
          if (!matched) {
            errors.push({
              code: "UNKNOWN_COLUMN",
              message: `PieChartWidget at index ${idx} references unknown column '${widget.column}'. Available: [${analysis.columns.join(", ")}].`,
              widgetIndex: idx,
              field: "column",
            });
          }
        }
        break;
      }

      case "metric_card": {
        // column
        if (typeof widget.column !== "string" || widget.column.trim() === "") {
          errors.push({
            code: "MISSING_REQUIRED_FIELD",
            message: `MetricCardWidget at index ${idx} requires 'column'.`,
            widgetIndex: idx,
            field: "column",
          });
        } else {
          const matched = findColumn(analysis, widget.column);
          if (!matched) {
            errors.push({
              code: "UNKNOWN_COLUMN",
              message: `MetricCardWidget at index ${idx} references unknown column '${widget.column}'. Available: [${analysis.columns.join(", ")}].`,
              widgetIndex: idx,
              field: "column",
            });
          } else {
            const colType = getColumnType(analysis, matched);
            // Non-count aggregations require numeric columns
            if (widget.aggregation && widget.aggregation !== "count" && colType !== "numeric") {
              errors.push({
                code: "INVALID_COLUMN_TYPE",
                message: `MetricCardWidget at index ${idx} uses '${widget.aggregation}' aggregation which requires a numeric column, but '${matched}' is classified as '${colType}'.`,
                widgetIndex: idx,
                field: "column",
              });
            }
          }
        }

        // aggregation (defaults to "sum" if omitted)
        const effectiveAgg = widget.aggregation || "sum";
        if (!VALID_AGGREGATIONS.includes(effectiveAgg)) {
          errors.push({
            code: "INVALID_AGGREGATION",
            message: `MetricCardWidget at index ${idx} has invalid aggregation '${widget.aggregation}'. Must be one of: ${VALID_AGGREGATIONS.join(", ")}.`,
            widgetIndex: idx,
            field: "aggregation",
          });
          // A missing title is already reported above, but this branch must not assume it:
          // widget.title.trim() on a missing title throws, and validateDashboardSpec is
          // called outside any try/catch, so the exception would escape as an HTTP 500 and
          // break the zero-crash guarantee this validator exists to uphold.
        } else if (
          effectiveAgg === "sum" &&
          typeof widget.title === "string" &&
          /^(average|avg)\b/i.test(widget.title.trim())
        ) {
          errors.push({
            code: "TITLE_AGGREGATION_MISMATCH",
            message: `MetricCardWidget at index ${idx} has title '${widget.title}' denoting an average, but specifies aggregation 'sum'. Use aggregation 'avg' or adjust the title.`,
            widgetIndex: idx,
            field: "aggregation",
          });
        }
        break;
      }

      case "data_table": {
        if (!Array.isArray(widget.columns) || widget.columns.length === 0) {
          errors.push({
            code: "EMPTY_COLUMNS_LIST",
            message: `DataTableWidget at index ${idx} must specify a non-empty 'columns' array.`,
            widgetIndex: idx,
            field: "columns",
          });
        } else {
          widget.columns.forEach((col: any, colIdx: number) => {
            if (typeof col !== "string" || col.trim() === "") {
              errors.push({
                code: "MISSING_REQUIRED_FIELD",
                message: `DataTableWidget at index ${idx} has an invalid column name at index ${colIdx}.`,
                widgetIndex: idx,
                field: `columns[${colIdx}]`,
              });
            } else {
              const matched = findColumn(analysis, col);
              if (!matched) {
                errors.push({
                  code: "UNKNOWN_COLUMN",
                  message: `DataTableWidget at index ${idx} references unknown column '${col}'. Available: [${analysis.columns.join(", ")}].`,
                  widgetIndex: idx,
                  field: `columns[${colIdx}]`,
                });
              }
            }
          });
        }
        break;
      }
    }
  });

  return {
    valid: errors.length === 0,
    errors,
  };
}
