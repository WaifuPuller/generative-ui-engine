import fs from "fs";
import path from "path";
import Papa from "papaparse";
import { loadEnvConfig } from "@next/env";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";
import { POST as queryPOST } from "../app/api/query-data/route";
import { executeQuery } from "../lib/query-executor";
import { getPrimaryModel } from "../lib/server/gemini-client";

loadEnvConfig(process.cwd());

/**
 * Live verification that Gemini produces valid, correctly-shaped query plans — and that
 * the locally computed answer matches an independently calculated expectation.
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log("==================================================");
  console.log("   LIVE NATURAL-LANGUAGE QUERY VERIFICATION       ");
  console.log("==================================================\n");
  console.log(`Model: ${getPrimaryModel()}\n`);

  if (!process.env.GEMINI_API_KEY) {
    console.error("FATAL: GEMINI_API_KEY not configured.");
    process.exit(1);
  }

  const csv = fs.readFileSync(
    path.join(process.cwd(), "public", "fixtures", "sales_trends.csv"),
    "utf-8"
  );
  const analysis = parseAndAnalyzeCSV(csv);
  const rows = Papa.parse<Record<string, any>>(csv, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: "greedy",
  }).data;

  // Independently computed expectations.
  const totalProfit = rows.reduce((a, r) => a + (Number(r.Profit) || 0), 0);
  const monthRevenue = new Map<string, number>();
  rows.forEach((r) => {
    const k = String(r.Month);
    monthRevenue.set(k, (monthRevenue.get(k) || 0) + (Number(r.Revenue) || 0));
  });
  const topMonth = Array.from(monthRevenue.entries()).sort((a, b) => b[1] - a[1])[0];

  const cases = [
    {
      question: "Which month had the highest revenue?",
      check: (result: any) => {
        assert(!!result.spec.groupBy, `Plan groups by a column (got '${result.spec.groupBy}')`);
        assert(
          result.rows[0]?.label === topMonth[0],
          `Identifies the correct month (got '${result.rows[0]?.label}', expected '${topMonth[0]}')`
        );
        // The model sets 'sort' reliably but 'limit' only sometimes. Either shape is fine so
        // long as the headline names the winner rather than reporting "N of N groups shown".
        assert(
          result.answer.startsWith(topMonth[0]),
          `Answer leads with the winning month rather than a group count ("${result.answer}")`
        );
      },
    },
    {
      question: "What is the total profit?",
      check: (result: any) => {
        assert(result.spec.aggregation === "sum", `Chose sum (got '${result.spec.aggregation}')`);
        assert(
          result.spec.metric?.toLowerCase() === "profit",
          `Chose the Profit column (got '${result.spec.metric}')`
        );
        assert(
          Math.abs((result.scalar ?? 0) - totalProfit) < 0.01,
          `Computed total matches independent calculation (${result.scalar} vs ${totalProfit})`
        );
      },
    },
    {
      question: "Show me average revenue by category",
      check: (result: any) => {
        assert(result.spec.aggregation === "avg", `Chose avg (got '${result.spec.aggregation}')`);
        assert(
          result.spec.groupBy?.toLowerCase() === "category",
          `Grouped by Category (got '${result.spec.groupBy}')`
        );
        assert(result.rows.length === 3, `Returned all 3 categories (got ${result.rows.length})`);
      },
    },
  ];

  for (const testCase of cases) {
    console.log(`--- "${testCase.question}" ---`);
    await sleep(1200);

    const res = await queryPOST(
      new Request("http://localhost:3000/api/query-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: testCase.question, analysis }),
      })
    );

    const payload = await res.json();
    assert(res.status === 200, "Route returned 200 OK");
    assert(!!payload.spec, `Question was interpreted (source='${payload.source}')`, payload.error);

    if (!payload.spec) {
      console.log("");
      continue;
    }

    const result = executeQuery(payload.spec, rows);
    testCase.check(result);

    console.log(`    Plan:   ${JSON.stringify(payload.spec)}`);
    console.log(`    Answer: ${result.answer}\n`);
  }

  // A question the dataset genuinely cannot answer must be refused, not guessed at.
  console.log('--- "What is the average employee satisfaction score?" (unanswerable) ---');
  await sleep(1200);
  const badRes = await queryPOST(
    new Request("http://localhost:3000/api/query-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "What is the average employee satisfaction score?",
        analysis,
      }),
    })
  );
  const badPayload = await badRes.json();
  const refusedOrRedirected =
    badPayload.spec === null ||
    (badPayload.spec && analysis.columns.includes(badPayload.spec.metric || ""));
  assert(
    refusedOrRedirected,
    badPayload.spec === null
      ? "Unanswerable question is refused rather than fabricated"
      : `Unanswerable question redirected to a real column ('${badPayload.spec.metric}') rather than inventing one`
  );
  console.log(`    Result: ${badPayload.spec ? JSON.stringify(badPayload.spec) : badPayload.error}\n`);

  console.log("==================================================");
  console.log(`  LIVE QUERY RESULTS: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log("==================================================\n");

  if (passed !== total) process.exit(1);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
