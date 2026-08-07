import { SyntheticDataset } from "./types";

/**
 * Escapes a single CSV field per RFC 4180: fields containing a comma, double quote,
 * carriage return, or newline are wrapped in double quotes, and embedded quotes doubled.
 */
export function escapeCsvField(value: any): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes a synthesized dataset into an RFC 4180 CSV string.
 *
 * This is the seam that lets synthesized data reuse the entire existing pipeline:
 * once it is CSV text it is indistinguishable from an uploaded file, so the analyzer,
 * validator, retry loop, and fallback engine all operate on it unchanged.
 *
 * Rows are truncated or padded to the column count so a ragged row can never shift
 * values into the wrong column.
 */
export function syntheticDatasetToCsv(dataset: SyntheticDataset): string {
  const headers = dataset.columns.map((c) => c.name);
  const width = headers.length;

  const lines: string[] = [headers.map(escapeCsvField).join(",")];

  for (const row of dataset.rows) {
    const cells: string[] = [];
    for (let i = 0; i < width; i++) {
      cells.push(escapeCsvField(row[i] !== undefined ? row[i] : ""));
    }
    lines.push(cells.join(","));
  }

  return lines.join("\n");
}
