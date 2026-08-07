import {
  MetricAggregation,
  QueryFilter,
  QueryResult,
  QueryResultRow,
  QuerySpec,
} from "./types";
import { formatMetricValue, parseNumeric } from "./aggregations";

/**
 * Deterministic execution of a validated QuerySpec against real dataset rows.
 *
 * This module is the reason the query feature cannot report a wrong number: every figure it
 * returns is computed here, from the rows, by ordinary arithmetic. The model chose WHAT to
 * compute; nothing it produced is echoed as a result.
 *
 * Pure and side-effect free, so it can be unit tested without a network or a model.
 */

function matchesFilter(row: Record<string, any>, filter: QueryFilter): boolean {
  const raw = row[filter.column];
  const { operator, value } = filter;

  if (operator === "contains") {
    if (raw === null || raw === undefined) return false;
    return String(raw).toLowerCase().includes(String(value).toLowerCase());
  }

  // Numeric comparison when both sides are numbers; otherwise fall back to string compare
  // so filters work on dates and categories too ("Month eq 2024-03", "Region eq West").
  const left = parseNumeric(raw);
  const right = parseNumeric(value);
  const numeric = left !== null && right !== null;

  if (numeric) {
    switch (operator) {
      case "eq":
        return left === right;
      case "neq":
        return left !== right;
      case "gt":
        return left > right;
      case "gte":
        return left >= right;
      case "lt":
        return left < right;
      case "lte":
        return left <= right;
    }
  }

  const leftStr = raw === null || raw === undefined ? "" : String(raw).trim().toLowerCase();
  const rightStr = String(value).trim().toLowerCase();

  switch (operator) {
    case "eq":
      return leftStr === rightStr;
    case "neq":
      return leftStr !== rightStr;
    case "gt":
      return leftStr > rightStr;
    case "gte":
      return leftStr >= rightStr;
    case "lt":
      return leftStr < rightStr;
    case "lte":
      return leftStr <= rightStr;
    default:
      return false;
  }
}

/** Aggregates a bucket of rows. Returns null when there is nothing valid to measure. */
function aggregate(
  rows: Record<string, any>[],
  metric: string | undefined,
  aggregation: MetricAggregation
): number | null {
  if (aggregation === "count") {
    // Counting a specific column counts rows where that column is populated; with no
    // metric it counts every matching row.
    if (!metric) return rows.length;
    return rows.filter(
      (r) => r && r[metric] !== undefined && r[metric] !== null && String(r[metric]).trim() !== ""
    ).length;
  }

  if (!metric) return null;

  const values: number[] = [];
  for (const row of rows) {
    if (!row) continue;
    const parsed = parseNumeric(row[metric]);
    if (parsed !== null) values.push(parsed);
  }

  if (values.length === 0) return null;

  switch (aggregation) {
    case "sum":
      return Number(values.reduce((a, b) => a + b, 0).toFixed(4));
    case "avg":
      return Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(4));
    case "max":
      return Math.max(...values);
    case "min":
      return Math.min(...values);
    default:
      return null;
  }
}

const AGGREGATION_WORDS: Record<MetricAggregation, string> = {
  sum: "Total",
  avg: "Average",
  count: "Count",
  max: "Maximum",
  min: "Minimum",
};

/**
 * Executes a validated QuerySpec. Assumes column names are already resolved to their exact
 * dataset casing by validateQuerySpec.
 */
export function executeQuery(
  spec: QuerySpec,
  data: Record<string, any>[]
): QueryResult {
  const safeData = Array.isArray(data) ? data.filter(Boolean) : [];

  // 1. Filter
  const filters = spec.filters || [];
  const filtered = filters.length
    ? safeData.filter((row) => filters.every((f) => matchesFilter(row, f)))
    : safeData;

  const metricLabel = spec.metric ? spec.metric : "records";
  const aggWord = AGGREGATION_WORDS[spec.aggregation] || spec.aggregation;

  // 2. No grouping -> a single overall figure.
  if (!spec.groupBy) {
    const scalar = aggregate(filtered, spec.metric, spec.aggregation);

    return {
      spec,
      rows: [],
      scalar,
      matchedRows: filtered.length,
      answer:
        scalar === null
          ? `No numeric values available to compute ${spec.aggregation} of ${metricLabel}.`
          : `${aggWord} ${metricLabel}: ${formatMetricValue(scalar)}`,
    };
  }

  // 3. Grouped -> one figure per bucket.
  const buckets = new Map<string, Record<string, any>[]>();
  for (const row of filtered) {
    const rawKey = row[spec.groupBy];
    const key =
      rawKey === null || rawKey === undefined || String(rawKey).trim() === ""
        ? "Unknown"
        : String(rawKey).trim();
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(row);
  }

  let rows: QueryResultRow[] = [];
  buckets.forEach((bucketRows, label) => {
    const value = aggregate(bucketRows, spec.metric, spec.aggregation);
    if (value !== null) rows.push({ label, value });
  });

  // Default to descending for superlative-style questions; ascending sorts only on request.
  if (spec.sort === "asc") {
    rows.sort((a, b) => a.value - b.value);
  } else if (spec.sort === "desc") {
    rows.sort((a, b) => b.value - a.value);
  }

  const totalGroups = rows.length;
  if (spec.limit !== undefined) {
    rows = rows.slice(0, spec.limit);
  }

  let answer: string;
  if (rows.length === 0) {
    answer = `No rows matched, so ${spec.aggregation} of ${metricLabel} could not be computed.`;
  } else if (rows.length === 1 && spec.limit === 1) {
    // The "which one?" shape — name the winner explicitly.
    answer = `${rows[0].label} — ${formatMetricValue(rows[0].value)} (${aggWord.toLowerCase()} ${metricLabel})`;
  } else if (spec.sort) {
    // A sort was requested, so the question was a superlative ("which month was highest?").
    // The model does not reliably also set limit:1, and without this the headline would read
    // "6 of 6 groups shown" — a correct table, but not an answer to the question asked.
    // Since the rows are already ordered, the leading group IS the answer; name it.
    const leader = rows[0];
    const superlative = spec.sort === "desc" ? "highest" : "lowest";
    answer = `${leader.label} — ${formatMetricValue(leader.value)} (${superlative} ${aggWord.toLowerCase()} ${metricLabel} of ${totalGroups} ${spec.groupBy} groups)`;
  } else {
    answer = `${aggWord} ${metricLabel} by ${spec.groupBy}, ${rows.length} of ${totalGroups} group${
      totalGroups === 1 ? "" : "s"
    } shown`;
  }

  return {
    spec,
    rows,
    scalar: null,
    matchedRows: filtered.length,
    answer,
  };
}
