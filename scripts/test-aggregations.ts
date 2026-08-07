import {
  parseNumeric,
  calculateAggregation,
  aggregateByGroup,
  aggregateFrequencies,
  formatMetricValue,
} from "../lib/aggregations";

console.log("=== Testing lib/aggregations.ts ===");

// 1. parseNumeric tests
console.log("\n1. Testing parseNumeric:");
const testValues = [
  { input: 42, expected: 42 },
  { input: "$1,250.50", expected: 1250.5 },
  { input: "€ 45,000", expected: 45000 },
  { input: "  99.9% ", expected: 99.9 },
  { input: "-$500.25", expected: -500.25 },
  { input: "N/A", expected: null },
  { input: null, expected: null },
  { input: undefined, expected: null },
  { input: "", expected: null },
  { input: NaN, expected: null },
];

for (const { input, expected } of testValues) {
  const result = parseNumeric(input);
  if (result !== expected) {
    console.error(`❌ parseNumeric failed for ${JSON.stringify(input)}: got ${result}, expected ${expected}`);
    process.exit(1);
  }
}
console.log("✓ parseNumeric passed all edge cases!");

// 2. calculateAggregation tests
console.log("\n2. Testing calculateAggregation:");
const mockData = [
  { product: "Widget A", sales: "$100", cost: 60, region: "East" },
  { product: "Widget B", sales: "$200", cost: 110, region: "West" },
  { product: "Widget C", sales: "$300", cost: 160, region: "East" },
  { product: "Widget D", sales: null, cost: "invalid", region: "West" },
  { product: "Widget E", sales: "$400", cost: 220, region: "East" },
];

const sumSales = calculateAggregation(mockData, "sales", "sum");
const avgSales = calculateAggregation(mockData, "sales", "avg");
const maxCost = calculateAggregation(mockData, "cost", "max");
const minCost = calculateAggregation(mockData, "cost", "min");
const countRegion = calculateAggregation(mockData, "region", "count");

console.log(`Sum sales: ${sumSales} (expected 1000)`);
console.log(`Avg sales: ${avgSales} (expected 250)`);
console.log(`Max cost: ${maxCost} (expected 220)`);
console.log(`Min cost: ${minCost} (expected 60)`);
console.log(`Count region: ${countRegion} (expected 5)`);

if (
  sumSales !== 1000 ||
  avgSales !== 250 ||
  maxCost !== 220 ||
  minCost !== 60 ||
  countRegion !== 5
) {
  console.error("❌ calculateAggregation failed!");
  process.exit(1);
}

// Test empty array edge cases
const emptySum = calculateAggregation([], "sales", "sum");
const emptyAvg = calculateAggregation([], "sales", "avg");
if (emptySum !== 0 || emptyAvg !== 0) {
  console.error("❌ Empty array handling failed!");
  process.exit(1);
}
console.log("✓ calculateAggregation passed all cases!");

// 3. aggregateByGroup
console.log("\n3. Testing aggregateByGroup:");
const grouped = aggregateByGroup(mockData, "region", "sales", "sum");
console.log("Grouped sum by region:", grouped);
const east = grouped.find((g) => g.group === "East");
const west = grouped.find((g) => g.group === "West");
if (!east || east.value !== 800 || !west || west.value !== 200) {
  console.error("❌ aggregateByGroup failed!");
  process.exit(1);
}
console.log("✓ aggregateByGroup passed!");

// 4. aggregateFrequencies
console.log("\n4. Testing aggregateFrequencies:");
const freq = aggregateFrequencies(mockData, "region");
console.log("Region frequencies:", freq);
if (freq[0].name !== "East" || freq[0].value !== 3) {
  console.error("❌ aggregateFrequencies failed!");
  process.exit(1);
}
console.log("✓ aggregateFrequencies passed!");

// 5. formatMetricValue
console.log("\n5. Testing formatMetricValue:");
if (
  formatMetricValue(1500000) !== "1.5M" ||
  formatMetricValue(25000) !== "25K" ||
  formatMetricValue(123.45) !== "123.45" ||
  formatMetricValue(0) !== "0"
) {
  console.error("❌ formatMetricValue formatting failed!");
  process.exit(1);
}
console.log("✓ formatMetricValue passed!");

console.log("\n✅ ALL AGGREGATIONS TESTS PASSED SUCCESSFULLY!");
