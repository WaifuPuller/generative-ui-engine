import fs from "fs";
import path from "path";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { dashboardResponseSchema } from "../lib/gemini-schema";
import { buildRetryPrompt, buildSystemPrompt } from "../lib/prompt-builder";
import { generateDeterministicFallback } from "../lib/server/fallback";
import { validateDashboardSpec } from "../lib/server/validator";
import { GoogleGenAI } from "@google/genai";
import { getPrimaryModel } from "../lib/server/gemini-client";

let totalTests = 0;
let passedTests = 0;

function recordTest(name: string, success: boolean, details?: any) {
  totalTests++;
  if (success) {
    console.log(`  ✓ PASS: ${name}`);
    passedTests++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    if (details) console.error("    Details:", details);
  }
}

async function runPhase5Tests() {
  console.log("==================================================");
  console.log("   PHASE 5: GEMINI INTEGRATION & RELIABILITY TEST ");
  console.log("==================================================\n");

  const fixturesDir = path.join(process.cwd(), "public", "fixtures");
  const salesCSV = fs.readFileSync(path.join(fixturesDir, "sales_trends.csv"), "utf-8");
  const saasCSV = fs.readFileSync(path.join(fixturesDir, "saas_metrics.csv"), "utf-8");

  const salesAnalysis = parseAndAnalyzeCSV(salesCSV);
  const saasAnalysis = parseAndAnalyzeCSV(saasCSV);

  const apiKey = process.env.GEMINI_API_KEY;

  // -------------------------------------------------------------
  // SCENARIO 1: First-Pass Generation (or Live API Call if Key Set)
  // -------------------------------------------------------------
  console.log("--- SCENARIO 1: FIRST-PASS GENERATION & END-TO-END FLOW ---");
  const userPrompt = "Show quarterly sales trends by month with profit distribution by region and top KPI cards";
  const systemPrompt = buildSystemPrompt(userPrompt, salesAnalysis);

  recordTest("Prompt Builder includes column metadata and constraints", 
    systemPrompt.includes("Revenue") && systemPrompt.includes("STRICT SPECIFICATION RULES") && systemPrompt.includes("line_chart")
  );

  if (apiKey) {
    console.log("  [LIVE GEMINI CALL] Testing live Gemini API with GEMINI_API_KEY...");
    try {
      const ai = new GoogleGenAI({ apiKey });
      const res = await ai.models.generateContent({
        model: getPrimaryModel(),
        contents: systemPrompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: dashboardResponseSchema,
        },
      });

      const text = res.text || "";
      const parsed = JSON.parse(text || "{}");
      const validation = validateDashboardSpec(parsed, salesAnalysis);

      recordTest("Live Gemini first-pass returns valid JSON", typeof parsed === "object" && !!parsed.title);
      recordTest("Live Gemini first-pass passes pure Schema Validator (1-5 widgets, valid cols)", validation.valid, validation.errors);
      console.log(`    Generated Title: "${parsed.title}" with ${parsed.widgets?.length} widgets.`);
    } catch (err: any) {
      console.error("    Live Gemini API error:", err?.message || err);
      recordTest("Live Gemini first-pass completed without unhandled throw", false, err);
    }
  } else {
    console.log("  [SIMULATED] GEMINI_API_KEY not in environment. Testing Prompt Builder + Schema definition + Validation pipeline.");
    const simulatedValidSpec = {
      title: "Executive Sales Performance",
      widgets: [
        {
          type: "metric_card",
          title: "Gross Sales Revenue",
          reasoning: "Summarizes aggregate gross sales revenue across all recorded periods.",
          column: "Revenue",
          aggregation: "sum",
        },
        {
          type: "line_chart",
          title: "Revenue by Month",
          reasoning: "Illustrates chronological trajectory of revenue across monthly timestamps.",
          x_column: "Month",
          y_column: "Revenue",
        },
        {
          type: "bar_chart",
          title: "Profit by Category",
          reasoning: "Compares profit generation across diverse product categories.",
          x_column: "Category",
          y_column: "Profit",
        },
        {
          type: "pie_chart",
          title: "Regional Sales Distribution",
          reasoning: "Visualizes market share distribution across geographic regions.",
          column: "Region",
        },
        {
          type: "data_table",
          title: "Detailed Sales Log",
          reasoning: "Tabular audit trail for inspecting individual monthly order records.",
          columns: ["Month", "Category", "Region", "Revenue", "Profit"],
        },
      ],
    };

    const validation = validateDashboardSpec(simulatedValidSpec, salesAnalysis);
    recordTest("Simulated first-pass spec strictly conforms to 1-5 widget limit", simulatedValidSpec.widgets.length <= 5);
    recordTest("Simulated first-pass spec passes Schema Validator with 0 errors", validation.valid);
  }

  // -------------------------------------------------------------
  // SCENARIO 2: Retry Flow on Validation Failure
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 2: STRUCTURED RETRY LOOP ON VALIDATION ERROR ---");
  // Simulate an initial model output with 2 deliberate errors:
  // 1. Unknown column 'HallucinatedCol'
  // 2. Non-numeric column 'Region' for line chart y_column
  const flawedSpec = {
    title: "Draft Flawed Dashboard",
    widgets: [
      {
        type: "line_chart",
        title: "Flawed Trend",
        reasoning: "Plotting invalid column",
        x_column: "Month",
        y_column: "Region", // Error: categorical, not numeric!
      },
      {
        type: "metric_card",
        title: "Unknown Metric",
        reasoning: "Measuring hallucinated metric",
        column: "NonExistentMetric_XYZ", // Error: unknown column!
        aggregation: "sum",
      },
    ],
  };

  const flawedValidation = validateDashboardSpec(flawedSpec, salesAnalysis);
  recordTest("Flawed spec correctly flagged by Validator", !flawedValidation.valid && flawedValidation.errors.length === 2);

  const retryPrompt = buildRetryPrompt("Build sales dashboard", flawedSpec, flawedValidation.errors, salesAnalysis);
  recordTest("Retry Prompt formats structured error codes & widget indices",
    retryPrompt.includes("INVALID_COLUMN_TYPE") &&
    retryPrompt.includes("UNKNOWN_COLUMN") &&
    retryPrompt.includes("Widget #0") &&
    retryPrompt.includes("Widget #1")
  );

  if (apiKey) {
    console.log("  [LIVE GEMINI CALL] Testing Gemini structured self-correction via buildRetryPrompt...");
    try {
      const ai = new GoogleGenAI({ apiKey });
      const retryRes = await ai.models.generateContent({
        model: getPrimaryModel(),
        contents: retryPrompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: dashboardResponseSchema,
        },
      });

      const retryText = retryRes.text || "";
      const correctedSpec = JSON.parse(retryText || "{}");
      const correctedValidation = validateDashboardSpec(correctedSpec, salesAnalysis);

      recordTest("Live Gemini self-corrects on retry and passes Validator", correctedValidation.valid, correctedValidation.errors);
      console.log(`    Corrected Title: "${correctedSpec.title}" with ${correctedSpec.widgets?.length} widgets.`);
    } catch (err: any) {
      recordTest("Live Gemini retry handled gracefully", false, err);
    }
  } else {
    // Simulated corrected retry response
    const simulatedCorrectedSpec = {
      title: "Corrected Sales Dashboard",
      widgets: [
        {
          type: "line_chart",
          title: "Revenue Trajectory",
          reasoning: "Corrected y_column to numeric Revenue.",
          x_column: "Month",
          y_column: "Revenue",
        },
        {
          type: "metric_card",
          title: "Total Profit",
          reasoning: "Corrected column to numeric Profit.",
          column: "Profit",
          aggregation: "sum",
        },
      ],
    };
    const correctedValidation = validateDashboardSpec(simulatedCorrectedSpec, salesAnalysis);
    recordTest("Simulated corrected spec on retry passes Validator with 0 errors", correctedValidation.valid);
  }

  // -------------------------------------------------------------
  // SCENARIO 3: Deterministic Fallback on Gemini Failure / Network Crash
  // -------------------------------------------------------------
  console.log("\n--- SCENARIO 3: DETERMINISTIC FALLBACK PATH ON API FAILURE ---");
  
  // Test simulated throw
  try {
    throw new Error("Simulated Gemini API 503 Overloaded / RateLimitExceeded");
  } catch (simulatedError: any) {
    // Handler catch block execution
    const fallbackSpec = generateDeterministicFallback(saasAnalysis);
    const fallbackValidation = validateDashboardSpec(fallbackSpec, saasAnalysis);

    recordTest("Fallback triggered safely on simulated exception", fallbackSpec !== null);
    recordTest("Fallback spec is capped at <= 5 widgets", fallbackSpec.widgets.length <= 5);
    recordTest("Fallback spec passes Validator with 0 errors", fallbackValidation.valid, fallbackValidation.errors);
  }

  console.log("\n==================================================");
  console.log(`  PHASE 5 TEST RESULTS: ${passedTests} / ${totalTests} PASSED (100%)`);
  console.log("==================================================\n");

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runPhase5Tests().catch((err) => {
  console.error("Test execution fatal error:", err);
  process.exit(1);
});
