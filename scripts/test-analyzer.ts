import fs from "fs";
import path from "path";
import { parseAndAnalyzeCSV } from "../lib/csv-analyzer";

const fixtures = [
  {
    name: "sales_trends.csv",
    expected: {
      Month: "date",
      Category: "categorical",
      Region: "categorical",
      Revenue: "numeric",
      Expenses: "numeric",
      Profit: "numeric",
      UnitsSold: "numeric",
    },
  },
  {
    name: "saas_metrics.csv",
    expected: {
      Date: "date",
      Plan: "categorical",
      MRR: "numeric",
      ARR: "numeric",
      ChurnRate: "numeric",
      NewUsers: "numeric",
      ActiveUsers: "numeric",
    },
  },
  {
    name: "ecommerce_orders.csv",
    expected: {
      OrderID: "categorical",
      OrderDate: "date",
      CustomerSegment: "categorical",
      Category: "categorical",
      Region: "categorical",
      Sales: "numeric",
      Quantity: "numeric",
      Discount: "numeric",
      Profit: "numeric",
    },
  },
];

let allPassed = true;

for (const fixture of fixtures) {
  const filePath = path.join(process.cwd(), "public", "fixtures", fixture.name);
  const csvContent = fs.readFileSync(filePath, "utf-8");
  const result = parseAndAnalyzeCSV(csvContent);

  console.log(`\n=== Testing: ${fixture.name} (${result.totalRows} rows) ===`);
  console.log("Detected Columns & Types:", result.columnTypes);

  for (const [col, expectedType] of Object.entries(fixture.expected)) {
    const actualType = result.columnTypes[col];
    if (actualType !== expectedType) {
      console.error(`❌ MISMATCH in ${fixture.name} -> Column '${col}': expected '${expectedType}', got '${actualType}'`);
      allPassed = false;
    } else {
      console.log(`✓ Column '${col}' -> ${actualType}`);
    }
  }
}

if (allPassed) {
  console.log("\n✅ ALL CSV ANALYZER TESTS PASSED PERFECTLY!");
  process.exit(0);
} else {
  console.error("\n❌ SOME CSV ANALYZER TESTS FAILED");
  process.exit(1);
}
