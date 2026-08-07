"use client";
import React, { useMemo, useState } from "react";
import WidgetCard from "./WidgetCard";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface DataTableWidgetProps {
  title: string;
  reasoning: string;
  columns: string[];
  data: Record<string, any>[];
}

const ROWS_PER_PAGE = 8;

export default function DataTableWidget({
  title,
  reasoning,
  columns = [],
  data = [],
}: DataTableWidgetProps) {
  const [currentPage, setCurrentPage] = useState(1);

  const validColumns = useMemo(() => {
    if (Array.isArray(columns) && columns.length > 0) {
      return columns;
    }
    if (data.length > 0 && typeof data[0] === "object") {
      return Object.keys(data[0]).slice(0, 5);
    }
    return [];
  }, [columns, data]);

  const totalPages = Math.max(1, Math.ceil(data.length / ROWS_PER_PAGE));
  const pageIndex = Math.min(currentPage, totalPages);

  const paginatedRows = useMemo(() => {
    const start = (pageIndex - 1) * ROWS_PER_PAGE;
    return data.slice(start, start + ROWS_PER_PAGE);
  }, [data, pageIndex]);

  const isEmpty = data.length === 0 || validColumns.length === 0;

  return (
    <WidgetCard
      type="data_table"
      title={title}
      reasoning={reasoning}
      isEmpty={isEmpty}
      emptyMessage="No table records to display"
      className="col-span-1 lg:col-span-2"
    >
      <div className="flex flex-col h-full justify-between">
        {/* Responsive Table Container */}
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/40">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-300">
                {validColumns.map((col) => (
                  <th
                    key={col}
                    className="px-3.5 py-2.5 font-semibold tracking-wider text-[11px] uppercase text-slate-300"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {paginatedRows.map((row, rowIndex) => (
                <tr
                  key={`row-${rowIndex}`}
                  className="hover:bg-slate-800/40 transition-colors duration-150"
                >
                  {validColumns.map((col) => {
                    const cellVal = row ? row[col] : "";
                    const displayVal =
                      cellVal !== null && cellVal !== undefined ? String(cellVal) : "—";
                    return (
                      <td
                        key={`${rowIndex}-${col}`}
                        className="px-3.5 py-2 text-slate-300 whitespace-nowrap font-mono text-[11px]"
                      >
                        {displayVal}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination & Status Footer */}
        {data.length > ROWS_PER_PAGE && (
          <div className="flex items-center justify-between pt-3 mt-2 text-xs text-slate-400">
            <span>
              Showing {(pageIndex - 1) * ROWS_PER_PAGE + 1}–
              {Math.min(pageIndex * ROWS_PER_PAGE, data.length)} of {data.length} rows
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={pageIndex <= 1}
                className="p-1 rounded bg-slate-800 border border-slate-700 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-700 text-slate-200 transition-colors"
                aria-label="Previous Page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 py-0.5 text-xs text-slate-300 font-medium">
                Page {pageIndex} of {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={pageIndex >= totalPages}
                className="p-1 rounded bg-slate-800 border border-slate-700 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-700 text-slate-200 transition-colors"
                aria-label="Next Page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </WidgetCard>
  );
}
