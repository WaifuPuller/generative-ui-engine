import {
  CSVAnalysisResult,
  FilterOperator,
  MetricAggregation,
  QueryFilter,
  QuerySpec,
  QueryValidationError,
  QueryValidationResult,
} from "../types";
import { findColumn, getColumnType } from "../column-utils";

const VALID_AGGREGATIONS: MetricAggregation[] = ["sum", "avg", "count", "max", "min"];
const VALID_OPERATORS: FilterOperator[] = ["eq", "neq", "gt", "gte", "lt", "lte", "contains"];

const MAX_LIMIT = 100;

/**
 * Pure validator for a model-generated QuerySpec.
 *
 * Beyond rejecting bad specs, this NORMALIZES column names to their exact dataset casing.
 * That matters: findColumn resolves "revenue" to "Revenue" for the existence check, but if
 * the original casing were left in the spec, execution would later look up row["revenue"],
 * find undefined, and silently produce a confident zero. Resolving here means a validated
 * spec is guaranteed to address real fields.
 */
export function validateQuerySpec(
  spec: any,
  analysis: CSVAnalysisResult
): QueryValidationResult {
  const errors: QueryValidationError[] = [];

  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    return {
      valid: false,
      errors: [
        {
          code: "INVALID_QUERY_STRUCTURE",
          message: "Query specification must be a non-null object.",
        },
      ],
    };
  }

  // Aggregation
  const aggregation = spec.aggregation as MetricAggregation;
  if (!VALID_AGGREGATIONS.includes(aggregation)) {
    errors.push({
      code: "INVALID_QUERY_AGGREGATION",
      message: `Invalid aggregation '${spec.aggregation}'. Must be one of: ${VALID_AGGREGATIONS.join(", ")}.`,
      field: "aggregation",
    });
  }

  // Metric: required unless counting rows.
  let resolvedMetric: string | undefined;
  const needsMetric = aggregation !== "count";

  if (typeof spec.metric === "string" && spec.metric.trim() !== "") {
    const matched = findColumn(analysis, spec.metric);
    if (!matched) {
      errors.push({
        code: "UNKNOWN_QUERY_COLUMN",
        message: `Unknown metric column '${spec.metric}'. Available: [${analysis.columns.join(", ")}].`,
        field: "metric",
      });
    } else {
      resolvedMetric = matched;
      if (needsMetric && getColumnType(analysis, matched) !== "numeric") {
        errors.push({
          code: "NON_NUMERIC_METRIC",
          message: `Cannot compute '${aggregation}' over '${matched}' because it is not a numeric column.`,
          field: "metric",
        });
      }
    }
  } else if (needsMetric) {
    errors.push({
      code: "MISSING_METRIC",
      message: `A numeric 'metric' column is required for aggregation '${spec.aggregation}'.`,
      field: "metric",
    });
  }

  // Group-by
  let resolvedGroupBy: string | undefined;
  if (spec.groupBy !== undefined && spec.groupBy !== null && String(spec.groupBy).trim() !== "") {
    const matched = findColumn(analysis, String(spec.groupBy));
    if (!matched) {
      errors.push({
        code: "UNKNOWN_QUERY_COLUMN",
        message: `Unknown groupBy column '${spec.groupBy}'. Available: [${analysis.columns.join(", ")}].`,
        field: "groupBy",
      });
    } else {
      resolvedGroupBy = matched;
    }
  }

  // Scope must agree with groupBy. This is the check that stops "which month was highest?"
  // being answered with a grand total: the model declared a breakdown, so it must say what
  // to break down by, and a mismatch goes back through the retry loop.
  const scope: "overall" | "per_group" =
    spec.scope === "per_group" ? "per_group" : "overall";

  if (scope === "per_group" && !resolvedGroupBy) {
    errors.push({
      code: "MISSING_GROUP_BY",
      message:
        "Query scope is 'per_group' but no valid 'groupBy' column was provided. A per-group question must name the column to break the result down by.",
      field: "groupBy",
    });
  }

  // Filters
  const resolvedFilters: QueryFilter[] = [];
  if (spec.filters !== undefined && spec.filters !== null) {
    if (!Array.isArray(spec.filters)) {
      errors.push({
        code: "INVALID_FILTER",
        message: "'filters' must be an array when provided.",
        field: "filters",
      });
    } else {
      spec.filters.forEach((filter: any, idx: number) => {
        if (!filter || typeof filter !== "object") {
          errors.push({
            code: "INVALID_FILTER",
            message: `Filter at index ${idx} must be an object.`,
            field: `filters[${idx}]`,
          });
          return;
        }

        const matched =
          typeof filter.column === "string" ? findColumn(analysis, filter.column) : null;
        if (!matched) {
          errors.push({
            code: "UNKNOWN_QUERY_COLUMN",
            message: `Filter at index ${idx} references unknown column '${filter.column}'.`,
            field: `filters[${idx}].column`,
          });
          return;
        }

        if (!VALID_OPERATORS.includes(filter.operator)) {
          errors.push({
            code: "INVALID_FILTER",
            message: `Filter at index ${idx} has invalid operator '${filter.operator}'. Must be one of: ${VALID_OPERATORS.join(", ")}.`,
            field: `filters[${idx}].operator`,
          });
          return;
        }

        if (filter.value === undefined || filter.value === null) {
          errors.push({
            code: "INVALID_FILTER",
            message: `Filter at index ${idx} is missing a comparison value.`,
            field: `filters[${idx}].value`,
          });
          return;
        }

        resolvedFilters.push({
          column: matched,
          operator: filter.operator,
          value: String(filter.value),
        });
      });
    }
  }

  // Limit
  let resolvedLimit: number | undefined;
  if (spec.limit !== undefined && spec.limit !== null) {
    const numeric = Number(spec.limit);
    if (!Number.isFinite(numeric) || numeric < 1) {
      errors.push({
        code: "INVALID_LIMIT",
        message: `'limit' must be a positive number (received ${spec.limit}).`,
        field: "limit",
      });
    } else {
      resolvedLimit = Math.min(Math.floor(numeric), MAX_LIMIT);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const normalized: QuerySpec = {
    intent:
      typeof spec.intent === "string" && spec.intent.trim() !== ""
        ? spec.intent.trim()
        : "Computed result",
    scope: resolvedGroupBy ? "per_group" : "overall",
    aggregation,
    ...(resolvedMetric ? { metric: resolvedMetric } : {}),
    ...(resolvedGroupBy ? { groupBy: resolvedGroupBy } : {}),
    ...(resolvedFilters.length > 0 ? { filters: resolvedFilters } : {}),
    ...(spec.sort === "asc" || spec.sort === "desc" ? { sort: spec.sort } : {}),
    ...(resolvedLimit !== undefined ? { limit: resolvedLimit } : {}),
  };

  return { valid: true, errors: [], normalized };
}
