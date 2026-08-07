import fs from "fs";
import path from "path";
import Papa from "papaparse";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { validateQuerySpec } from "../lib/server/query-validator";
import { normalizeQuerySpec } from "../lib/server/query-normalizer";
import { executeQuery } from "../lib/query-executor";
import { QuerySpec } from "../lib/types";

let passed = 0;
let total = 0;

function assert(condition: boolean, name: string, details?: any) {
  total++;
  if (condition) {
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    if (details) console.error("    Details:", JSON.stringify(details, null, 2));
  }
}

console.log("==================================================");
console.log("   NATURAL-LANGUAGE QUERY TEST SUITE              ");
console.log("==================================================\n");

const salesCsv = fs.readFileSync(
  path.join(process.cwd(), "public", "fixtures", "sales_trends.csv"),
  "utf-8"
);
const analysis = parseAndAnalyzeCSV(salesCsv);
const rows = Papa.parse<Record<string, any>>(salesCsv, {
  header: true,
  dynamicTyping: true,
  skipEmptyLines: "greedy",
}).data;

// Independently computed expectations from the fixture, so the tests verify arithmetic
// rather than just agreeing with whatever the executor happens to produce.
const revenues = rows.map((r) => Number(r.Revenue)).filter((n) => !isNaN(n));
const EXPECTED_TOTAL_REVENUE = revenues.reduce((a, b) => a + b, 0);
const EXPECTED_MAX_REVENUE = Math.max(...revenues);

// ---------------------------------------------------------------
console.log("--- 1. VALIDATION ---");
// ---------------------------------------------------------------
const goodSpec = { intent: "Total revenue", metric: "Revenue", aggregation: "sum" };
const goodResult = validateQuerySpec(goodSpec, analysis);
assert(goodResult.valid, "Well-formed spec validates", goodResult.errors);

const caseSpec = { intent: "Total revenue", metric: "revenue", aggregation: "sum" };
const caseResult = validateQuerySpec(caseSpec, analysis);
assert(caseResult.valid, "Lowercase column name is accepted");
assert(
  caseResult.normalized?.metric === "Revenue",
  `Column name is normalized to exact dataset casing (got '${caseResult.normalized?.metric}')`
);

assert(!validateQuerySpec(null, analysis).valid, "Null spec rejected");
assert(
  validateQuerySpec({ intent: "x", metric: "Nope", aggregation: "sum" }, analysis).errors[0]?.code ===
    "UNKNOWN_QUERY_COLUMN",
  "Hallucinated metric column rejected with UNKNOWN_QUERY_COLUMN"
);
assert(
  validateQuerySpec({ intent: "x", metric: "Category", aggregation: "sum" }, analysis).errors[0]
    ?.code === "NON_NUMERIC_METRIC",
  "Summing a categorical column rejected with NON_NUMERIC_METRIC"
);
assert(
  validateQuerySpec({ intent: "x", aggregation: "sum" }, analysis).errors[0]?.code === "MISSING_METRIC",
  "Missing metric for a numeric aggregation rejected with MISSING_METRIC"
);
assert(
  validateQuerySpec({ intent: "x", aggregation: "count" }, analysis).valid,
  "count without a metric is valid"
);
assert(
  validateQuerySpec({ intent: "x", metric: "Revenue", aggregation: "median" }, analysis).errors[0]
    ?.code === "INVALID_QUERY_AGGREGATION",
  "Unsupported aggregation rejected with INVALID_QUERY_AGGREGATION"
);
assert(
  validateQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", groupBy: "NotAColumn" },
    analysis
  ).errors[0]?.code === "UNKNOWN_QUERY_COLUMN",
  "Unknown groupBy column rejected"
);
assert(
  validateQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", filters: [{ column: "Ghost", operator: "eq", value: "x" }] },
    analysis
  ).errors[0]?.code === "UNKNOWN_QUERY_COLUMN",
  "Unknown filter column rejected"
);
assert(
  validateQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", filters: [{ column: "Region", operator: "regex", value: "x" }] },
    analysis
  ).errors[0]?.code === "INVALID_FILTER",
  "Unsupported filter operator rejected with INVALID_FILTER"
);
assert(
  validateQuerySpec({ intent: "x", metric: "Revenue", aggregation: "sum", limit: 0 }, analysis)
    .errors[0]?.code === "INVALID_LIMIT",
  "Zero limit rejected with INVALID_LIMIT"
);
// The scope guard: a declared breakdown with nothing to break down by is the failure that
// silently answers "which month was highest?" with a grand total.
assert(
  validateQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", scope: "per_group" },
    analysis
  ).errors[0]?.code === "MISSING_GROUP_BY",
  "scope 'per_group' without groupBy rejected with MISSING_GROUP_BY"
);
assert(
  validateQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", scope: "per_group", groupBy: "Month" },
    analysis
  ).valid,
  "scope 'per_group' with a valid groupBy passes"
);
assert(
  validateQuerySpec({ intent: "x", metric: "Revenue", aggregation: "sum", scope: "overall" }, analysis)
    .normalized?.scope === "overall",
  "Normalized scope is 'overall' when no groupBy is present"
);
assert(
  validateQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", groupBy: "Region" },
    analysis
  ).normalized?.scope === "per_group",
  "Normalized scope is derived as 'per_group' whenever a groupBy resolved"
);

