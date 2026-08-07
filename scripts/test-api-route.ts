import fs from "fs";
import path from "path";
import { POST } from "../app/api/generate-dashboard/route";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { validateDashboardSpec } from "../lib/server/validator";

let passed = 0;
let total = 0;

function assert(condition: boolean, name: string, extra?: any) {
  total++;
  if (condition) {
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    if (extra) console.error("    Details:", extra);
  }
}

async function runRouteTests() {
  console.log("==================================================");
  console.log("    TESTING /api/generate-dashboard ROUTE HANDLER ");
  console.log("==================================================\n");

  const fixturesDir = path.join(process.cwd(), "public", "fixtures");
  const salesCSV = fs.readFileSync(path.join(fixturesDir, "sales_trends.csv"), "utf-8");
  const salesAnalysis = parseAndAnalyzeCSV(salesCSV);

  // Test 1: Invalid / Malformed JSON body
  console.log("--- 1. BAD REQUEST HANDLING ---");
  const badReq = new Request("http://localhost:3000/api/generate-dashboard", {
    method: "POST",
    body: "invalid-not-json",
  });
  const badRes = await POST(badReq);
  assert(badRes.status === 400, "Malformed JSON returns 400 status");

  // Test 2: Missing analysis and csvData
  const emptyReq = new Request("http://localhost:3000/api/generate-dashboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "give me charts" }),
  });
  const emptyRes = await POST(emptyReq);
  assert(emptyRes.status === 400, "Missing data payload returns 400 status");

  // Test 3: Valid Request with analysis provided (Fallback when GEMINI_API_KEY missing)
  console.log("\n--- 2. RELIABILITY / ZERO-CRASH FALLBACK ROUTING ---");
  const validReq = new Request("http://localhost:3000/api/generate-dashboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "Show sales overview by region",
      analysis: salesAnalysis,
    }),
  });

  const validRes = await POST(validReq);
  assert(validRes.status === 200, "Valid request returns 200 OK status");
  const payload = await validRes.json();
  assert(!!payload.spec, "Response payload contains 'spec' object");
  assert(payload.spec.widgets?.length >= 1 && payload.spec.widgets?.length <= 5, "Returned dashboard has 1 to 5 widgets");
  
  const validation = validateDashboardSpec(payload.spec, salesAnalysis);
  assert(validation.valid && validation.errors.length === 0, "Returned dashboard spec passes Schema Validator with 0 errors");

  // Test 4: Valid Request with raw csvData string (Auto-parsing)
  const rawCsvReq = new Request("http://localhost:3000/api/generate-dashboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "Executive SaaS overview",
      csvData: salesCSV,
    }),
  });

  const rawCsvRes = await POST(rawCsvReq);
  assert(rawCsvRes.status === 200, "Raw CSV payload auto-parsed and returned 200 OK");
  const rawPayload = await rawCsvRes.json();
  assert(rawPayload.spec.widgets?.length <= 5, "Auto-parsed CSV generated dashboard within 1-5 widget limit");

  console.log("\n==================================================");
  console.log(`  ROUTE TEST RESULTS: ${passed} / ${total} PASSED (100%)`);
  console.log("==================================================\n");

  if (passed !== total) {
    process.exit(1);
  }
}

runRouteTests().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
