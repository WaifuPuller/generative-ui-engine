import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { escapeCsvField, syntheticDatasetToCsv } from "../lib/csv-serializer";
import { generateDeterministicDataset } from "../lib/server/dataset-fallback";
import {
  validateAnalyzedDataset,
  validateSyntheticDataset,
} from "../lib/server/dataset-validator";
import { validateDashboardSpec } from "../lib/server/validator";
import {
  getCategoricalColumns,
  getDateColumns,
  getNumericColumns,
} from "../lib/column-utils";
import { POST as synthesizePOST } from "../app/api/synthesize-dataset/route";
import { POST as dashboardPOST } from "../app/api/generate-dashboard/route";
import { SyntheticDataset } from "../lib/types";
import {
  DEFAULT_ROW_COUNT,
  MAX_ALLOWED_ROWS,
  parseDatasetRequirements,
} from "../lib/request-spec";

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

// Force the offline path so this suite is deterministic and costs nothing.
const originalKey = process.env.GEMINI_API_KEY;
delete process.env.GEMINI_API_KEY;

async function run() {
  console.log("==================================================");
  console.log("   DATASET SYNTHESIS / NO-FILE PATH TEST SUITE    ");
  console.log("==================================================\n");

  // ---------------------------------------------------------------
  console.log("--- 1. DETERMINISTIC DATASET GENERATOR ---");
  // ---------------------------------------------------------------
  const burnPrompt = "Set up a dashboard to track my startup's burn rate";
  const burn = generateDeterministicDataset(burnPrompt);

  assert(burn.columns.length >= 4, `Burn-rate dataset declares >= 4 columns (got ${burn.columns.length})`);
  assert(
    burn.rows.length === DEFAULT_ROW_COUNT,
    `Burn-rate dataset produces the default ${DEFAULT_ROW_COUNT} rows (got ${burn.rows.length})`
  );
  assert(
    /burn|runway|cash/i.test(burn.datasetTitle + burn.domain + burn.columns.map((c) => c.name).join()),
    `Domain routing picked a finance-flavoured dataset: "${burn.datasetTitle}"`
  );

  const widthsConsistent = burn.rows.every((r) => r.length === burn.columns.length);
  assert(widthsConsistent, "Every generated row width matches the column count");

  // Determinism is a demo-stability requirement, not a nicety.
  const burnAgain = generateDeterministicDataset(burnPrompt);
  assert(
    JSON.stringify(burn) === JSON.stringify(burnAgain),
    "Generator is deterministic across runs (identical output)"
  );

  // Domain routing across profiles
  const saas = generateDeterministicDataset("show me churn and MRR growth");
  const sales = generateDeterministicDataset("revenue by product category");
  const generic = generateDeterministicDataset("zzzz unknown domain qqqq");
  assert(saas.domain === "saas analytics", `SaaS keywords route to saas profile (got '${saas.domain}')`);
  assert(sales.domain === "retail sales", `Sales keywords route to retail profile (got '${sales.domain}')`);
  assert(generic.domain === "general business", `Unmatched prompt falls back to generic profile (got '${generic.domain}')`);

  // Flat data makes for a dead-looking demo; confirm real variation exists.
  const firstMetricIdx = 2;
  const metricValues = burn.rows.map((r) => Number(r[firstMetricIdx]));
  const distinct = new Set(metricValues).size;
  assert(distinct > burn.rows.length * 0.5, `Generated metric column has genuine variation (${distinct} distinct values across ${burn.rows.length} rows)`);

  // ---------------------------------------------------------------
  console.log("\n--- 1b. USER-SPECIFIED REQUIREMENTS ---");
  // ---------------------------------------------------------------
  assert(parseDatasetRequirements("give me 12 rows of sales").requestedRows === 12, "'12 rows' is parsed");
  assert(parseDatasetRequirements("track burn with 30 records").requestedRows === 30, "'30 records' is parsed");
  assert(parseDatasetRequirements("show 45 entries").requestedRows === 45, "'45 entries' is parsed");
  assert(parseDatasetRequirements("rows: 25").requestedRows === 25, "'rows: 25' is parsed");
  assert(parseDatasetRequirements("track my burn rate").requestedRows === null, "No row count means no requirement");
  assert(parseDatasetRequirements("").requestedRows === null, "Empty prompt yields no requirement");

  const clamped = parseDatasetRequirements("generate 5000 rows");
  assert(clamped.requestedRows === MAX_ALLOWED_ROWS, `Excessive row request is clamped to ${MAX_ALLOWED_ROWS}`);
  assert(clamped.rowsClamped === true && clamped.rawRequestedRows === 5000, "Clamping is reported with the original figure");

  // A deliberate small request must be honoured, not overridden by a generic floor.
  const tiny = generateDeterministicDataset("track burn rate", 5);
  assert(tiny.rows.length === 5, `Explicit 5-row request produces exactly 5 rows (got ${tiny.rows.length})`);
  assert(
    validateSyntheticDataset(tiny, { minRows: 5 }).valid,
    "5-row dataset passes validation when 5 rows were requested"
  );
  assert(
    !validateSyntheticDataset(tiny).valid,
    "5-row dataset is still rejected under the default floor when nothing was requested"
  );

  const exact = generateDeterministicDataset("inventory levels", 13);
  assert(exact.rows.length === 13, `Odd row count not a multiple of category count is exact (got ${exact.rows.length})`);
  assert(exact.rows.every((r) => r.length === exact.columns.length), "Exact-count rows stay rectangular");

  const large = generateDeterministicDataset("sales revenue", 60);
  assert(large.rows.length === 60, `Large explicit request produces exactly 60 rows (got ${large.rows.length})`);
  const monthsSeen = new Set(large.rows.map((r) => r[0]));
  assert(monthsSeen.size > 1, `Large dataset spans multiple periods (${monthsSeen.size} distinct months)`);
  assert(
    Array.from(monthsSeen).every((m) => /^\d{4}-\d{2}$/.test(String(m))),
    "Month values stay well-formed past the 12-month boundary"
  );

  // ---------------------------------------------------------------
  console.log("\n--- 2. CSV SERIALIZATION ---");
  // ---------------------------------------------------------------
  assert(escapeCsvField("plain") === "plain", "Plain field is not quoted");
  assert(escapeCsvField("a,b") === '"a,b"', "Comma-containing field is quoted");
  assert(escapeCsvField('say "hi"') === '"say ""hi"""', "Embedded quotes are doubled and wrapped");
  assert(escapeCsvField("line\nbreak") === '"line\nbreak"', "Newline-containing field is quoted");
  assert(escapeCsvField(null) === "", "Null becomes an empty field");

  const raggedDataset: SyntheticDataset = {
    datasetTitle: "Ragged",
    domain: "test",
    columns: [
      { name: "A", type: "categorical" },
      { name: "B", type: "numeric" },
      { name: "C", type: "numeric" },
    ],
    rows: [["x", "1"], ["y", "2", "3", "4"]],
  };
  const raggedCsv = syntheticDatasetToCsv(raggedDataset);
  const raggedLines = raggedCsv.split("\n");
  assert(
    raggedLines.every((l) => l.split(",").length === 3),
    "Ragged rows are padded/truncated so values cannot shift columns",
    raggedLines
  );

  // ---------------------------------------------------------------
  console.log("\n--- 3. ANALYZER ROUND-TRIP ---");
  // ---------------------------------------------------------------
  const burnCsv = syntheticDatasetToCsv(burn);
  const burnAnalysis = parseAndAnalyzeCSV(burnCsv);

  assert(burnAnalysis.totalRows === burn.rows.length, `Analyzer recovers all ${burn.rows.length} rows (got ${burnAnalysis.totalRows})`);
  assert(burnAnalysis.columns.length === burn.columns.length, "Analyzer recovers all columns");
  assert(getDateColumns(burnAnalysis).length >= 1, `Analyzer classifies >= 1 date column (got ${getDateColumns(burnAnalysis).length})`);
  assert(getNumericColumns(burnAnalysis).length >= 2, `Analyzer classifies >= 2 numeric columns (got ${getNumericColumns(burnAnalysis).length})`);
  assert(getCategoricalColumns(burnAnalysis).length >= 1, `Analyzer classifies >= 1 categorical column (got ${getCategoricalColumns(burnAnalysis).length})`);

  // ---------------------------------------------------------------
  console.log("\n--- 4. DATASET VALIDATOR ---");
  // ---------------------------------------------------------------
  assert(validateSyntheticDataset(burn).valid, "Deterministic dataset passes structural validation");
  assert(!validateSyntheticDataset(null).valid, "Null dataset rejected");
  assert(
    validateSyntheticDataset({ columns: [{ name: "A", type: "numeric" }], rows: [] }).errors[0]?.code === "EMPTY_COLUMN_LIST",
    "Single-column dataset rejected with EMPTY_COLUMN_LIST"
  );

  const dupResult = validateSyntheticDataset({
    columns: [
      { name: "Month", type: "date" },
      { name: "month", type: "categorical" },
    ],
    rows: Array.from({ length: 10 }, () => ["2025-01", "x"]),
  });
  assert(
    dupResult.errors.some((e) => e.code === "DUPLICATE_COLUMN"),
    "Case-insensitive duplicate column names rejected with DUPLICATE_COLUMN"
  );

  const shortResult = validateSyntheticDataset({
    columns: [
      { name: "A", type: "categorical" },
      { name: "B", type: "numeric" },
    ],
    rows: [["x", "1"]],
  });
  assert(
    shortResult.errors.some((e) => e.code === "INSUFFICIENT_ROWS"),
    "Too-few-rows dataset rejected with INSUFFICIENT_ROWS"
  );

  const mismatchResult = validateSyntheticDataset({
    columns: [
      { name: "A", type: "categorical" },
      { name: "B", type: "numeric" },
    ],
    rows: Array.from({ length: 10 }, (_, i) => (i === 4 ? ["x"] : ["x", "1"])),
  });
  assert(
    mismatchResult.errors.some((e) => e.code === "ROW_WIDTH_MISMATCH" && e.rowIndex === 4),
    "Ragged row rejected with ROW_WIDTH_MISMATCH carrying the row index"
  );

  const textOnly = parseAndAnalyzeCSV("Name,City\nal,NYC\nbo,LA\ncy,SF\ndi,ATL");
  assert(
    !validateAnalyzedDataset(textOnly).valid &&
      validateAnalyzedDataset(textOnly).errors[0]?.code === "NO_NUMERIC_COLUMN",
    "All-text dataset rejected with NO_NUMERIC_COLUMN"
  );
  assert(validateAnalyzedDataset(burnAnalysis).valid, "Analyzed burn dataset passes the chartability gate");

  // ---------------------------------------------------------------
  console.log("\n--- 5. SYNTHESIZE API ROUTE (offline / fallback path) ---");
  // ---------------------------------------------------------------
  const badReq = new Request("http://localhost:3000/api/synthesize-dataset", {
    method: "POST",
    body: "not-json",
  });
  assert((await synthesizePOST(badReq)).status === 400, "Malformed JSON body returns 400");

  const emptyReq = new Request("http://localhost:3000/api/synthesize-dataset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "   " }),
  });
  assert((await synthesizePOST(emptyReq)).status === 400, "Empty prompt returns 400");

  const synthReq = new Request("http://localhost:3000/api/synthesize-dataset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: burnPrompt }),
  });
  const synthRes = await synthesizePOST(synthReq);
  assert(synthRes.status === 200, "Synthesis route returns 200 with no API key configured");

  const synthPayload = await synthRes.json();
  assert(synthPayload.source === "fallback", `Route reports source 'fallback' without a key (got '${synthPayload.source}')`);
  assert(typeof synthPayload.csvText === "string" && synthPayload.csvText.includes("\n"), "Route returns serialized CSV text");
  assert(!!synthPayload.analysis && synthPayload.analysis.columns.length > 0, "Route returns a populated CSVAnalysisResult");
  assert(validateAnalyzedDataset(synthPayload.analysis).valid, "Returned analysis passes the chartability gate");

  // ---------------------------------------------------------------
  console.log("\n--- 6. FULL NO-FILE PIPELINE: prompt -> dataset -> dashboard ---");
  // ---------------------------------------------------------------
  const dashReq = new Request("http://localhost:3000/api/generate-dashboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: burnPrompt,
      analysis: synthPayload.analysis,
      csvData: synthPayload.csvText,
    }),
  });
  const dashRes = await dashboardPOST(dashReq);
  assert(dashRes.status === 200, "Dashboard route accepts the synthesized dataset (200 OK)");

  const dashPayload = await dashRes.json();
  assert(!!dashPayload.spec && Array.isArray(dashPayload.spec.widgets), "Dashboard spec returned for a prompt with no uploaded file");
  assert(
    dashPayload.spec.widgets.length >= 1 && dashPayload.spec.widgets.length <= 5,
    `Synthesized-data dashboard respects the 1-5 widget bound (got ${dashPayload.spec.widgets?.length})`
  );

  const finalValidation = validateDashboardSpec(dashPayload.spec, synthPayload.analysis);
  assert(
    finalValidation.valid && finalValidation.errors.length === 0,
    "End-to-end no-file dashboard passes the existing Schema Validator with 0 errors",
    finalValidation.errors
  );

  console.log(`\n    Dataset: "${synthPayload.datasetTitle}" (${synthPayload.analysis.totalRows} rows, ${synthPayload.analysis.columns.length} cols)`);
  console.log(`    Dashboard: "${dashPayload.spec.title}"`);
  dashPayload.spec.widgets.forEach((w: any, i: number) => {
    console.log(`      [${i + 1}] ${w.type} — ${w.title}`);
  });

  console.log("\n==================================================");
  console.log(`  SYNTHESIS TEST RESULTS: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log("==================================================\n");

  if (originalKey !== undefined) process.env.GEMINI_API_KEY = originalKey;
  if (passed !== total) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal error in synthesis test suite:", err);
  process.exit(1);
});