const clampedLimit = validateQuerySpec(
  { intent: "x", metric: "Revenue", aggregation: "sum", groupBy: "Region", limit: 9999 },
  analysis
);
assert(clampedLimit.normalized?.limit === 100, "Excessive limit clamped to 100");

// ---------------------------------------------------------------
console.log("\n--- 1b. GROUP-BY RECOVERY ---");
// ---------------------------------------------------------------
// Weaker fallback models set scope="per_group" then omit groupBy. When the user named the
// column in their question, recovering it is name matching rather than guesswork.
const recovered = normalizeQuerySpec(
  { intent: "x", metric: "Revenue", aggregation: "sum", scope: "per_group", sort: "desc" },
  "Which Month had the highest Revenue?",
  analysis
);
assert(recovered.spec.groupBy === "Month", `Recovers a groupBy the user named (got '${recovered.spec.groupBy}')`);
assert(recovered.normalizations.length === 1, "Recovery is reported as a normalization");
assert(
  validateQuerySpec(recovered.spec, analysis).valid,
  "Recovered spec then passes validation"
);

const catRecovered = normalizeQuerySpec(
  { intent: "x", metric: "Revenue", aggregation: "avg", scope: "per_group" },
  "average revenue by Category",
  analysis
);
assert(catRecovered.spec.groupBy === "Category", "Recovers a categorical grouping column");

assert(
  normalizeQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", scope: "per_group" },
    "which thing was biggest?",
    analysis
  ).spec.groupBy === undefined,
  "Infers nothing when the question names no real column"
);
assert(
  normalizeQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", scope: "per_group" },
    "highest Revenue overall",
    analysis
  ).spec.groupBy === undefined,
  "Never groups by the metric column itself"
);
assert(
  normalizeQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", scope: "per_group" },
    "break down by Profit",
    analysis
  ).spec.groupBy === undefined,
  "Never groups by another numeric measure"
);
assert(
  normalizeQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", scope: "overall" },
    "total Revenue by Month",
    analysis
  ).normalizations.length === 0,
  "Leaves an 'overall' query untouched"
);
assert(
  normalizeQuerySpec(
    { intent: "x", metric: "Revenue", aggregation: "sum", scope: "per_group", groupBy: "Region" },
    "by Month",
    analysis
  ).spec.groupBy === "Region",
  "Does not override a groupBy the model already supplied"
);
assert(normalizeQuerySpec(null, "x", analysis).normalizations.length === 0, "Null spec is safe");

