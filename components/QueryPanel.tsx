"use client";
import React, { useMemo, useState } from "react";
import {
  Search,
  Loader2,
  AlertCircle,
  Calculator,
  CornerDownLeft,
  ShieldCheck,
} from "lucide-react";
import { CSVAnalysisResult, QueryResult } from "@/lib/types";
import { executeQuery } from "@/lib/query-executor";
import { formatMetricValue } from "@/lib/aggregations";
import {
  getCategoricalColumns,
  getDateColumns,
  getNumericColumns,
} from "@/lib/column-utils";
import type { QueryDataResponse } from "@/app/api/query-data/route";

interface QueryPanelProps {
  analysis: CSVAnalysisResult;
  data: Record<string, any>[];
  disabled?: boolean;
}

/**
 * Ask-a-question panel.
 *
 * The model returns only a plan; every number rendered here is computed locally by
 * executeQuery over the same rows the charts use. The plan is displayed alongside the
 * answer so the calculation is auditable rather than taken on trust.
 */
export default function QueryPanel({ analysis, data, disabled = false }: QueryPanelProps) {
  const [question, setQuestion] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Suggestions built from the dataset's own columns, so they always make sense.
  const suggestions = useMemo(() => {
    const numeric = getNumericColumns(analysis);
    const dates = getDateColumns(analysis);
    const categoricals = getCategoricalColumns(analysis);
    const out: string[] = [];

    if (numeric[0] && dates[0]) out.push(`Which ${dates[0]} had the highest ${numeric[0]}?`);
    if (numeric[0]) out.push(`What is the total ${numeric[0]}?`);
    if (numeric[0] && categoricals[0]) out.push(`Average ${numeric[0]} by ${categoricals[0]}`);
    if (numeric[1] && categoricals[0]) out.push(`Top 3 ${categoricals[0]} by ${numeric[1]}`);

    return out.slice(0, 4);
  }, [analysis]);

  const runQuery = async (raw?: string) => {
    const q = (raw ?? question).trim();
    if (q === "" || isRunning || disabled) return;

    setQuestion(q);
    setIsRunning(true);
    setErrorMessage(null);
    setResult(null);

    try {
      const res = await fetch("/api/query-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, analysis }),
      });

      const payload: QueryDataResponse = await res.json();

      if (!res.ok || !payload.spec) {
        setErrorMessage(
          payload.error ||
            "That question couldn't be turned into a calculation over this dataset."
        );
        return;
      }

      // The arithmetic happens here, locally, over the real rows.
      setResult(executeQuery(payload.spec, data));
    } catch (err: any) {
      setErrorMessage(err?.message || "Failed to run the question.");
    } finally {
      setIsRunning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      runQuery();
    }
  };

  const maxRowValue = result?.rows.length
    ? Math.max(...result.rows.map((r) => Math.abs(r.value)))
    : 0;

  return (
    <div className="rounded-2xl bg-slate-900/40 border border-slate-800/80 p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5 text-blue-400" />
          Ask a question about this data
        </label>
        <span className="text-[11px] text-slate-500 hidden sm:inline-flex items-center gap-1">
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          Answers computed in code, never by the model
        </span>
      </div>

      <div className="relative rounded-xl bg-slate-900/80 border border-slate-800 focus-within:border-blue-500/80 focus-within:ring-1 focus-within:ring-blue-500/40 transition-all flex items-center">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled || isRunning}
          placeholder="e.g. 'which month had the highest burn?'"
          className="flex-1 bg-transparent px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => runQuery()}
          disabled={disabled || isRunning || question.trim() === ""}
          className="mr-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
        >
          {isRunning ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Working
            </>
          ) : (
            <>
              Ask
              <CornerDownLeft className="w-3.5 h-3.5 opacity-80" />
            </>
          )}
        </button>
      </div>

      {suggestions.length > 0 && !result && !isRunning && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={disabled || isRunning}
              onClick={() => runQuery(s)}
              className="text-left text-[11px] px-3 py-1.5 rounded-lg bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-blue-600/60 hover:bg-slate-800/80 hover:text-white transition-all disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {errorMessage && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h5 className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Couldn&apos;t interpret that
            </h5>
            <p className="text-xs text-amber-200/90 mt-0.5">{errorMessage}</p>
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
          {/* Headline answer */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4">
            <p className="text-[11px] text-slate-400 mb-1">{result.spec.intent}</p>
            <p className="text-2xl sm:text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-teal-300 to-indigo-300 tracking-tight font-mono">
              {result.scalar !== null
                ? formatMetricValue(result.scalar)
                : result.rows.length >= 1 && (result.spec.limit === 1 || result.spec.sort)
                ? `${result.rows[0].label} — ${formatMetricValue(result.rows[0].value)}`
                : result.answer}
            </p>
            {result.scalar !== null && (
              <p className="text-xs text-slate-400 mt-1 font-mono">
                Exact: {result.scalar.toLocaleString("en-US")}
              </p>
            )}
          </div>

          {/* Grouped breakdown */}
          {result.rows.length > 0 && !(result.rows.length === 1 && result.spec.limit === 1) && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 overflow-hidden">
              {result.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center gap-3 px-4 py-2 border-b border-slate-800/60 last:border-b-0"
                >
                  <span className="text-xs text-slate-300 font-medium w-32 truncate shrink-0">
                    {row.label}
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400"
                      style={{
                        width: maxRowValue > 0 ? `${(Math.abs(row.value) / maxRowValue) * 100}%` : "0%",
                      }}
                    />
                  </div>
                  <span className="text-xs text-white font-bold font-mono w-20 text-right shrink-0">
                    {formatMetricValue(row.value)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Auditability: show the plan that produced the number */}
          <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-slate-900/60 border border-slate-800/60">
            <Calculator className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-slate-400 leading-relaxed font-mono">
              <span className="text-slate-300 font-semibold font-sans mr-1">Computed locally:</span>
              {result.spec.aggregation}
              {result.spec.metric ? `(${result.spec.metric})` : "(rows)"}
              {result.spec.groupBy ? ` grouped by ${result.spec.groupBy}` : ""}
              {result.spec.filters?.length
                ? ` where ${result.spec.filters
                    .map((f) => `${f.column} ${f.operator} ${f.value}`)
                    .join(" and ")}`
                : ""}
              {result.spec.sort ? ` sorted ${result.spec.sort}` : ""}
              {result.spec.limit ? ` limit ${result.spec.limit}` : ""}
              <span className="text-slate-500"> · over {result.matchedRows.toLocaleString()} rows</span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
