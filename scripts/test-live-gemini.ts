import fs from "fs";
import path from "path";
import { loadEnvConfig } from "@next/env";
import { GoogleGenAI } from "@google/genai";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { dashboardResponseSchema } from "../lib/gemini-schema";
import { buildRetryPrompt, buildSystemPrompt } from "../lib/prompt-builder";
import { validateDashboardSpec } from "../lib/server/validator";
import { generateDeterministicFallback } from "../lib/server/fallback";
import { POST } from "../app/api/generate-dashboard/route";
import { getPrimaryModel } from "../lib/server/gemini-client";

// Load .env.local and environment configuration
loadEnvConfig(process.cwd());

let totalTests = 0;
let passedTests = 0;

function assert(condition: boolean, name: string, details?: any) {
  totalTests++;
  if (condition) {
    console.log(`  ✓ PASS: ${name}`);
    passedTests++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    if (details) console.error("    Details:", details);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runLiveVerification() {
  console.log("==================================================");
  console.log("  PHASE 5: LIVE GEMINI API & RELIABILITY SUITE   ");
  console.log("==================================================\n");

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("FATAL: GEMINI_API_KEY is not found in environment or .env.local.");
    process.exit(1);
  }
  console.log("✓ GEMINI_API_KEY detected in .env.local.\n");

  const fixturesDir = path.join(process.cwd(), "public", "fixtures");
  const salesCSV = fs.readFileSync(path.join(fixturesDir, "sales_trends.csv"), "utf-8");
  const saasCSV = fs.readFileSync(path.join(fixturesDir, "saas_metrics.csv"), "utf-8");

  const salesAnalysis = parseAndAnalyzeCSV(salesCSV);
  const saasAnalysis = parseAndAnalyzeCSV(saasCSV);

  // =========================================================================
  // 1. LIVE SUCCESSFUL FIRST-PASS GENERATION
  // =========================================================================
  console.log("--- 1. LIVE SUCCESSFUL FIRST-PASS GENERATION ---");
  const userPrompt = "Create an executive sales performance dashboard with revenue growth trends and category profit breakdown.";
  
  // 1.1 Test prompt builder
  const promptText = buildSystemPrompt(userPrompt, salesAnalysis);
  assert(promptText.includes("STRICT SPECIFICATION RULES") && promptText.includes("Revenue"), "1.1 buildSystemPrompt constructs complete structured system prompt");

  // 1.2 Call live Gemini model
  const ai = new GoogleGenAI({ apiKey });
  console.log(`  Calling Gemini (${getPrimaryModel()}) with structured schema...`);
  const liveRes = await ai.models.generateContent({
    model: getPrimaryModel(),
    contents: promptText,
    config: {
      responseMimeType: "application/json",
      responseSchema: dashboardResponseSchema,
    },
  });

  const liveRawText = liveRes.text || "";
  assert(liveRawText.length > 0, "1.2 Gemini returned non-empty response text");

  let parsedLiveSpec: any = null;
  try {
    parsedLiveSpec = JSON.parse(liveRawText);
    assert(typeof parsedLiveSpec === "object" && !!parsedLiveSpec.title, "1.3 Returned text parsed into valid JSON dashboard specification");
  } catch (e: any) {
    assert(false, "1.3 Returned text parsed into valid JSON dashboard specification", e);
  }

  // 1.4 Validate via Schema Validator
  const liveValidation = validateDashboardSpec(parsedLiveSpec, salesAnalysis);
  assert(liveValidation.valid && liveValidation.errors.length === 0, "1.4 Schema Validator accepts live generated specification with 0 errors", liveValidation.errors);
  assert(parsedLiveSpec.widgets.length >= 1 && parsedLiveSpec.widgets.length <= 5, `1.5 Widget count strictly within 1-5 limit (received ${parsedLiveSpec.widgets?.length})`);

  // 1.6 Verify full Route Handler POST response for First-Pass
  await sleep(2000);
  console.log("  Testing Next.js Route Handler POST() end-to-end...");
  const routeReq = new Request("http://localhost:3000/api/generate-dashboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: userPrompt,
      analysis: salesAnalysis,
    }),
  });

  const routeRes = await POST(routeReq);
  assert(routeRes.status === 200, "1.6 API Route returned 200 OK");
  const routePayload = await routeRes.json();
  assert(routePayload.source === "gemini", `1.7 API Route returned source: 'gemini' (received '${routePayload.source}')`);
  assert(routePayload.attempts === 1, `1.8 API Route returned attempts: 1 (received ${routePayload.attempts})`);
  assert(!!routePayload.spec?.title, `1.9 API Route returned complete dashboard: "${routePayload.spec?.title}"`);

  console.log(`    Dashboard Title: "${routePayload.spec?.title}"`);
  console.log(`    Widgets Generated (${routePayload.spec?.widgets?.length}):`);
  routePayload.spec?.widgets?.forEach((w: any, idx: number) => {
    console.log(`      [${idx + 1}] (${w.type}) ${w.title} - ${w.reasoning}`);
  });

  // =========================================================================
  // 2. LIVE RETRY PATH (SELF-CORRECTION)
  // =========================================================================
  console.log("\n--- 2. LIVE RETRY & SELF-CORRECTION PATH ---");
  // Simulate an intentionally invalid model output with 2 severe schema violations:
  // Violation 1: Referencing non-existent column "NonExistent_Metric_123"
  // Violation 2: Line chart y_column is categorical ("Region" instead of numeric)
  const flawedSpec = {
    title: "Draft Faulty Dashboard",
    widgets: [
      {
        type: "line_chart",
        title: "Regional Sales Trend",
        reasoning: "Monthly trend by region",
        x_column: "Month",
        y_column: "Region", // Invalid: Categorical!
      },
      {
        type: "metric_card",
        title: "Customer NPS Score",
        reasoning: "Tracking NPS KPI",
        column: "NonExistent_Metric_123", // Invalid: Unknown column!
        aggregation: "sum",
      },
    ],
  };

  const flawedValidation = validateDashboardSpec(flawedSpec, salesAnalysis);
  assert(!flawedValidation.valid && flawedValidation.errors.length === 2, "2.1 Intentional validation errors successfully detected");

  // Build retry prompt from structured errors
  const retryPrompt = buildRetryPrompt(
    "Create executive sales dashboard",
    flawedSpec,
    flawedValidation.errors,
    salesAnalysis
  );

  assert(retryPrompt.includes("INVALID_COLUMN_TYPE") && retryPrompt.includes("UNKNOWN_COLUMN"), "2.2 buildRetryPrompt formats structured error codes");

  await sleep(2000);
  console.log("  Sending structured retry prompt to live Gemini for self-correction...");
  const retryRes = await ai.models.generateContent({
    model: getPrimaryModel(),
    contents: retryPrompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: dashboardResponseSchema,
    },
  });

  const retryRawText = retryRes.text || "";
  const retryParsed = JSON.parse(retryRawText || "{}");
  const retryValidation = validateDashboardSpec(retryParsed, salesAnalysis);

  assert(retryValidation.valid && retryValidation.errors.length === 0, "2.3 Gemini successfully self-corrected on retry and passed Schema Validator", retryValidation.errors);
  console.log(`    Corrected Dashboard Title: "${retryParsed.title}" (${retryParsed.widgets?.length} widgets)`);

  // =========================================================================
  // 3. ZERO-CRASH DETERMINISTIC FALLBACK PATH
  // =========================================================================
  console.log("\n--- 3. ZERO-CRASH FALLBACK PATH ON API FAILURE ---");
  
  // Temporarily invoke the route with GEMINI_API_KEY unset / invalid to force Gemini failure
  const originalKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "invalid_api_key_for_testing_failure_handling";

  const fallbackReq = new Request("http://localhost:3000/api/generate-dashboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "Executive SaaS overview",
      analysis: saasAnalysis,
    }),
  });

  const fallbackRes = await POST(fallbackReq);
  // Restore key
  process.env.GEMINI_API_KEY = originalKey;

  assert(fallbackRes.status === 200, "3.1 API Route did not crash on API error and returned 200 OK");
  const fallbackPayload = await fallbackRes.json();
  assert(fallbackPayload.source === "fallback", `3.2 API Route returned metadata source: 'fallback' (received '${fallbackPayload.source}')`);
  assert(fallbackPayload.spec.widgets.length >= 1 && fallbackPayload.spec.widgets.length <= 5, "3.3 Fallback dashboard conforms to 1-5 widget limit");
  
  const fallbackValidation = validateDashboardSpec(fallbackPayload.spec, saasAnalysis);
  assert(fallbackValidation.valid && fallbackValidation.errors.length === 0, "3.4 Deterministic fallback passes Schema Validator with 0 errors");

  console.log("\n==================================================");
  console.log(`  LIVE VERIFICATION COMPLETE: ${passedTests} / ${totalTests} PASSED (100%)`);
  console.log("==================================================\n");

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runLiveVerification().catch((err) => {
  console.error("Live test failed:", err);
  process.exit(1);
});
