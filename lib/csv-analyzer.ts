import Papa from "papaparse";
import { ColumnType, ColumnTypeMap, CSVAnalysisResult } from "./types";

/**
 * Checks if a string value represents a clean numeric value (allowing currency/commas/%).
 */
export function isNumericValue(val: any): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === "number") return !isNaN(val);
  if (typeof val !== "string") return false;

  const trimmed = val.trim();
  if (trimmed === "") return false;

  // Strip common currency symbols, commas, and percentage signs
  const cleaned = trimmed.replace(/[\$,€,£,¥,%]/g, "").replace(/,/g, "").trim();
  if (cleaned === "") return false;

  const num = Number(cleaned);
  return !isNaN(num) && isFinite(num);
}

/**
 * Checks if a string value represents a date or temporal identifier.
 */
export function isDateValue(val: any): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val !== "string") return false;

  const trimmed = val.trim();
  if (trimmed === "") return false;

  // If it's a pure number without separators (e.g. "45000", "123.45"), it's not a date
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return false;
  }

  // Strict Date Patterns:
  // 1. ISO/Year-Month: YYYY-MM or YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss
  const isoPattern = /^\d{4}[-/]\d{1,2}([-/]\d{1,2})?(\s*(T|\s)\s*\d{1,2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/;
  // 2. Slash/Dash: MM/DD/YYYY or DD/MM/YYYY or MM-DD-YYYY
  const slashDashPattern = /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/;
  // 3. Month names: "Jan 2024", "January 2024", "15 Jan 2024", "Jan 15, 2024"
  const monthPattern = /^(\d{1,2}[-\s]+)?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*([,\s-]+\d{1,2})?[,\s-]+\d{2,4}$/i;
  // 4. Quarter: "2024-Q1", "Q1 2024"
  const quarterPattern = /^\d{4}[-\s]?[Qq][1-4]$|^[Qq][1-4][-\s]?\d{4}$/;

  if (
    isoPattern.test(trimmed) ||
    slashDashPattern.test(trimmed) ||
    monthPattern.test(trimmed) ||
    quarterPattern.test(trimmed)
  ) {
    // Confirm valid timestamp
    const timestamp = Date.parse(trimmed);
    return !isNaN(timestamp) || quarterPattern.test(trimmed);
  }

  return false;
}

/**
 * Classifies a single column's data type based on sampled values.
 */
export function classifyColumn(values: any[]): ColumnType {
  const nonNullValues = values.filter(
    (v) => v !== null && v !== undefined && String(v).trim() !== ""
  );

  if (nonNullValues.length === 0) {
    return "categorical";
  }

  let dateCount = 0;
  let numericCount = 0;

  for (const val of nonNullValues) {
    if (isDateValue(val)) {
      dateCount++;
    } else if (isNumericValue(val)) {
      numericCount++;
    }
  }

  const threshold = nonNullValues.length * 0.75;

  if (dateCount >= threshold) {
    return "date";
  }

  if (numericCount >= threshold) {
    return "numeric";
  }

  return "categorical";
}

/**
 * Parses raw CSV string or text, detects columns, classifies their types,
 * and extracts sample preview rows.
 */
export function parseAndAnalyzeCSV(csvString: string): CSVAnalysisResult {
  const parsed = Papa.parse<Record<string, any>>(csvString, {
    header: true,
    dynamicTyping: false,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.trim(),
  });

  const rawRows = parsed.data || [];
  const columns = parsed.meta.fields || (rawRows.length > 0 ? Object.keys(rawRows[0]) : []);

  const columnTypes: ColumnTypeMap = {};

  for (const col of columns) {
    // Sample up to 100 values for classification
    const sampleVals = rawRows.slice(0, 100).map((row) => row[col]);
    columnTypes[col] = classifyColumn(sampleVals);
  }

  // Clean and prepare sample preview rows (first 10 rows)
  const sampleRows = rawRows.slice(0, 10).map((row) => {
    const cleanedRow: Record<string, any> = {};
    for (const col of columns) {
      cleanedRow[col] = row[col];
    }
    return cleanedRow;
  });

  return {
    columns,
    columnTypes,
    sampleRows,
    totalRows: rawRows.length,
  };
}
