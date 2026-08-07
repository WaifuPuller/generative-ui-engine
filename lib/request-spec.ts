/**
 * Extracts explicit, machine-checkable requirements from a user's natural-language request.
 *
 * Most of the user's intent (which columns, what categories, what date range) is handled by
 * the model via the prompt. Only requirements that the *validator* must enforce are parsed
 * here — currently the row count, because a hardcoded minimum would otherwise reject a
 * legitimate request like "just give me 5 rows" and silently drop to the fallback dataset.
 */

/** Below this, charts have too few points to read; above it, generation gets slow enough to risk a demo timeout. */
export const DEFAULT_ROW_COUNT = 18;
export const MIN_ALLOWED_ROWS = 1;
export const MAX_ALLOWED_ROWS = 200;

export interface DatasetRequirements {
  /** Row count the user explicitly asked for, clamped to a generatable range. */
  requestedRows: number | null;
  /** True when the user asked for more rows than we will generate, so the UI can say so. */
  rowsClamped: boolean;
  /** The raw number the user asked for, before clamping. */
  rawRequestedRows: number | null;
}

// "12 rows", "with 30 records", "50 entries", "24 data points", "generate 40 rows of..."
const ROW_PATTERNS: RegExp[] = [
  /(\d{1,5})\s*(?:rows|records|entries|line items|data\s*points|datapoints)\b/i,
  /(?:rows|records|entries)\s*[:=]\s*(\d{1,5})/i,
];

/**
 * Parses dataset requirements from a prompt. Never throws; returns nulls when nothing
 * explicit was requested so callers fall back to defaults.
 */
export function parseDatasetRequirements(prompt: string): DatasetRequirements {
  const empty: DatasetRequirements = {
    requestedRows: null,
    rowsClamped: false,
    rawRequestedRows: null,
  };

  if (!prompt || typeof prompt !== "string") return empty;

  for (const pattern of ROW_PATTERNS) {
    const match = prompt.match(pattern);
    if (!match) continue;

    const raw = Number(match[1]);
    if (!Number.isFinite(raw) || raw <= 0) continue;

    const clamped = Math.min(Math.max(Math.round(raw), MIN_ALLOWED_ROWS), MAX_ALLOWED_ROWS);
    return {
      requestedRows: clamped,
      rowsClamped: clamped !== Math.round(raw),
      rawRequestedRows: Math.round(raw),
    };
  }

  return empty;
}
