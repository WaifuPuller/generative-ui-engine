import { loadEnvConfig } from "@next/env";
import { POST as synthesizePOST } from "../app/api/synthesize-dataset/route";
import { POST as dashboardPOST } from "../app/api/generate-dashboard/route";
import { validateDashboardSpec } from "../lib/server/validator";
import { validateAnalyzedDataset } from "../lib/server/dataset-validator";
import {
  getCategoricalColumns,
  getDateColumns,
  getNumericColumns,
} from "../lib/column-utils";
import { getPrimaryModel } from "../lib/server/gemini-client";

loadEnvConfig(process.cwd());

/**
 * Live verification of the no-file path against the real Gemini API.
 * Deliberately makes only two model calls (one synthesis, one dashboard) to stay
 * well inside free-tier quota.
 */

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

// The literal example sentence from the problem statement.
const PROMPT = "Set up a dashboard to track my startup's burn rate";

async function main() {
  console.log("==================================================");
  console.log("   LIVE NO-FILE PIPELINE VERIFICATION             ");
  console.log("==================================================\n");

  if (!process.env.GEMINI_API_KEY) {
    console.error("FATAL: GEMINI_API_KEY not configured.");
    process.exit(1);
  }
  console.log(`Model: ${getPrimaryModel()}`);
  console.log(`Prompt: "${PROMPT}"\n`);

  // ---- Stage 1: synthesize a dataset from the prompt alone --------------
  console.log("--- 1. LIVE DATASET SYNTHESIS ---");
  const synthRes = await synthesizePOST(
    new Request("http://localhost:3000/api/synthesize-dataset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: PROMPT }),
    })
  );

  assert(synthRes.status === 200, "Synthesis route returned 200 OK");
  const synth = await synthRes.json();

  assert(
    synth.source === "gemini" || synth.source === "retry",
    `Dataset came from the live model, not the fallback (source='${synth.source}')`,
    synth.error
  );
  assert(synth.analysis.totalRows >= 8, `Synthesized dataset has usable row count (${synth.analysis.totalRows})`);
  assert(validateAnalyzedDataset(synth.analysis).valid, "Synthesized dataset passes the chartability gate");

  const dates = getDateColumns(synth.analysis);
  const numerics = getNumericColumns(synth.analysis);
  const categoricals = getCategoricalColumns(synth.analysis);
  assert(dates.length >= 1, `Has >= 1 date column [${dates.join(", ")}]`);
  assert(numerics.length >= 2, `Has >= 2 numeric columns [${numerics.join(", ")}]`);
  assert(categoricals.length >= 1, `Has >= 1 categorical column [${categoricals.join(", ")}]`);

  console.log(`\n    Dataset: "${synth.datasetTitle}" (domain: ${synth.domain})`);
  console.log(`    Columns: ${synth.analysis.columns.map((c: string) => `${c}:${synth.analysis.columnTypes[c]}`).join(", ")}`);
  console.log("    First 3 rows:");
  synth.csvText.split("\n").slice(0, 4).forEach((line: string) => console.log(`      ${line}`));

  // ---- Stage 2: generate the dashboard over that dataset ----------------
  console.log("\n--- 2. LIVE DASHBOARD GENERATION OVER SYNTHESIZED DATA ---");
  const dashRes = await dashboardPOST(
    new Request("http://localhost:3000/api/generate-dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: PROMPT,
        analysis: synth.analysis,
        csvData: synth.csvText,
      }),
    })
  );

  assert(dashRes.status === 200, "Dashboard route returned 200 OK");
  const dash = await dashRes.json();

  assert(
    dash.source === "gemini" || dash.source === "retry",
    `Dashboard came from the live model, not the fallback (source='${dash.source}')`,
    dash.error
  );
  assert(
    dash.spec.widgets.length >= 1 && dash.spec.widgets.length <= 5,
    `Widget count within 1-5 bound (${dash.spec.widgets.length})`
  );

  const validation = validateDashboardSpec(dash.spec, synth.analysis);
  assert(
    validation.valid && validation.errors.length === 0,
    "Live end-to-end dashboard passes the Schema Validator with 0 errors",
    validation.errors
  );

  console.log(`\n    Dashboard: "${dash.spec.title}"`);
  dash.spec.widgets.forEach((w: any, i: number) => {
    console.log(`      [${i + 1}] ${w.type} — ${w.title}`);
    console.log(`          ↳ ${w.reasoning}`);
  });

  console.log("\n==================================================");
  console.log(`  LIVE NO-FILE RESULTS: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log("==================================================\n");

  if (passed !== total) process.exit(1);
}

main().catch((err) => {
  console.error("Fatal error during live verification:", err);
  process.exit(1);
});
