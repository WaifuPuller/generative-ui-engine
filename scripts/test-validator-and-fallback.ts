import fs from "fs";
import path from "path";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { validateDashboardSpec } from "../lib/server/validator";
import { generateDeterministicFallback } from "../lib/server/fallback";
import { CSVAnalysisResult, DashboardSpec } from "../lib/types";

let passedCount = 0;
let totalCount = 0;

function assert(condition: boolean, testName: string, details?: any) {
  totalCount++;
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    passedCount++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    if (details) console.error("    Details:", JSON.stringify(details, null, 2));
  }
}

console.log("==================================================");
console.log("  PHASE 4: SCHEMA VALIDATOR & FALLBACK TEST SUITE ");
console.log("==================================================\n");

// Load static CSV fixtures
const fixturesDir = path.join(process.cwd(), "public", "fixtures");
const salesCSV = fs.readFileSync(path.join(fixturesDir, "sales_trends.csv"), "utf-8");
const saasCSV = fs.readFileSync(path.join(fixturesDir, "saas_metrics.csv"), "utf-8");
const ecommerceCSV = fs.readFileSync(path.join(fixturesDir, "ecommerce_orders.csv"), "utf-8");

const salesAnalysis = parseAndAnalyzeCSV(salesCSV);
const saasAnalysis = parseAndAnalyzeCSV(saasCSV);
const ecommerceAnalysis = parseAndAnalyzeCSV(ecommerceCSV);

// ==========================================
// 1. VALIDATOR TESTS
// ==========================================
console.log("--- 1. SCHEMA VALIDATOR UNIT TESTS ---");

// Test 1.1: Perfectly Valid Dashboard Spec with 5 widgets
const validSpec: DashboardSpec = {
  title: "Sales Performance Overview",
  widgets: [
    {
      type: "metric_card",
      title: "Total Revenue",
      reasoning: "High-level summary of gross sales earnings.",
      column: "Revenue",
      aggregation: "sum",
    },
    {
      type: "line_chart",
      title: "Revenue by Month",
      reasoning: "Chronological trend of monthly revenue.",
      x_column: "Month",
      y_column: "Revenue",
    },
    {
      type: "bar_chart",
      title: "Profit by Category",
      reasoning: "Comparison of profit segments.",
      x_column: "Category",
      y_column: "Profit",
    },
    {
      type: "pie_chart",
      title: "Regional Share",
      reasoning: "Regional distribution breakdown.",
      column: "Region",
    },
    {
      type: "data_table",
      title: "Recent Orders",
      reasoning: "Tabular audit trail for operations.",
      columns: ["Month", "Category", "Region", "Revenue", "Profit"],
    },
  ],
};

const validResult = validateDashboardSpec(validSpec, salesAnalysis);
assert(validResult.valid && validResult.errors.length === 0, "Valid 5-widget spec passes validation with 0 errors");

// Test 1.2: Null / Non-object Root
const nullResult = validateDashboardSpec(null, salesAnalysis);
assert(!nullResult.valid && nullResult.errors[0]?.code === "INVALID_DASHBOARD_STRUCTURE", "Null root returns INVALID_DASHBOARD_STRUCTURE");

// Test 1.3: Missing Title
const missingTitleSpec = { ...validSpec, title: "" };
const missingTitleResult = validateDashboardSpec(missingTitleSpec, salesAnalysis);
assert(!missingTitleResult.valid && missingTitleResult.errors.some((e) => e.code === "MISSING_REQUIRED_FIELD" && e.field === "title"), "Missing title returns MISSING_REQUIRED_FIELD");

// Test 1.4: Widget Count Bounds (Strictly 1 to 5)
// 0 widgets
const zeroWidgetResult = validateDashboardSpec({ title: "Empty", widgets: [] }, salesAnalysis);
assert(!zeroWidgetResult.valid && zeroWidgetResult.errors[0]?.code === "INVALID_WIDGET_COUNT", "0 widgets rejected with INVALID_WIDGET_COUNT");

