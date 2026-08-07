import { MetricAggregation } from "./types";

/**
 * Parses any value (number, string with currency/commas/%, etc.) into a clean number.
 * Returns null if the value is null, undefined, empty, or cannot be parsed into a finite number.
 */
export function parseNumeric(val: any): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") {
    return isNaN(val) || !isFinite(val) ? null : val;
  }
  if (typeof val !== "string") return null;

  const trimmed = val.trim();
  if (trimmed === "") return null;

  // Clean currency symbols, commas, spaces, percentages
  const cleaned = trimmed.replace(/[\$,€,£,¥,%]/g, "").replace(/,/g, "").trim();
  if (cleaned === "") return null;

  const num = Number(cleaned);
  return isNaN(num) || !isFinite(num) ? null : num;
}

/**
 * Extracts an array of valid numbers from a dataset for a given column name.
 */
export function extractNumericValues(data: Record<string, any>[], column: string): number[] {
  if (!Array.isArray(data) || !column) return [];

  const numbers: number[] = [];
  for (const row of data) {
    if (row && Object.prototype.hasOwnProperty.call(row, column)) {
      const parsed = parseNumeric(row[column]);
      if (parsed !== null) {
        numbers.push(parsed);
      }
    }
  }
  return numbers;
}

/**
 * Pure calculation function for single metric aggregations over a column.
 * Guaranteed to return a finite number without throwing on edge cases.
 */
export function calculateAggregation(
  data: Record<string, any>[],
  column: string,
  aggregation: MetricAggregation
): number {
  if (!Array.isArray(data) || data.length === 0 || !column) {
    return 0;
  }

  if (aggregation === "count") {
    // Count valid non-empty rows for this column
    return data.filter(
      (row) => row && row[column] !== undefined && row[column] !== null && String(row[column]).trim() !== ""
    ).length;
  }

  const values = extractNumericValues(data, column);
  if (values.length === 0) {
    return 0;
  }

  switch (aggregation) {
    case "sum": {
      const sum = values.reduce((acc, v) => acc + v, 0);
      return Number(sum.toFixed(4));
    }
    case "avg": {
      const sum = values.reduce((acc, v) => acc + v, 0);
      const avg = sum / values.length;
      return Number(avg.toFixed(4));
    }
    case "max":
      return Math.max(...values);
    case "min":
      return Math.min(...values);
    default:
      return 0;
  }
}

/**
 * Aggregates and groups data by a category column and sums/averages a numeric column.
 * Useful for BarChart and LineChart transformations.
 */
export function aggregateByGroup(
  data: Record<string, any>[],
  groupCol: string,
  valueCol: string,
  aggType: "sum" | "avg" | "count" = "sum"
): { group: string; value: number }[] {
  if (!Array.isArray(data) || data.length === 0 || !groupCol || !valueCol) {
    return [];
  }

  const groups: Map<string, { sum: number; count: number }> = new Map();

  for (const row of data) {
    if (!row) continue;
    const groupKey = row[groupCol] !== undefined && row[groupCol] !== null ? String(row[groupCol]).trim() : "Unknown";
    const num = parseNumeric(row[valueCol]);

    if (!groups.has(groupKey)) {
      groups.set(groupKey, { sum: 0, count: 0 });
    }

    const current = groups.get(groupKey)!;
    if (num !== null) {
      current.sum += num;
      current.count += 1;
    } else if (aggType === "count") {
      current.count += 1;
    }
  }

  const result: { group: string; value: number }[] = [];
  groups.forEach((val, key) => {
    let finalValue = 0;
    if (aggType === "sum") {
      finalValue = val.sum;
    } else if (aggType === "avg") {
      finalValue = val.count > 0 ? val.sum / val.count : 0;
    } else if (aggType === "count") {
      finalValue = val.count;
    }
    result.push({
      group: key,
      value: Number(finalValue.toFixed(2)),
    });
  });

  return result;
}

/**
 * Orders grouped rows chronologically by their label.
 *
 * aggregateByGroup returns groups in first-seen order, which is row order in the source
 * file. That is fine for a bar chart, where category order carries no meaning, but a line
 * chart plotted in file order zigzags backwards through time the moment a CSV is not
 * pre-sorted — it reads as a broken chart rather than as unsorted data.
 *
 * Labels that both parse as dates are compared as timestamps, so "Jan 2024" sorts before
 * "Feb 2024". Anything else falls back to a natural string comparison, which keeps ISO
 * values like "2024-01" correct and leaves non-temporal labels stable.
 */
export function sortGroupsChronologically(
  rows: { group: string; value: number }[]
): { group: string; value: number }[] {
  if (!Array.isArray(rows) || rows.length < 2) return rows;

  return [...rows].sort((a, b) => {
    const aTime = Date.parse(a.group);
    const bTime = Date.parse(b.group);

    if (!isNaN(aTime) && !isNaN(bTime)) {
      return aTime - bTime;
    }

    return String(a.group).localeCompare(String(b.group), undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });
}

/**
 * Computes frequency distribution of categories in a column.
 * Useful for PieChart widgets.
 */
export function aggregateFrequencies(
  data: Record<string, any>[],
  column: string,
  topN: number = 8
): { name: string; value: number }[] {
  if (!Array.isArray(data) || data.length === 0 || !column) {
    return [];
  }

  const freqMap: Map<string, number> = new Map();

  for (const row of data) {
    if (!row) continue;
    const key = row[column] !== undefined && row[column] !== null && String(row[column]).trim() !== ""
      ? String(row[column]).trim()
      : "Other";

    freqMap.set(key, (freqMap.get(key) || 0) + 1);
  }

  const sorted = Array.from(freqMap.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  if (sorted.length <= topN) {
    return sorted;
  }

  // Top N-1 + "Other"
  const topItems = sorted.slice(0, topN - 1);
  const otherSum = sorted.slice(topN - 1).reduce((acc, cur) => acc + cur.value, 0);
  topItems.push({ name: "Other", value: otherSum });

  return topItems;
}

/**
 * Formats a numeric value for UI display (e.g. 1250000 -> "1.25M", 45000.5 -> "45,000.5").
 */
export function formatMetricValue(value: number): string {
  if (value === null || value === undefined || isNaN(value)) {
    return "0";
  }

  const absVal = Math.abs(value);
  if (absVal >= 1_000_000_000) {
    return (value / 1_000_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 }) + "B";
  }
  if (absVal >= 1_000_000) {
    return (value / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 }) + "M";
  }
  if (absVal >= 10_000) {
    return (value / 1_000).toLocaleString("en-US", { maximumFractionDigits: 1 }) + "K";
  }

  return value.toLocaleString("en-US", {
    maximumFractionDigits: 2,
  });
}
