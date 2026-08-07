import { loadEnvConfig } from "@next/env";
import { POST as synthesizePOST } from "../app/api/synthesize-dataset/route";
import { getPrimaryModel } from "../lib/server/gemini-client";

loadEnvConfig(process.cwd());

/**
 * Live check that explicit user specifications in the prompt actually reach the generated
 * dataset - specific column names and a specific row count, rather than the defaults.
 * One model call.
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

const PROMPT =
  "Track my startup burn rate with 12 rows and columns Month, Salaries, Rent, CloudSpend, Department";
const EXPECTED_COLUMNS = ["Month", "Salaries", "Rent", "CloudSpend", "Department"];
const EXPECTED_ROWS = 12;

async function main() {
  console.log("==================================================");
  console.log("   LIVE USER-SPECIFICATION VERIFICATION           ");
  console.log("==================================================\n");
  console.log(`Model: ${getPrimaryModel()}`);
  console.log(`Prompt: "${PROMPT}"\n`);

  const res = await synthesizePOST(
    new Request("http://localhost:3000/api/synthesize-dataset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: PROMPT }),
    })
  );

  assert(res.status === 200, "Synthesis route returned 200 OK");
  const payload = await res.json();

  assert(
    payload.source === "gemini" || payload.source === "retry",
    `Dataset came from the live model (source='${payload.source}')`,
    payload.error
  );

  const actualColumns: string[] = payload.analysis.columns;
  console.log(`\n    Columns returned: [${actualColumns.join(", ")}]`);
  console.log(`    Rows returned:    ${payload.analysis.totalRows}`);

  assert(
    payload.analysis.totalRows === EXPECTED_ROWS,
    `Row count honours the requested ${EXPECTED_ROWS} (got ${payload.analysis.totalRows})`
  );

  const missing = EXPECTED_COLUMNS.filter(
    (want) => !actualColumns.some((got) => got.toLowerCase() === want.toLowerCase())
  );
  assert(missing.length === 0, `All requested column names are present`, { missing, actualColumns });

  assert(
    actualColumns.length === EXPECTED_COLUMNS.length,
    `No extra columns were invented (expected ${EXPECTED_COLUMNS.length}, got ${actualColumns.length})`,
    actualColumns
  );

  console.log("\n    First rows:");
  payload.csvText.split("\n").slice(0, 4).forEach((l: string) => console.log(`      ${l}`));

  console.log("\n==================================================");
  console.log(`  LIVE SPEC RESULTS: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log("==================================================\n");

  if (passed !== total) process.exit(1);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