// ---------------------------------------------------------------
console.log("\n--- 2. EXECUTION: SCALAR ANSWERS ---");
// ---------------------------------------------------------------
const totalRevenue = executeQuery(
  { intent: "Total revenue", metric: "Revenue", aggregation: "sum" },
  rows
);
assert(
  totalRevenue.scalar === EXPECTED_TOTAL_REVENUE,
  `Sum matches independently computed total (${totalRevenue.scalar} vs ${EXPECTED_TOTAL_REVENUE})`
);
assert(totalRevenue.matchedRows === rows.length, "All rows counted when no filters applied");

const maxRevenue = executeQuery(
  { intent: "Peak revenue", metric: "Revenue", aggregation: "max" },
  rows
);
assert(maxRevenue.scalar === EXPECTED_MAX_REVENUE, `Max matches independently computed max (${maxRevenue.scalar})`);

const countRows = executeQuery({ intent: "How many", aggregation: "count" }, rows);
assert(countRows.scalar === rows.length, `count returns the row count (${countRows.scalar})`);

const avgRevenue = executeQuery(
  { intent: "Average revenue", metric: "Revenue", aggregation: "avg" },
  rows
);
const expectedAvg = Number((EXPECTED_TOTAL_REVENUE / revenues.length).toFixed(4));
assert(avgRevenue.scalar === expectedAvg, `Average matches independent calculation (${avgRevenue.scalar})`);

// ---------------------------------------------------------------
console.log("\n--- 3. EXECUTION: GROUPED ANSWERS ---");
// ---------------------------------------------------------------
const byCategory = executeQuery(
  { intent: "Revenue by category", metric: "Revenue", aggregation: "sum", groupBy: "Category" },
  rows
);
assert(byCategory.rows.length === 3, `Groups by Category into 3 buckets (got ${byCategory.rows.length})`);
const groupedTotal = byCategory.rows.reduce((a, r) => a + r.value, 0);
assert(
  Math.abs(groupedTotal - EXPECTED_TOTAL_REVENUE) < 0.01,
  `Group totals reconcile with the overall total (${groupedTotal} vs ${EXPECTED_TOTAL_REVENUE})`
);

const topMonth = executeQuery(
  {
    intent: "Highest revenue month",
    metric: "Revenue",
    aggregation: "sum",
    groupBy: "Month",
    sort: "desc",
    limit: 1,
  },
  rows
);
assert(topMonth.rows.length === 1, "limit 1 returns a single winning group");
// Verify the winner independently.
const monthTotals = new Map<string, number>();
rows.forEach((r) => {
  const k = String(r.Month);
  monthTotals.set(k, (monthTotals.get(k) || 0) + (Number(r.Revenue) || 0));
});
const trueTop = Array.from(monthTotals.entries()).sort((a, b) => b[1] - a[1])[0];
assert(
  topMonth.rows[0].label === trueTop[0],
  `Top month identified correctly (got '${topMonth.rows[0].label}', expected '${trueTop[0]}')`
);
assert(
  Math.abs(topMonth.rows[0].value - trueTop[1]) < 0.01,
  `Top month value is correct (${topMonth.rows[0].value} vs ${trueTop[1]})`
);

// A sorted query WITHOUT limit:1 must still lead with the winner, because the model does
// not reliably set limit even when it sets sort.
const sortedNoLimit = executeQuery(
  {
    intent: "Highest revenue month",
    metric: "Revenue",
    aggregation: "sum",
    groupBy: "Month",
    sort: "desc",
  },
  rows
);
assert(
  sortedNoLimit.rows[0].label === trueTop[0],
  `Sorted query without limit still orders the winner first ('${sortedNoLimit.rows[0].label}')`
);
assert(
  sortedNoLimit.answer.startsWith(trueTop[0]),
  `Sorted query without limit names the winner in its answer ("${sortedNoLimit.answer}")`
);
assert(
  sortedNoLimit.answer.includes("highest"),
  "Descending sort is described as 'highest' in the answer"
);
assert(
  executeQuery(
    { intent: "x", metric: "Revenue", aggregation: "sum", groupBy: "Month", sort: "asc" },
    rows
  ).answer.includes("lowest"),
  "Ascending sort is described as 'lowest' in the answer"
);