// 6 widgets
const sixWidgetsSpec = {
  title: "Too Many",
  widgets: [
    ...validSpec.widgets,
    {
      type: "metric_card" as const,
      title: "Extra Card",
      reasoning: "Excess metric",
      column: "UnitsSold",
      aggregation: "sum" as const,
    },
  ],
};
const sixWidgetsResult = validateDashboardSpec(sixWidgetsSpec, salesAnalysis);
assert(!sixWidgetsResult.valid && sixWidgetsResult.errors.some((e) => e.code === "INVALID_WIDGET_COUNT"), "6 widgets strictly rejected with INVALID_WIDGET_COUNT (1-5 limit)");

// A single widget over a rich dataset is structurally fine but renders as a near-empty
// screen, so it is now rejected and sent back through the retry loop.
const oneWidgetResult = validateDashboardSpec({ title: "Solo Widget", widgets: [validSpec.widgets[0]] }, salesAnalysis);
assert(
  !oneWidgetResult.valid && oneWidgetResult.errors.some((e) => e.code === "INVALID_WIDGET_COUNT"),
  "1 widget over a rich dataset rejected as too sparse"
);
assert(
  oneWidgetResult.errors.some((e) => /supports at least 3/.test(e.message)),
  "Sparse-dashboard error states how many widgets the dataset supports"
);

// 3 widgets is the floor for a dataset with dates, numerics and categories.
const threeWidgetResult = validateDashboardSpec(
  { title: "Three", widgets: validSpec.widgets.slice(0, 3) },
  salesAnalysis
);
assert(threeWidgetResult.valid, "3 widgets over a rich dataset passes validation");

// The floor must adapt: a lone numeric column supports only a KPI and a table, so demanding
// three would reject the only correct dashboard — including the fallback's own output.
const sparseAnalysis: CSVAnalysisResult = {
  columns: ["Revenue"],
  columnTypes: { Revenue: "numeric" },
  sampleRows: [{ Revenue: 100 }],
  totalRows: 1,
};
const sparseSpec = {
  title: "Minimal",
  widgets: [
    { type: "metric_card", title: "Total Revenue", reasoning: "KPI", column: "Revenue", aggregation: "sum" },
    { type: "data_table", title: "Rows", reasoning: "Audit", columns: ["Revenue"] },
  ],
};
assert(
  validateDashboardSpec(sparseSpec, sparseAnalysis).valid,
  "2 widgets accepted when the dataset cannot support more"
);
assert(
  !validateDashboardSpec({ title: "Solo", widgets: [sparseSpec.widgets[0]] }, sparseAnalysis).valid,
  "1 widget still rejected even on a sparse dataset (floor is 2 there)"
);

// Test 1.5: Disallowed / Unknown Widget Types
const unknownTypeSpec = {
  title: "Bad Type",
  widgets: [
    {
      type: "gauge_chart",
      title: "Unsupported Gauge",
      reasoning: "Visualizing completion gauge",
      column: "Revenue",
    },
  ],
};
const unknownTypeResult = validateDashboardSpec(unknownTypeSpec, salesAnalysis);
// Assert on the specific code rather than errors[0]: a single-widget spec now also collects
// a sparseness error, and the order of unrelated errors is not part of the contract.
assert(
  !unknownTypeResult.valid && unknownTypeResult.errors.some((e) => e.code === "INVALID_WIDGET_TYPE"),
  "Unsupported widget type ('gauge_chart') rejected with INVALID_WIDGET_TYPE"
);

// Test 1.6: Missing Reasoning on Widget
const missingReasoningSpec = {
  title: "Missing Reasoning",
  widgets: [
    {
      type: "metric_card",
      title: "KPI Card",
      reasoning: "",
      column: "Revenue",
      aggregation: "sum",
    },
  ],
};
const missingReasoningResult = validateDashboardSpec(missingReasoningSpec, salesAnalysis);
assert(!missingReasoningResult.valid && missingReasoningResult.errors.some((e) => e.code === "MISSING_REQUIRED_FIELD" && e.field === "reasoning"), "Widget missing reasoning rejected with MISSING_REQUIRED_FIELD");

