import {
  inferAggregationFromTitle,
  normalizeDashboardSpec,
} from "../lib/server/spec-normalizer";
import { CSVAnalysisResult } from "../lib/types";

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
console.log("   SPEC NORMALIZER TEST SUITE                     ");
console.log("==================================================\n");

console.log("--- 1. TITLE -> AGGREGATION INFERENCE ---");
assert(inferAggregationFromTitle("Average Monthly Net Burn") === "avg", "'Average ...' infers avg");
assert(inferAggregationFromTitle("Avg. Order Value") === "avg", "'Avg. ...' infers avg");
assert(inferAggregationFromTitle("Mean Response Time") === "avg", "'Mean ...' infers avg");
assert(inferAggregationFromTitle("Total Revenue") === "sum", "'Total ...' infers sum");
assert(inferAggregationFromTitle("Gross Sales") === "sum", "'Gross ...' infers sum");
assert(inferAggregationFromTitle("Peak Active Users") === "max", "'Peak ...' infers max");
assert(inferAggregationFromTitle("Lowest Cash Balance") === "min", "'Lowest ...' infers min");
assert(inferAggregationFromTitle("Number of Orders") === "count", "'Number of ...' infers count");
assert(inferAggregationFromTitle("Revenue") === null, "Neutral title infers nothing");
assert(inferAggregationFromTitle("") === null, "Empty title infers nothing");
assert(inferAggregationFromTitle(undefined as any) === null, "Non-string title infers nothing");
// Guard against substring false positives.
assert(inferAggregationFromTitle("Averaged Out Metric") === null, "'Averaged' does not false-match 'Average'");
assert(inferAggregationFromTitle("Totality Index") === null, "'Totality' does not false-match 'Total'");

console.log("\n--- 2. AGGREGATION REALIGNMENT ---");
const contradiction = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [
    { type: "metric_card", title: "Average Monthly Net Burn", reasoning: "r", column: "NetBurn", aggregation: "sum" },
  ],
});
assert(contradiction.spec.widgets[0].aggregation === "avg", "'Average' title + sum is realigned to avg");
assert(contradiction.normalizations.length === 1, "Realignment is reported as one normalization");
assert(contradiction.normalizations[0].from === "sum" && contradiction.normalizations[0].to === "avg", "Normalization records from/to accurately");

const omitted = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [{ type: "metric_card", title: "Average Burn", reasoning: "r", column: "NetBurn" }],
});
assert(omitted.spec.widgets[0].aggregation === "avg", "Omitted aggregation is filled from the title");

const agreeing = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [{ type: "metric_card", title: "Total Revenue", reasoning: "r", column: "Revenue", aggregation: "sum" }],
});
assert(agreeing.normalizations.length === 0, "Already-consistent widget is left untouched");

const neutral = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [{ type: "metric_card", title: "Net Burn", reasoning: "r", column: "NetBurn", aggregation: "sum" }],
});
assert(neutral.normalizations.length === 0, "Neutral title does not override an explicit aggregation");

const explicitCount = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [{ type: "metric_card", title: "Number of Orders", reasoning: "r", column: "OrderID", aggregation: "count" }],
});
assert(explicitCount.normalizations.length === 0, "Explicit count aggregation is preserved");

const nonMetric = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [{ type: "line_chart", title: "Average Trend", reasoning: "r", x_column: "Month", y_column: "Revenue" }],
});
assert(nonMetric.normalizations.length === 0, "Non-metric_card widgets are never realigned");

console.log("\n--- 3. DUPLICATE REMOVAL ---");
const dupes = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [
    { type: "metric_card", title: "Average Monthly Net Burn", reasoning: "a", column: "NetBurn", aggregation: "avg" },
    { type: "metric_card", title: "Avg Net Burn per Month", reasoning: "b", column: "NetBurn", aggregation: "avg" },
    { type: "line_chart", title: "Burn Trend", reasoning: "c", x_column: "Month", y_column: "NetBurn" },
  ],
});
assert(dupes.spec.widgets.length === 2, `Reworded duplicate is removed (got ${dupes.spec.widgets.length} widgets)`);
assert(dupes.spec.widgets[1].type === "line_chart", "The distinct widget survives de-duplication");
assert(
  dupes.normalizations.some((n) => /Removed duplicate/.test(n.reason)),
  "Duplicate removal is reported as a normalization"
);

