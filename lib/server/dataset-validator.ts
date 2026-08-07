import {
  CSVAnalysisResult,
  DatasetValidationError,
  DatasetValidationResult,
  SyntheticDataset,
} from "../types";
import { getNumericColumns } from "../column-utils";

/** Default floor when the user did not ask for a specific row count. */
const DEFAULT_MIN_ROWS = 8;
const MIN_COLUMNS = 2;

export interface DatasetValidationOptions {
  /**
   * Row floor for this request. Supplied when the user explicitly asked for a row count, so
   * that a deliberate "just give me 5 rows" is not rejected by a generic minimum and
   * silently downgraded to the fallback dataset.
   */
  minRows?: number;
}

/**
 * Pure structural validator for a synthesized dataset, mirroring the contract of
 * validateDashboardSpec: no side effects, no API calls, no repair. It only reports
 * whether the shape is usable.
 *
 * Deliberately checks STRUCTURE, not realism. Whether the numbers tell a good story is
 * a prompt-quality concern; whether the matrix is rectangular is a correctness concern.
 */
export function validateSyntheticDataset(
  dataset: any,
  options?: DatasetValidationOptions
): DatasetValidationResult {
  const errors: DatasetValidationError[] = [];
  const minRows =
    options?.minRows !== undefined && options.minRows > 0
      ? options.minRows
      : DEFAULT_MIN_ROWS;

  if (!dataset || typeof dataset !== "object" || Array.isArray(dataset)) {
    return {
      valid: false,
      errors: [
        {
          code: "INVALID_DATASET_STRUCTURE",
          message: "Synthesized dataset must be a non-null object.",
        },
      ],
    };
  }

  // Columns
  if (!Array.isArray(dataset.columns) || dataset.columns.length < MIN_COLUMNS) {
    errors.push({
      code: "EMPTY_COLUMN_LIST",
      message: `Dataset must declare at least ${MIN_COLUMNS} columns (received ${
        Array.isArray(dataset.columns) ? dataset.columns.length : 0
      }).`,
      field: "columns",
    });
    // Without columns nothing further can be checked meaningfully.
    return { valid: false, errors };
  }

  const names: string[] = [];
  dataset.columns.forEach((col: any, idx: number) => {
    if (!col || typeof col.name !== "string" || col.name.trim() === "") {
      errors.push({
        code: "INVALID_DATASET_STRUCTURE",
        message: `Column at index ${idx} is missing a non-empty 'name'.`,
        field: `columns[${idx}]`,
      });
      return;
    }
    const normalized = col.name.trim().toLowerCase();
    if (names.includes(normalized)) {
      errors.push({
        code: "DUPLICATE_COLUMN",
        message: `Duplicate column name '${col.name}'. Column names must be unique.`,
        field: `columns[${idx}]`,
      });
    }
    names.push(normalized);
  });

  // Rows
  if (!Array.isArray(dataset.rows) || dataset.rows.length < minRows) {
    errors.push({
      code: "INSUFFICIENT_ROWS",
      message: `Dataset must contain at least ${minRows} rows (received ${
        Array.isArray(dataset.rows) ? dataset.rows.length : 0
      }).`,
      field: "rows",
    });
    return { valid: false, errors };
  }

  const width = dataset.columns.length;
  dataset.rows.forEach((row: any, idx: number) => {
    if (!Array.isArray(row)) {
      errors.push({
        code: "INVALID_DATASET_STRUCTURE",
        message: `Row ${idx} must be an array of positional values.`,
        rowIndex: idx,
      });
      return;
    }
    if (row.length !== width) {
      errors.push({
        code: "ROW_WIDTH_MISMATCH",
        message: `Row ${idx} has ${row.length} values but there are ${width} columns. Values would land in the wrong columns.`,
        rowIndex: idx,
      });
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Post-analysis check: confirms the dataset, once classified by the real CSV analyzer,
 * can actually drive a dashboard. A dataset of nothing but text columns parses fine but
 * cannot produce a single chart or KPI, so it is treated as a synthesis failure.
 *
 * Kept separate from validateSyntheticDataset because it operates on the analyzer's
 * verdict, not on the model's self-declared types.
 */
export function validateAnalyzedDataset(
  analysis: CSVAnalysisResult
): DatasetValidationResult {
  const errors: DatasetValidationError[] = [];

  if (getNumericColumns(analysis).length === 0) {
    errors.push({
      code: "NO_NUMERIC_COLUMN",
      message:
        "Dataset contains no numeric columns after classification, so no chart or KPI widget can be rendered.",
      field: "columns",
    });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Converts the positional string matrix into record objects keyed by column name.
 * Used for previewing synthesized rows without a second CSV parse.
 */
export function syntheticRowsToRecords(
  dataset: SyntheticDataset
): Record<string, any>[] {
  const headers = dataset.columns.map((c) => c.name);
  return dataset.rows.map((row) => {
    const record: Record<string, any> = {};
    headers.forEach((h, i) => {
      record[h] = row[i] !== undefined ? row[i] : "";
    });
    return record;
  });
}