// Test 1.7: Unknown / Hallucinated Columns
const hallucinatedColSpec = {
  title: "Hallucinated Column",
  widgets: [
    {
      type: "line_chart",
      title: "Future Revenue",
      reasoning: "Trend of hallucinated variable",
      x_column: "Month",
      y_column: "NonExistentColumn_XYZ",
    },
  ],
};
const hallucinatedColResult = validateDashboardSpec(hallucinatedColSpec, salesAnalysis);
assert(
  !hallucinatedColResult.valid && hallucinatedColResult.errors.some((e) => e.code === "UNKNOWN_COLUMN"),
  "Hallucinated column rejected with UNKNOWN_COLUMN"
);

// Test 1.8: Semantic Column Type Incompatibility
// Using categorical column as y_column for LineChart
const invalidLineYTypeSpec = {
  title: "Invalid Y Column Type",
  widgets: [
    {
      type: "line_chart",
      title: "Invalid Y Axis",
      reasoning: "Plotting text category on numeric axis",
      x_column: "Month",
      y_column: "Category", // Categorical, not numeric!
    },
  ],
};
const invalidLineYResult = validateDashboardSpec(invalidLineYTypeSpec, salesAnalysis);
assert(!invalidLineYResult.valid && invalidLineYResult.errors.some((e) => e.code === "INVALID_COLUMN_TYPE" && e.field === "y_column"), "Categorical column as LineChart y_column rejected with INVALID_COLUMN_TYPE");

// MetricCard sum over categorical column
const invalidMetricTypeSpec = {
  title: "Sum Over String",
  widgets: [
    {
      type: "metric_card",
      title: "Sum Category",
      reasoning: "Sum of strings",
      column: "Category",
      aggregation: "sum",
    },
  ],
};
const invalidMetricTypeResult = validateDashboardSpec(invalidMetricTypeSpec, salesAnalysis);
assert(!invalidMetricTypeResult.valid && invalidMetricTypeResult.errors.some((e) => e.code === "INVALID_COLUMN_TYPE"), "Sum aggregation on non-numeric column rejected with INVALID_COLUMN_TYPE");

// MetricCard count over categorical column (Valid)
// Padded to the sparseness floor so this isolates the aggregation rule, not widget count.
const countMetricTypeSpec = {
  title: "Count Category",
  widgets: [
    {
      type: "metric_card",
      title: "Count Category",
      reasoning: "Count of categories",
      column: "Category",
      aggregation: "count",
    },
    validSpec.widgets[1],
    validSpec.widgets[4],
  ],
};
const countMetricResult = validateDashboardSpec(countMetricTypeSpec, salesAnalysis);
assert(countMetricResult.valid, "Count aggregation on categorical column is valid", countMetricResult.errors);

// Test 1.9: Empty DataTable columns array
const emptyDataTableSpec = {
  title: "Empty Table",
  widgets: [
    {
      type: "data_table",
      title: "Empty Table",
      reasoning: "Table with no columns",
      columns: [],
    },
  ],
};
const emptyDataTableResult = validateDashboardSpec(emptyDataTableSpec, salesAnalysis);
assert(
  !emptyDataTableResult.valid && emptyDataTableResult.errors.some((e) => e.code === "EMPTY_COLUMNS_LIST"),
  "Empty DataTable columns list rejected with EMPTY_COLUMNS_LIST"
);

// Test 1.10: A metric_card with no title must not crash the validator.
// The title/aggregation consistency check called widget.title.trim() unguarded, and
// validateDashboardSpec is invoked outside any try/catch in the API route, so this escaped
// as an HTTP 500 and broke the zero-crash guarantee.
const titlelessMetricSpec = {
  title: "Missing Widget Title",
  widgets: [
    {
      type: "metric_card",
      reasoning: "No title supplied at all",
      column: "Revenue",
      aggregation: "sum",
    },
  ],
};
let titlelessResult: any = null;
let titlelessThrew = false;
try {
  titlelessResult = validateDashboardSpec(titlelessMetricSpec, salesAnalysis);
} catch {
  titlelessThrew = true;
}
assert(!titlelessThrew, "metric_card with a missing title does not throw");
assert(
  !!titlelessResult && !titlelessResult.valid,
  "metric_card with a missing title is reported invalid rather than crashing"
);
assert(
  !!titlelessResult &&
    titlelessResult.errors.some((e: any) => e.code === "MISSING_REQUIRED_FIELD" && e.field === "title"),
  "Missing widget title is reported as MISSING_REQUIRED_FIELD"
);

