import { SyntheticDataset } from "../types";
import {
  DEFAULT_ROW_COUNT,
  MAX_ALLOWED_ROWS,
  MIN_ALLOWED_ROWS,
} from "../request-spec";

/**
 * Deterministic dataset synthesizer — the zero-crash guarantee extended to the no-file path.
 *
 * If Gemini is unreachable, rate-limited, or returns an unusable dataset twice, the user
 * still gets a populated dashboard rather than an error. Mirrors the role that
 * generateDeterministicFallback plays for dashboard specs.
 *
 * Intentionally free of Math.random(): a demo must produce identical output on every run,
 * so variation comes from a fixed integer sequence instead.
 */

interface DomainProfile {
  keywords: RegExp;
  datasetTitle: string;
  domain: string;
  categoryColumn: string;
  categories: string[];
  metrics: { name: string; base: number; step: number; spread: number }[];
}

const DOMAIN_PROFILES: DomainProfile[] = [
  {
    keywords: /burn|runway|cash|expense|spend|budget|startup|finance|funding/i,
    datasetTitle: "Startup Burn Rate — Monthly",
    domain: "startup finance",
    categoryColumn: "Department",
    categories: ["Engineering", "Sales", "Marketing", "Operations"],
    metrics: [
      { name: "CashSpend", base: 42000, step: 1800, spread: 5200 },
      { name: "Headcount", base: 12, step: 1, spread: 3 },
      { name: "RunwayMonths", base: 24, step: -1, spread: 2 },
    ],
  },
  {
    keywords: /sale|revenue|order|product|store|retail|ecommerce|commerce/i,
    datasetTitle: "Sales Performance — Monthly",
    domain: "retail sales",
    categoryColumn: "Category",
    categories: ["Electronics", "Apparel", "Home", "Sports"],
    metrics: [
      { name: "Revenue", base: 58000, step: 2600, spread: 7400 },
      { name: "UnitsSold", base: 410, step: 22, spread: 65 },
      { name: "Profit", base: 16500, step: 900, spread: 2400 },
    ],
  },
  {
    keywords: /user|signup|churn|subscription|saas|mrr|arr|retention|growth/i,
    datasetTitle: "SaaS Growth Metrics — Monthly",
    domain: "saas analytics",
    categoryColumn: "Plan",
    categories: ["Starter", "Professional", "Enterprise"],
    metrics: [
      { name: "MRR", base: 31000, step: 2400, spread: 4100 },
      { name: "NewUsers", base: 280, step: 18, spread: 55 },
      { name: "ChurnRate", base: 3.4, step: -0.08, spread: 0.6 },
    ],
  },
];

const GENERIC_PROFILE: DomainProfile = {
  keywords: /.^/,
  datasetTitle: "Business Performance — Monthly",
  domain: "general business",
  categoryColumn: "Segment",
  categories: ["North", "South", "East", "West"],
  metrics: [
    { name: "Revenue", base: 47000, step: 2100, spread: 6300 },
    { name: "Cost", base: 29000, step: 1200, spread: 3800 },
    { name: "Volume", base: 340, step: 15, spread: 48 },
  ],
};

/**
 * Fixed pseudo-variation in [-1, 1]. Deterministic across runs, but uneven enough that
 * the resulting charts do not look like a straight line.
 */
function wobble(seed: number): number {
  return Math.sin(seed * 12.9898) * 0.5 + Math.sin(seed * 4.1414) * 0.5;
}

function roundTo(value: number, decimals: number): string {
  const factor = Math.pow(10, decimals);
  return String(Math.round(value * factor) / factor);
}

export function generateDeterministicDataset(
  userPrompt: string,
  requestedRows?: number | null
): SyntheticDataset {
  const prompt = userPrompt || "";
  const profile =
    DOMAIN_PROFILES.find((p) => p.keywords.test(prompt)) || GENERIC_PROFILE;

  const columns = [
    { name: "Month", type: "date" as const },
    { name: profile.categoryColumn, type: "categorical" as const },
    ...profile.metrics.map((m) => ({ name: m.name, type: "numeric" as const })),
  ];

  // Honour an explicitly requested row count; otherwise use the default.
  const targetRows = Math.min(
    Math.max(requestedRows && requestedRows > 0 ? requestedRows : DEFAULT_ROW_COUNT, MIN_ALLOWED_ROWS),
    MAX_ALLOWED_ROWS
  );

  const rows: string[][] = [];
  let monthIndex = 0;

  // Emit one row per (month, category) pair, stopping the moment the target is met so an
  // exact request like "12 rows" yields exactly 12 rather than a multiple of the category count.
  while (rows.length < targetRows) {
    const year = 2025 + Math.floor(monthIndex / 12);
    const month = `${year}-${String((monthIndex % 12) + 1).padStart(2, "0")}`;

    for (let categoryIndex = 0; categoryIndex < profile.categories.length; categoryIndex++) {
      if (rows.length >= targetRows) break;

      const category = profile.categories[categoryIndex];
      const seed = monthIndex * 7 + categoryIndex * 3 + 1;
      const categoryWeight = 1 - categoryIndex * 0.14;

      const values = profile.metrics.map((metric) => {
        const trended = metric.base + metric.step * monthIndex;
        const varied = trended * categoryWeight + wobble(seed) * metric.spread;
        const safe = Math.max(varied, metric.base * 0.05);
        // Preserve fractional precision for rate-style metrics, whole numbers otherwise.
        return roundTo(safe, Number.isInteger(metric.base) ? 0 : 2);
      });

      rows.push([month, category, ...values]);
    }

    monthIndex++;
  }

  return {
    datasetTitle: profile.datasetTitle,
    domain: profile.domain,
    columns,
    rows,
  };
}
