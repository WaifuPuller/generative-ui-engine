import { CSVAnalysisResult } from "../types";

/**
 * Deterministic repair for query specs, run before validation.
 *
 * Weaker models (the ones a failover chain lands on once the primary is out of quota)
 * reliably set scope="per_group" for a "which X..." question but then omit the groupBy
 * column. The validator correctly rejects that rather than answering a different question —
 * but when the user has literally typed a column name in their question, recovering it is
 * name matching, not semantic guesswork, so it belongs in code rather than another retry.
 *
 * Only ever fills in a column the user actually named. If the question mentions no real
 * column, nothing is inferred and the query is refused as before.
 */

export interface QueryNormalization {
  field: string;
  to: any;
  reason: string;
}

export interface QueryNormalizationResult {
  spec: any;
  normalizations: QueryNormalization[];
}

/** Escapes regex metacharacters so column names like "Cost (USD)" match literally. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Finds dataset columns whose names appear in the question text, as whole words.
 * Longer names are preferred so "Gross Revenue" wins over "Revenue".
 */
function columnsMentionedIn(question: string, columns: string[]): string[] {
  const found = columns.filter((col) => {
    const pattern = new RegExp(`\\b${escapeRegex(col)}\\b`, "i");
    return pattern.test(question);
  });
  return found.sort((a, b) => b.length - a.length);
}

export function normalizeQuerySpec(
  spec: any,
  question: string,
  analysis: CSVAnalysisResult
): QueryNormalizationResult {
  const normalizations: QueryNormalization[] = [];

  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    return { spec, normalizations };
  }

  const needsGroupBy =
    spec.scope === "per_group" &&
    (typeof spec.groupBy !== "string" || spec.groupBy.trim() === "");

  if (!needsGroupBy) {
    return { spec, normalizations };
  }

  const metric = typeof spec.metric === "string" ? spec.metric.toLowerCase() : "";
  const mentioned = columnsMentionedIn(question, analysis.columns).filter(
    (col) => col.toLowerCase() !== metric
  );

  if (mentioned.length === 0) {
    return { spec, normalizations };
  }

  // A breakdown is only meaningful over a dimension. Prefer date, then categorical; never
  // group by another numeric measure just because it was mentioned.
  const byType = (wanted: string) =>
    mentioned.find((col) => analysis.columnTypes[col] === wanted);

  const inferred = byType("date") || byType("categorical");
  if (!inferred) {
    return { spec, normalizations };
  }

  normalizations.push({
    field: "groupBy",
    to: inferred,
    reason: `Query declared a per-group breakdown without naming a column; the question explicitly mentions "${inferred}", so it was used as the grouping column.`,
  });

  return { spec: { ...spec, groupBy: inferred }, normalizations };
}