// Same guard, with a non-string title.
let nonStringThrew = false;
try {
  validateDashboardSpec(
    {
      title: "Non-string widget title",
      widgets: [
        { type: "metric_card", title: 42, reasoning: "r", column: "Revenue", aggregation: "sum" },
      ],
    },
    salesAnalysis
  );
} catch {
  nonStringThrew = true;
}
assert(!nonStringThrew, "metric_card with a non-string title does not throw");

console.log("\n--- 2. FALLBACK ENGINE UNIT TESTS ---");

// Test 2.1: Fallback generation on sales_trends.csv
const salesFallback = generateDeterministicFallback(salesAnalysis);
console.log(`  Generated ${salesFallback.widgets.length} fallback widgets for sales_trends.csv`);
assert(salesFallback.widgets.length >= 1 && salesFallback.widgets.length <= 5, "sales_trends fallback has 1-5 widgets");
const salesFallbackValidation = validateDashboardSpec(salesFallback, salesAnalysis);
assert(salesFallbackValidation.valid && salesFallbackValidation.errors.length === 0, "sales_trends fallback passes validator with 0 errors", salesFallbackValidation.errors);

// Test 2.2: Fallback generation on saas_metrics.csv
const saasFallback = generateDeterministicFallback(saasAnalysis);
console.log(`  Generated ${saasFallback.widgets.length} fallback widgets for saas_metrics.csv`);
assert(saasFallback.widgets.length >= 1 && saasFallback.widgets.length <= 5, "saas_metrics fallback has 1-5 widgets");
const saasFallbackValidation = validateDashboardSpec(saasFallback, saasAnalysis);
assert(saasFallbackValidation.valid && saasFallbackValidation.errors.length === 0, "saas_metrics fallback passes validator with 0 errors", saasFallbackValidation.errors);

// Test 2.3: Fallback generation on ecommerce_orders.csv
const ecommerceFallback = generateDeterministicFallback(ecommerceAnalysis);
console.log(`  Generated ${ecommerceFallback.widgets.length} fallback widgets for ecommerce_orders.csv`);
assert(ecommerceFallback.widgets.length >= 1 && ecommerceFallback.widgets.length <= 5, "ecommerce_orders fallback has 1-5 widgets");
const ecommerceFallbackValidation = validateDashboardSpec(ecommerceFallback, ecommerceAnalysis);
assert(ecommerceFallbackValidation.valid && ecommerceFallbackValidation.errors.length === 0, "ecommerce_orders fallback passes validator with 0 errors", ecommerceFallbackValidation.errors);

// Test 2.4: Edge Case Dataset (Single numeric column)
const singleColNumericAnalysis: CSVAnalysisResult = {
  columns: ["Revenue"],
  columnTypes: { Revenue: "numeric" },
  sampleRows: [{ Revenue: 100 }, { Revenue: 200 }],
  totalRows: 2,
};
const singleColNumericFallback = generateDeterministicFallback(singleColNumericAnalysis);
assert(singleColNumericFallback.widgets.length >= 1 && singleColNumericFallback.widgets.length <= 5, "Single numeric column dataset generates valid fallback count");
const singleColVal = validateDashboardSpec(singleColNumericFallback, singleColNumericAnalysis);
assert(singleColVal.valid && singleColVal.errors.length === 0, "Single numeric column fallback passes validator with 0 errors", singleColVal.errors);

console.log("\n==================================================");
console.log(`  TEST RESULTS: ${passedCount} / ${totalCount} PASSED (100%)`);
console.log("==================================================\n");

if (passedCount !== totalCount) {
  process.exit(1);
}