const distinctColumns = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [
    { type: "metric_card", title: "Total Revenue", reasoning: "a", column: "Revenue", aggregation: "sum" },
    { type: "metric_card", title: "Total Expenses", reasoning: "b", column: "Expenses", aggregation: "sum" },
  ],
});
assert(distinctColumns.spec.widgets.length === 2, "Same type over different columns is NOT treated as duplicate");

const differentAgg = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [
    { type: "metric_card", title: "Total Revenue", reasoning: "a", column: "Revenue", aggregation: "sum" },
    { type: "metric_card", title: "Average Revenue", reasoning: "b", column: "Revenue", aggregation: "avg" },
  ],
});
assert(differentAgg.spec.widgets.length === 2, "Same column with a different aggregation is NOT a duplicate");

console.log("\n--- 3b. COLUMN CASING RESOLUTION ---");
const analysis: CSVAnalysisResult = {
  columns: ["Month", "Revenue", "Category", "Profit"],
  columnTypes: { Month: "date", Revenue: "numeric", Category: "categorical", Profit: "numeric" },
  sampleRows: [],
  totalRows: 10,
};

// The silent-empty-chart bug: validation passed on "revenue", then row["revenue"] was
// undefined for every row and the widget rendered blank.
const miscased = normalizeDashboardSpec<any>(
  {
    title: "D",
    widgets: [
      { type: "line_chart", title: "Trend", reasoning: "r", x_column: "month", y_column: "revenue" },
    ],
  },
  analysis
);
assert(miscased.spec.widgets[0].x_column === "Month", "Lowercase x_column resolved to dataset casing");
assert(miscased.spec.widgets[0].y_column === "Revenue", "Lowercase y_column resolved to dataset casing");
assert(miscased.normalizations.length === 2, "Each resolved column is reported");

const miscasedMetric = normalizeDashboardSpec<any>(
  {
    title: "D",
    widgets: [{ type: "metric_card", title: "Total Revenue", reasoning: "r", column: "REVENUE", aggregation: "sum" }],
  },
  analysis
);
assert(miscasedMetric.spec.widgets[0].column === "Revenue", "Uppercase metric column resolved");

const miscasedTable = normalizeDashboardSpec<any>(
  {
    title: "D",
    widgets: [{ type: "data_table", title: "T", reasoning: "r", columns: ["month", "PROFIT", "Category"] }],
  },
  analysis
);
assert(
  JSON.stringify(miscasedTable.spec.widgets[0].columns) === JSON.stringify(["Month", "Profit", "Category"]),
  "Data table column list resolved element-wise"
);
assert(miscasedTable.normalizations.length === 2, "Already-correct entries are not reported as changes");

const unknownCol = normalizeDashboardSpec<any>(
  {
    title: "D",
    widgets: [{ type: "line_chart", title: "T", reasoning: "r", x_column: "Month", y_column: "Ghost" }],
  },
  analysis
);
assert(
  unknownCol.spec.widgets[0].y_column === "Ghost",
  "Genuinely unknown columns are left untouched for the validator to reject"
);

const noAnalysis = normalizeDashboardSpec<any>({
  title: "D",
  widgets: [{ type: "line_chart", title: "T", reasoning: "r", x_column: "month", y_column: "revenue" }],
});
assert(
  noAnalysis.spec.widgets[0].x_column === "month",
  "Without an analysis, column casing is left alone"
);

console.log("\n--- 4. MALFORMED INPUT SAFETY ---");
assert(normalizeDashboardSpec(null).normalizations.length === 0, "Null spec returned untouched");
assert(normalizeDashboardSpec<any>({} as any).normalizations.length === 0, "Spec without widgets returned untouched");
assert(normalizeDashboardSpec<any>({ widgets: "nope" } as any).normalizations.length === 0, "Non-array widgets returned untouched");
const withNullWidget = normalizeDashboardSpec<any>({ title: "D", widgets: [null, { type: "metric_card", title: "Total X", reasoning: "r", column: "X", aggregation: "sum" }] });
assert(withNullWidget.spec.widgets.length === 2, "Null widget entries survive for the validator to reject");

console.log("\n==================================================");
console.log(`  NORMALIZER TEST RESULTS: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
console.log("==================================================\n");

if (passed !== total) process.exit(1);
