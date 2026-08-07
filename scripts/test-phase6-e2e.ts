import fs from "fs";
import path from "path";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { POST } from "../app/api/generate-dashboard/route";
import { validateDashboardSpec } from "../lib/server/validator";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx !== -1) {
        const key = trimmed.slice(0, idx).trim();
        const val = trimmed.slice(idx + 1).trim();
        process.env[key] = val;
      }
    }
  }
}

loadEnvLocal();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface TestCase {
  datasetName: string;
  fixtureFile: string;
  prompt: string;
  expectedKeywords: string[];
}

const TEST_CASES: TestCase[] = [
  {
    datasetName: "Sales & Financial Trends",
    fixtureFile: "sales_trends.csv",
    prompt: "Show revenue trends and high level financial KPIs.",
    expectedKeywords: ["Revenue", "Profit", "Sales"],
  },
  {
    datasetName: "SaaS Product Metrics",
    fixtureFile: "saas_metrics.csv",
    prompt: "Summarize business performance and user growth.",
    expectedKeywords: ["MRR", "Signups", "Churn"],
  },
  {
    datasetName: "E-Commerce Orders",
    fixtureFile: "ecommerce_orders.csv",
    prompt: "Compare categories and show executive order volume breakdown.",
    expectedKeywords: ["Category", "TotalAmount", "Discount"],
  },
  {
    datasetName: "Sales & Financial Trends",
    fixtureFile: "sales_trends.csv",
    prompt: "Give me an executive dashboard.",
    expectedKeywords: ["Executive", "Overview", "Financial"],
  },
];

async function runPhase6Verification() {
  console.log("\n==================================================");
  console.log("   PHASE 6: END-TO-END APPLICATION VERIFICATION   ");
  console.log("==================================================\n");

  let totalTests = 0;
  let passedTests = 0;

  for (let i = 0; i < TEST_CASES.length; i++) {
    const tc = TEST_CASES[i];
    console.log(`\n--- Test Case ${i + 1}/${TEST_CASES.length}: ${tc.datasetName} ---`);
    console.log(`  Prompt: "${tc.prompt}"`);

    // 1. Ingest and Analyze CSV
    totalTests++;
    const filePath = path.join(process.cwd(), "public", "fixtures", tc.fixtureFile);
    if (!fs.existsSync(filePath)) {
      console.log(`  ✗ FAIL: Fixture file not found at ${filePath}`);
      continue;
    }
    const csvContent = fs.readFileSync(filePath, "utf-8");
    const analysis = parseAndAnalyzeCSV(csvContent);
    if (analysis.columns.length > 0 && analysis.totalRows > 0) {
      console.log(`  ✓ PASS: 1. CSV Analyzer parsed ${analysis.columns.length} columns & ${analysis.totalRows} rows`);
      passedTests++;
    } else {
      console.log("  ✗ FAIL: CSV Analyzer failed to extract columns/rows.");
      continue;
    }

    // 2. Call API Route Handler POST()
    totalTests++;
    await sleep(2500); // Guard to prevent quota spikes
    const mockRequest = new Request("http://localhost:3000/api/generate-dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: tc.prompt,
        analysis,
        csvData: csvContent,
      }),
    });

    const response = await POST(mockRequest);
    if (response.status === 200) {
      console.log("  ✓ PASS: 2. API Route returned 200 OK");
      passedTests++;
    } else {
      console.log(`  ✗ FAIL: API Route returned status ${response.status}`);
      continue;
    }

    // 3. Inspect Response Payload
    totalTests++;
    const data = await response.json();
    if (data.spec && Array.isArray(data.spec.widgets)) {
      console.log(`  ✓ PASS: 3. Valid response specification received with source: '${data.source}' (attempts: ${data.attempts})`);
      passedTests++;
    } else {
      console.log("  ✗ FAIL: Invalid response payload structure.");
      continue;
    }

    // 4. Validate Schema & Widget Limits
    totalTests++;
    const validation = validateDashboardSpec(data.spec, analysis);
    if (validation.valid && data.spec.widgets.length >= 1 && data.spec.widgets.length <= 5) {
      console.log(`  ✓ PASS: 4. Server Schema Validator verified 0 errors & strictly ${data.spec.widgets.length} widgets (limit 1-5)`);
      passedTests++;
    } else {
      console.log(`  ✗ FAIL: Validation failed:`, validation.errors);
      continue;
    }

    // 5. Verify Widget Types in fixed vocabulary
    totalTests++;
    const validTypes = ["line_chart", "bar_chart", "pie_chart", "metric_card", "data_table"];
    const allTypesValid = data.spec.widgets.every((w: any) => validTypes.includes(w.type));
    if (allTypesValid) {
      console.log(`  ✓ PASS: 5. All widget types strictly adhere to fixed vocabulary: [${data.spec.widgets.map((w: any) => w.type).join(", ")}]`);
      passedTests++;
    } else {
      console.log("  ✗ FAIL: Unknown widget type found in dashboard specification.");
      continue;
    }

    console.log(`  Generated Title: "${data.spec.title}"`);
  }

  console.log("\n==================================================");
  console.log(`  PHASE 6 VERIFICATION: ${passedTests} / ${totalTests} PASSED (${Math.round((passedTests / totalTests) * 100)}%)`);
  console.log("==================================================\n");

  if (passedTests === totalTests) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runPhase6Verification();
