import {
  parseNumeric,
  calculateAggregation,
  aggregateByGroup,
  aggregateFrequencies,
  formatMetricValue,
  sortGroupsChronologically,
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

// 6. sortGroupsChronologically
console.log("\n6. Testing sortGroupsChronologically:");

// Unsorted CSV rows previously drew a line chart that ran backwards through time.
const shuffledIso = [
  { group: "2024-03", value: 3 },
  { group: "2024-01", value: 1 },
  { group: "2024-02", value: 2 },
];
const sortedIso = sortGroupsChronologically(shuffledIso);
if (sortedIso.map((r) => r.group).join(",") !== "2024-01,2024-02,2024-03") {
  console.error("❌ ISO month labels not sorted chronologically:", sortedIso);
  process.exit(1);
}

const shuffledNames = [
  { group: "Mar 2024", value: 3 },
  { group: "Jan 2024", value: 1 },
  { group: "Feb 2024", value: 2 },
];
const sortedNames = sortGroupsChronologically(shuffledNames);
if (sortedNames.map((r) => r.group).join(",") !== "Jan 2024,Feb 2024,Mar 2024") {
  console.error("❌ Month-name labels not sorted chronologically:", sortedNames);
  process.exit(1);
}

const shuffledFullDates = [
  { group: "2024-10-05", value: 3 },
  { group: "2024-02-11", value: 1 },
];
if (sortGroupsChronologically(shuffledFullDates)[0].group !== "2024-02-11") {
  console.error("❌ Full dates not sorted chronologically!");
  process.exit(1);
}

// Non-temporal labels must stay sensible rather than being scrambled.
const categories = [
  { group: "West", value: 3 },
  { group: "East", value: 1 },
  { group: "North", value: 2 },
];
const sortedCategories = sortGroupsChronologically(categories);
if (sortedCategories.map((r) => r.group).join(",") !== "East,North,West") {
  console.error("❌ Non-temporal labels not ordered naturally:", sortedCategories);
  process.exit(1);
}

// Numeric-ish labels should not sort as "1, 10, 2".
const numericLabels = [
  { group: "Week 10", value: 1 },
  { group: "Week 2", value: 2 },
];
if (sortGroupsChronologically(numericLabels)[0].group !== "Week 2") {
  console.error("❌ Numeric labels not compared naturally!");
  process.exit(1);
}

// Must not mutate the caller's array, and must tolerate trivial input.
const original = [{ group: "b", value: 1 }, { group: "a", value: 2 }];
sortGroupsChronologically(original);
if (original[0].group !== "b") {
  console.error("❌ sortGroupsChronologically mutated its input!");
  process.exit(1);
}
if (sortGroupsChronologically([]).length !== 0) {
  console.error("❌ Empty input not handled!");
  process.exit(1);
}
console.log("✓ sortGroupsChronologically passed!");

console.log("\n✅ ALL AGGREGATIONS TESTS PASSED SUCCESSFULLY!");