const bottomMonth = executeQuery(
  { intent: "Lowest", metric: "Revenue", aggregation: "sum", groupBy: "Month", sort: "asc", limit: 1 },
  rows
);
const trueBottom = Array.from(monthTotals.entries()).sort((a, b) => a[1] - b[1])[0];
assert(bottomMonth.rows[0].label === trueBottom[0], `Ascending sort finds the lowest month ('${bottomMonth.rows[0].label}')`);

// ---------------------------------------------------------------
console.log("\n--- 4. EXECUTION: FILTERS ---");
// ---------------------------------------------------------------
const europeOnly = executeQuery(
  {
    intent: "Europe revenue",
    metric: "Revenue",
    aggregation: "sum",
    filters: [{ column: "Region", operator: "eq", value: "Europe" }],
  },
  rows
);
const expectedEurope = rows
  .filter((r) => String(r.Region) === "Europe")
  .reduce((a, r) => a + (Number(r.Revenue) || 0), 0);
assert(
  Math.abs((europeOnly.scalar ?? 0) - expectedEurope) < 0.01,
  `Equality filter matches independent calculation (${europeOnly.scalar} vs ${expectedEurope})`
);
assert(europeOnly.matchedRows === 6, `Filter reports matched row count (${europeOnly.matchedRows})`);

const bigRows = executeQuery(
  {
    intent: "High revenue rows",
    aggregation: "count",
    filters: [{ column: "Revenue", operator: "gt", value: "50000" }],
  },
  rows
);
const expectedBig = rows.filter((r) => Number(r.Revenue) > 50000).length;
assert(bigRows.scalar === expectedBig, `Numeric gt filter counts correctly (${bigRows.scalar} vs ${expectedBig})`);

const containsFilter = executeQuery(
  {
    intent: "Electronics",
    aggregation: "count",
    filters: [{ column: "Category", operator: "contains", value: "electro" }],
  },
  rows
);
assert(containsFilter.scalar === 6, `Case-insensitive contains filter works (${containsFilter.scalar})`);

// ---------------------------------------------------------------
console.log("\n--- 5. EDGE CASES ---");
// ---------------------------------------------------------------
const emptyData = executeQuery({ intent: "x", metric: "Revenue", aggregation: "sum" }, []);
assert(emptyData.scalar === null, "Empty dataset yields a null scalar rather than a fake zero");
assert(/No numeric values/.test(emptyData.answer), "Empty dataset produces an explanatory answer");

const noMatch = executeQuery(
  {
    intent: "x",
    metric: "Revenue",
    aggregation: "sum",
    groupBy: "Region",
    filters: [{ column: "Region", operator: "eq", value: "Atlantis" }],
  },
  rows
);
assert(noMatch.rows.length === 0, "Filter matching nothing yields no groups");
assert(noMatch.matchedRows === 0, "Filter matching nothing reports 0 matched rows");
assert(/could not be computed/.test(noMatch.answer), "No-match query explains itself rather than showing 0");

const nullsData = [
  { Region: "A", Revenue: 100 },
  { Region: "A", Revenue: null },
  { Region: "B", Revenue: "not a number" },
];
const withNulls = executeQuery(
  { intent: "x", metric: "Revenue", aggregation: "sum", groupBy: "Region" } as QuerySpec,
  nullsData
);
assert(withNulls.rows.length === 1 && withNulls.rows[0].value === 100, "Unparseable and null values are skipped, not coerced to 0");

const missingGroupKey = executeQuery(
  { intent: "x", metric: "Revenue", aggregation: "sum", groupBy: "Region" } as QuerySpec,
  [{ Region: "", Revenue: 50 }]
);
assert(missingGroupKey.rows[0]?.label === "Unknown", "Blank group keys bucket as 'Unknown'");

console.log("\n==================================================");
console.log(`  QUERY TEST RESULTS: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
console.log("==================================================\n");

if (passed !== total) process.exit(1);
