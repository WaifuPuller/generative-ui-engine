import { ColumnType, CSVAnalysisResult } from "./types";

/**
 * Checks if a column exists in the dataset.
 * Supports exact match first, then case-insensitive / trimmed match.
 * Returns the exact column name as stored in the dataset, or null if not found.
 */
export function findColumn(
  analysis: { columns: string[] },
  colName: string
): string | null {
  if (!analysis || !Array.isArray(analysis.columns) || !colName) {
    return null;
  }

  const trimmed = colName.trim();
  // 1. Exact match
  if (analysis.columns.includes(trimmed)) {
    return trimmed;
  }

  // 2. Case-insensitive match
  const lower = trimmed.toLowerCase();
  const found = analysis.columns.find(
    (c) => c.toLowerCase().trim() === lower
  );

  return found || null;
}

/**
 * Returns boolean indicating whether a column exists in the dataset.
 */
export function hasColumn(
  analysis: { columns: string[] },
  colName: string
): boolean {
  return findColumn(analysis, colName) !== null;
}

/**
 * Retrieves the detected data type for a given column name.
 */
export function getColumnType(
  analysis: CSVAnalysisResult,
  colName: string
): ColumnType | null {
  const exactCol = findColumn(analysis, colName);
  if (!exactCol || !analysis.columnTypes) {
    return null;
  }
  return analysis.columnTypes[exactCol] || null;
}

/**
 * Returns an array of column names matching a specific ColumnType.
 */
export function getColumnsByType(
  analysis: CSVAnalysisResult,
  type: ColumnType
): string[] {
  if (!analysis || !analysis.columns || !analysis.columnTypes) {
    return [];
  }
  return analysis.columns.filter((c) => analysis.columnTypes[c] === type);
}

/**
 * Returns all numeric columns in the dataset.
 */
export function getNumericColumns(analysis: CSVAnalysisResult): string[] {
  return getColumnsByType(analysis, "numeric");
}

/**
 * Returns all categorical columns in the dataset.
 */
export function getCategoricalColumns(analysis: CSVAnalysisResult): string[] {
  return getColumnsByType(analysis, "categorical");
}

/**
 * Returns all date/temporal columns in the dataset.
 */
export function getDateColumns(analysis: CSVAnalysisResult): string[] {
  return getColumnsByType(analysis, "date");
}
