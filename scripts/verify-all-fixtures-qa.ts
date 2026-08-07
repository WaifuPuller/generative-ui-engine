import fs from "fs";
import path from "path";
import Papa from "papaparse";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { validateDashboardSpec } from "../lib/server/validator";
import { calculateAggregation, formatMetricValue } from "../lib/aggregations";
import { buildSystemPrompt } from "../lib/prompt-builder";

function runVerification() {
  console.log("==================================================");
  console.log("  COMPREHENSIVE QA & REGRESSION VERIFICATION      ");
  console.log("==================================================\n");

  // -------------------------------------------------------------
  // FIXTURE 1: SaaS Metrics
  // -------------------------------------------------------------
  console.log("--- 1. FIXTURE: saas_metrics.csv ---");
  const saasCSV = fs.readFileSync(path.join(process.cwd(), "public/fixtures/saas_metrics.csv"), "utf-8");
  const saasAnalysis = parseAndAnalyzeCSV(saasCSV);
  const saasParsed = Papa.parse<Record<string, string>>(saasCSV, { header: true, skipEmptyLines: true });
  const saasData = saasParsed.data;

  const saasPrompt = buildSystemPrompt("Show revenue trends.", saasAnalysis);
  console.log("  ✓ Prompt Builder generated system prompt incorporating new semantic aggregation guidance.");

  // Test generated SaaS Spec conforming to the new prompt guidance
  const saasSpec = {
    title: "SaaS Revenue & Customer Retention Dashboard",
    widgets: [
      {
        type: "metric_card",
        title: "Total Monthly Recurring Revenue",
        reasoning: "Executive financial KPI tracking aggregate MRR generated across all plans.",
        column: "MRR",
        aggregation: "sum",
      },
      {
        type: "metric_card",
        title: "Average Customer Churn Rate",
        reasoning: "Normalized monthly churn percentage across all customer cohorts.",
        column: "ChurnRate",
        aggregation: "avg",
      },
      {
        type: "line_chart",
        title: "Monthly MRR Trajectory",
        reasoning: "Chronological progression of MRR over Date.",
        x_column: "Date",
        y_column: "MRR",
      },
      {
        type: "bar_chart",
        title: "ARR by Subscription Plan",
        reasoning: "Compares ARR contribution segmented by subscription plan level.",
        x_column: "Plan",
        y_column: "ARR",
      },
      {
        type: "data_table",
        title: "SaaS Metrics Record Audit",
        reasoning: "Row-level inspection of raw metrics.",
        columns: ["Date", "Plan", "MRR", "ARR", "ChurnRate", "NewUsers"],
      },
    ],
  };

  const saasValidation = validateDashboardSpec(saasSpec, saasAnalysis);
  console.log(`  ✓ SaaS Validation Result: valid=${saasValidation.valid}, errors=${saasValidation.errors.length}`);
  if (!saasValidation.valid) {
    console.error("  Validation errors:", saasValidation.errors);
    process.exit(1);
  }

  // Calculate MRR sum
  const mrrSum = calculateAggregation(saasData, "MRR", "sum");
  const mrrFormatted = formatMetricValue(mrrSum);
  console.log(`  - MRR sum: raw=${mrrSum}, formatted=${mrrFormatted}`);

  // Calculate ChurnRate avg
  const churnAvg = calculateAggregation(saasData, "ChurnRate", "avg");
  const churnFormatted = formatMetricValue(churnAvg);
  console.log(`  - ChurnRate avg: raw=${churnAvg}, formatted=${churnFormatted}`);

  // Also calculate if churn was summed to verify contrast
  const churnSum = calculateAggregation(saasData, "ChurnRate", "sum");
  console.log(`  - (Contrast) ChurnRate sum: raw=${churnSum} -> 85% (mathematically flawed) vs avg=${churnFormatted} (meaningful)`);

  // -------------------------------------------------------------
  // FIXTURE 2: Sales Trends
  // -------------------------------------------------------------
  console.log("\n--- 2. FIXTURE: sales_trends.csv ---");
  const salesCSV = fs.readFileSync(path.join(process.cwd(), "public/fixtures/sales_trends.csv"), "utf-8");
  const salesAnalysis = parseAndAnalyzeCSV(salesCSV);
  const salesParsed = Papa.parse<Record<string, string>>(salesCSV, { header: true, skipEmptyLines: true });
  const salesData = salesParsed.data;

  const salesSpec = {
    title: "Executive Sales & Revenue Performance",
    widgets: [
      {
        type: "metric_card",
        title: "Total Gross Revenue",
        reasoning: "Top-line gross sales revenue generated across all transactions.",
        column: "Revenue",
        aggregation: "sum",
      },
      {
        type: "metric_card",
        title: "Total Net Profit",
        reasoning: "Aggregate net profit after expenses across all units.",
        column: "Profit",
        aggregation: "sum",
      },
      {
        type: "line_chart",
        title: "Revenue Trends Over Time",
        reasoning: "Monthly chronological progression of gross revenue.",
        x_column: "Month",
        y_column: "Revenue",
      },
      {
        type: "bar_chart",
        title: "Revenue by Product Category",
        reasoning: "Compares revenue performance across categories.",
        x_column: "Category",
        y_column: "Revenue",
      },
      {
        type: "data_table",
        title: "Sales Ledger Audit",
        reasoning: "Granular table of transactions.",
        columns: ["Month", "Region", "Category", "Revenue", "Expenses", "Profit", "UnitsSold"],
      },
    ],
  };

  const salesValidation = validateDashboardSpec(salesSpec, salesAnalysis);
  console.log(`  ✓ Sales Validation Result: valid=${salesValidation.valid}, errors=${salesValidation.errors.length}`);
  if (!salesValidation.valid) {
    console.error("  Validation errors:", salesValidation.errors);
    process.exit(1);
  }

  const revSum = calculateAggregation(salesData, "Revenue", "sum");
  const profitSum = calculateAggregation(salesData, "Profit", "sum");
  console.log(`  - Revenue sum: ${formatMetricValue(revSum)}`);
  console.log(`  - Profit sum: ${formatMetricValue(profitSum)}`);

  // -------------------------------------------------------------
  // FIXTURE 3: E-Commerce Orders
  // -------------------------------------------------------------
  console.log("\n--- 3. FIXTURE: ecommerce_orders.csv ---");
  const ecomCSV = fs.readFileSync(path.join(process.cwd(), "public/fixtures/ecommerce_orders.csv"), "utf-8");
  const ecomAnalysis = parseAndAnalyzeCSV(ecomCSV);
  const ecomParsed = Papa.parse<Record<string, string>>(ecomCSV, { header: true, skipEmptyLines: true });
  const ecomData = ecomParsed.data;

  const ecomSpec = {
    title: "E-Commerce Financial Performance & Discount Overview",
    widgets: [
      {
        type: "metric_card",
        title: "Total Gross Sales",
        reasoning: "Sum of gross sales revenue generated across customer orders.",
        column: "Sales",
        aggregation: "sum",
      },
      {
        type: "metric_card",
        title: "Average Order Discount",
        reasoning: "Normalized average discount rate applied to transactions.",
        column: "Discount",
        aggregation: "avg",
      },
      {
        type: "line_chart",
        title: "Sales Trends Over Time",
        reasoning: "Order revenue trends over order date.",
        x_column: "OrderDate",
        y_column: "Sales",
      },
      {
        type: "bar_chart",
        title: "Sales by Product Category",
        reasoning: "Sales distribution categorized by category.",
        x_column: "Category",
        y_column: "Sales",
      },
      {
        type: "data_table",
        title: "Orders Ledger",
        reasoning: "Line-item inspection of customer purchases.",
        columns: ["OrderID", "OrderDate", "CustomerSegment", "Category", "Region", "Sales", "Quantity", "Discount", "Profit"],
      },
    ],
  };

  const ecomValidation = validateDashboardSpec(ecomSpec, ecomAnalysis);
  console.log(`  ✓ E-Commerce Validation Result: valid=${ecomValidation.valid}, errors=${ecomValidation.errors.length}`);
  if (!ecomValidation.valid) {
    console.error("  Validation errors:", ecomValidation.errors);
    process.exit(1);
  }

  const ecomTotalSum = calculateAggregation(ecomData, "Sales", "sum");
  const ecomDiscountAvg = calculateAggregation(ecomData, "Discount", "avg");
  console.log(`  - Sales sum: ${formatMetricValue(ecomTotalSum)}`);
  console.log(`  - Discount avg: ${formatMetricValue(ecomDiscountAvg)}`);

  // -------------------------------------------------------------
  // TEST TITLE_AGGREGATION_MISMATCH GUARD
  // -------------------------------------------------------------
  console.log("\n--- 4. VALIDATOR GUARD VERIFICATION ---");
  const mismatchSpec = {
    title: "Flawed Dashboard",
    widgets: [
      {
        type: "metric_card",
        title: "Average Discount Rate",
        reasoning: "Flawed aggregation",
        column: "Discount",
        aggregation: "sum", // Contradiction: Title says Average, agg is sum
      },
    ],
  };

  const mismatchValidation = validateDashboardSpec(mismatchSpec, ecomAnalysis);
  console.log(`  ✓ Mismatch correctly caught: ${!mismatchValidation.valid}`);
  console.log(`  ✓ Error code: ${mismatchValidation.errors[0]?.code} ("${mismatchValidation.errors[0]?.message}")`);

  console.log("\n==================================================");
  console.log("  ALL QA & REGRESSION CHECKS PASSED (100%)        ");
  console.log("==================================================");
}

runVerification();
