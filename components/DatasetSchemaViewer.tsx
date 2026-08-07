"use client";
import React, { useState } from "react";
import { CSVAnalysisResult } from "@/lib/types";
import { Calendar, Hash, Tag, Table as TableIcon, ChevronDown, ChevronUp } from "lucide-react";

interface DatasetSchemaViewerProps {
  analysis: CSVAnalysisResult;
  sampleRows?: Record<string, any>[];
}

export default function DatasetSchemaViewer({
  analysis,
  sampleRows = [],
}: DatasetSchemaViewerProps) {
  const [showPreview, setShowPreview] = useState(false);

  const { columns, columnTypes, totalRows } = analysis;

  const dateCols = columns.filter((c) => columnTypes[c] === "date");
  const numericCols = columns.filter((c) => columnTypes[c] === "numeric");
  const categoricalCols = columns.filter((c) => columnTypes[c] === "categorical");

  const previewData = sampleRows.length > 0 ? sampleRows : analysis.sampleRows || [];

  return (
    <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 sm:p-5 space-y-4">
      {/* Schema Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-bold text-white tracking-wide">
              Dataset Profile & Schema
            </h4>
            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">
              {columns.length} columns detected
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Classified across {totalRows.toLocaleString()} rows into temporal, numeric, and categorical types.
          </p>
        </div>

        {/* Quick summary counters */}
        <div className="flex items-center gap-2 text-xs">
          {dateCols.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-500/10 text-blue-300 border border-blue-500/20">
              <Calendar className="w-3 h-3" />
              {dateCols.length} Date
            </span>
          )}
          {numericCols.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
              <Hash className="w-3 h-3" />
              {numericCols.length} Numeric
            </span>
          )}
          {categoricalCols.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-500/10 text-purple-300 border border-purple-500/20">
              <Tag className="w-3 h-3" />
              {categoricalCols.length} Categorical
            </span>
          )}
        </div>
      </div>

      {/* Column Pills List */}
      <div className="flex flex-wrap gap-2">
        {columns.map((col) => {
          const type = columnTypes[col] || "categorical";

          let badgeStyle = "bg-slate-800 text-slate-300 border-slate-700";
          let icon = <Tag className="w-3 h-3" />;

          if (type === "date") {
            badgeStyle = "bg-blue-500/10 text-blue-300 border-blue-500/30";
            icon = <Calendar className="w-3 h-3 text-blue-400" />;
          } else if (type === "numeric") {
            badgeStyle = "bg-emerald-500/10 text-emerald-300 border-emerald-500/30";
            icon = <Hash className="w-3 h-3 text-emerald-400" />;
          } else {
            badgeStyle = "bg-purple-500/10 text-purple-300 border-purple-500/30";
            icon = <Tag className="w-3 h-3 text-purple-400" />;
          }

          return (
            <div
              key={col}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border ${badgeStyle}`}
            >
              {icon}
              <span className="font-semibold text-slate-200">{col}</span>
              <span className="text-[10px] opacity-70 uppercase tracking-wider font-mono">
                {type}
              </span>
            </div>
          );
        })}
      </div>

      {/* Collapsible Sample Rows Preview */}
      {previewData.length > 0 && (
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowPreview(!showPreview)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors font-medium"
          >
            <TableIcon className="w-3.5 h-3.5" />
            {showPreview ? "Hide preview rows" : `Preview sample records (${Math.min(previewData.length, 5)} rows)`}
            {showPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showPreview && (
            <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800 max-h-60">
              <table className="w-full text-left text-xs text-slate-300 border-collapse">
                <thead className="bg-slate-800/80 text-slate-400 font-semibold sticky top-0">
                  <tr>
                    {columns.map((c) => (
                      <th key={c} className="px-3 py-2 border-b border-slate-700 whitespace-nowrap">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 bg-slate-900/40">
                  {previewData.slice(0, 5).map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-800/40 transition-colors">
                      {columns.map((c) => (
                        <td key={c} className="px-3 py-1.5 whitespace-nowrap font-mono text-[11px] text-slate-300">
                          {String(row[c] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
