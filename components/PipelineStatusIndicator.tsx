"use client";
import React from "react";
import { CheckCircle2, Loader2, Sparkles, ShieldCheck, LayoutGrid, FileSpreadsheet } from "lucide-react";

export type PipelineStage =
  | "idle"
  | "synthesizing"
  | "analyzing"
  | "generating"
  | "validating"
  | "rendering"
  | "complete"
  | "error";

interface PipelineStatusIndicatorProps {
  stage: PipelineStage;
  message?: string;
  source?: "gemini" | "retry" | "fallback" | null;
  attempts?: number;
  /**
   * "synthesis" when the dataset was invented from the prompt (no file uploaded).
   * Relabels step 1 so the user can see the extra reasoning step actually happened.
   */
  mode?: "upload" | "synthesis";
}

interface StepInfo {
  id: string;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}

function buildSteps(mode: "upload" | "synthesis"): StepInfo[] {
  return [
    mode === "synthesis"
      ? { id: "csv", title: "1. Dataset Synthesis", desc: "Invent a realistic dataset from the prompt", icon: FileSpreadsheet }
      : { id: "csv", title: "1. Dataset Ingestion", desc: "Profile CSV schema & data types", icon: FileSpreadsheet },
    { id: "gemini", title: "2. Gemini AI Synthesis", desc: "Generate widget layout & specs", icon: Sparkles },
    { id: "validate", title: "3. Schema Validation", desc: "Strict 1-5 limit & column fidelity", icon: ShieldCheck },
    { id: "render", title: "4. Dashboard Assembly", desc: "Render interactive UI components", icon: LayoutGrid },
  ];
}

export default function PipelineStatusIndicator({
  stage,
  message,
  source,
  attempts,
  mode = "upload",
}: PipelineStatusIndicatorProps) {
  if (stage === "idle") return null;

  const STEPS = buildSteps(mode);

  // Determine current active step index (0-based)
  let activeIndex = 0;
  if (stage === "synthesizing" || stage === "analyzing") activeIndex = 0;
  else if (stage === "generating") activeIndex = 1;
  else if (stage === "validating") activeIndex = 2;
  else if (stage === "rendering") activeIndex = 3;
  else if (stage === "complete") activeIndex = 4;

  return (
    <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {stage !== "complete" && stage !== "error" ? (
            <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          )}
          <h5 className="text-xs font-bold text-slate-200 tracking-wider uppercase">
            Execution Pipeline Status
          </h5>
        </div>

        {stage === "complete" && source && (
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              source === "gemini"
                ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                : source === "retry"
                ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                : "bg-blue-500/10 text-blue-300 border-blue-500/30"
            }`}
          >
            {source === "gemini"
              ? "● Gemini First-Pass"
              : source === "retry"
              ? "● Gemini Self-Corrected"
              : "● Deterministic Fallback"}
            {attempts ? ` (${attempts} att)` : ""}
          </span>
        )}
      </div>

      {/* Progress Steps Horizontal Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
        {STEPS.map((step, idx) => {
          const StepIcon = step.icon;
          const isDone = activeIndex > idx;
          const isCurrent = activeIndex === idx;

          return (
            <div
              key={step.id}
              className={`p-2.5 rounded-lg border text-left transition-all ${
                isDone
                  ? "bg-emerald-950/20 border-emerald-500/30 text-slate-300"
                  : isCurrent
                  ? "bg-blue-600/15 border-blue-500/50 text-white ring-1 ring-blue-500/30"
                  : "bg-slate-950/40 border-slate-800/80 text-slate-500"
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                {isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : isCurrent ? (
                  <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin shrink-0" />
                ) : (
                  <StepIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
                <span
                  className={`text-[11px] font-bold truncate ${
                    isDone ? "text-emerald-300" : isCurrent ? "text-blue-300" : "text-slate-400"
                  }`}
                >
                  {step.title}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 line-clamp-1">
                {step.desc}
              </p>
            </div>
          );
        })}
      </div>

      {message && (
        <p className="text-xs text-slate-400 font-mono pt-1 text-center sm:text-left">
          {message}
        </p>
      )}
    </div>
  );
}
