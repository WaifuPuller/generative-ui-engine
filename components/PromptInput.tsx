"use client";
import React, { useState } from "react";
import { Sparkles, ArrowRight, Loader2, RefreshCw } from "lucide-react";

interface PromptInputProps {
  prompt: string;
  onChange: (value: string) => void;
  onGenerate: () => void;
  isGenerating: boolean;
  disabled?: boolean;
  /** True once a dataset exists (uploaded or synthesized) — changes the copy and suggestions. */
  hasDataset?: boolean;
}

/** Shown when a dataset is loaded: the prompt shapes widgets over known columns. */
const DATASET_SUGGESTIONS = [
  "Show executive revenue trends and category performance.",
  "Summarize key business KPIs and historical progression.",
  "Compare product categories and highlight top volume drivers.",
  "Give me an executive dashboard with high-level metrics and details.",
];

/** Shown with no dataset: the prompt has to imply an entire domain, not just a layout. */
const COLD_START_SUGGESTIONS = [
  "Set up a dashboard to track my startup's burn rate.",
  "Track warehouse inventory levels, stock alerts, and suppliers.",
  "Monitor patient admissions and bed occupancy by department.",
  "Show delivery fleet utilisation and fuel cost per route.",
];

export default function PromptInput({
  prompt,
  onChange,
  onGenerate,
  isGenerating,
  disabled = false,
  hasDataset = false,
}: PromptInputProps) {
  const suggestions = hasDataset ? DATASET_SUGGESTIONS : COLD_START_SUGGESTIONS;
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (!isGenerating && !disabled) {
        onGenerate();
      }
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-blue-400" />
          Natural-Language Dashboard Request
        </label>
        <span className="text-[11px] text-slate-500 hidden sm:inline">
          Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[10px]">Ctrl+Enter</kbd> to generate
        </span>
      </div>

      <div className="relative rounded-xl bg-slate-900/80 border border-slate-800 focus-within:border-blue-500/80 focus-within:ring-1 focus-within:ring-blue-500/40 transition-all">
        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled || isGenerating}
          placeholder={
            hasDataset
              ? "e.g. 'Show me revenue trends over time, compare profit by category, and highlight total earnings with key KPIs...'"
              : "e.g. 'Set up a dashboard to track my startup's burn rate' — no file needed, the engine will design the data too..."
          }
          className="w-full bg-transparent px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 bg-slate-950/40 border-t border-slate-800/60 rounded-b-xl">
          <div className="text-[11px] text-slate-400">
            {prompt.trim().length > 0 ? (
              <span className="text-slate-300">{prompt.trim().length} characters</span>
            ) : (
              <span>Or click a suggestion below to populate prompt</span>
            )}
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {prompt.trim().length > 0 && !isGenerating && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 transition-colors"
              >
                Clear
              </button>
            )}

            <button
              type="button"
              onClick={onGenerate}
              disabled={disabled || isGenerating}
              className={`inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold transition-all shadow-lg select-none ${
                disabled
                  ? "bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/50"
                  : isGenerating
                  ? "bg-blue-600 text-white cursor-wait opacity-90 shadow-blue-900/40 ring-2 ring-blue-400/40 animate-pulse"
                  : "bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-500 hover:to-indigo-500 active:scale-[0.98] shadow-blue-900/30"
              }`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Generating Dashboard...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {hasDataset ? "Generate Dashboard" : "Design & Generate"}
                  <ArrowRight className="w-3.5 h-3.5 opacity-80" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Suggested Prompt Chips */}
      <div className="space-y-1.5 pt-1">
        <span className="text-[11px] text-slate-400 font-medium">
          {hasDataset ? "Quick Prompt Suggestions:" : "No data? Try one of these:"}
        </span>
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isGenerating || disabled}
              onClick={() => onChange(s)}
              className="text-left text-[11px] px-3 py-1.5 rounded-lg bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-slate-700 hover:bg-slate-800/80 hover:text-white transition-all disabled:opacity-50"
            >
              "{s}"
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
