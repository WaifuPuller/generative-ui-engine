"use client";
import React, { useState } from "react";
import { DashboardSpec, WidgetSpec } from "@/lib/types";
import LineChartWidget from "./widgets/LineChartWidget";
import BarChartWidget from "./widgets/BarChartWidget";
import PieChartWidget from "./widgets/PieChartWidget";
import MetricCardWidget from "./widgets/MetricCardWidget";
import DataTableWidget from "./widgets/DataTableWidget";
import { LayoutDashboard, Code, Check, Copy, Sparkles, RefreshCw } from "lucide-react";

export interface DashboardRendererProps {
  spec: DashboardSpec;
  data: Record<string, any>[];
  className?: string;
  source?: "gemini" | "retry" | "fallback";
  attempts?: number;
  onNewQuery?: () => void;
}

function renderWidget(widget: WidgetSpec, data: Record<string, any>[], index: number) {
  const key = `${widget.type}-${index}-${widget.title}`;

  switch (widget.type) {
    case "line_chart":
      return (
        <LineChartWidget
          key={key}
          title={widget.title}
          reasoning={widget.reasoning}
          x_column={widget.x_column}
          y_column={widget.y_column}
          data={data}
        />
      );
    case "bar_chart":
      return (
        <BarChartWidget
          key={key}
          title={widget.title}
          reasoning={widget.reasoning}
          x_column={widget.x_column}
          y_column={widget.y_column}
          data={data}
        />
      );
    case "pie_chart":
      return (
        <PieChartWidget
          key={key}
          title={widget.title}
          reasoning={widget.reasoning}
          column={widget.column}
          data={data}
        />
      );
    case "metric_card":
      return (
        <MetricCardWidget
          key={key}
          title={widget.title}
          reasoning={widget.reasoning}
          column={widget.column}
          aggregation={widget.aggregation}
          data={data}
        />
      );
    case "data_table":
      return (
        <DataTableWidget
          key={key}
          title={widget.title}
          reasoning={widget.reasoning}
          columns={widget.columns}
          data={data}
        />
      );
    default:
      return null;
  }
}

export default function DashboardRenderer({
  spec,
  data,
  className = "",
  source,
  attempts,
  onNewQuery,
}: DashboardRendererProps) {
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyJson = () => {
    navigator.clipboard.writeText(JSON.stringify(spec, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!spec || !Array.isArray(spec.widgets) || spec.widgets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center rounded-2xl bg-slate-900/50 border border-slate-800 text-slate-400">
        <LayoutDashboard className="w-10 h-10 text-slate-500 mb-3" />
        <h4 className="text-base font-semibold text-slate-300">No Widgets Defined</h4>
        <p className="text-xs text-slate-400 mt-1 max-w-sm">
          The dashboard specification contains no active widget configurations.
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Dashboard Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5 flex-wrap">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              {spec.title || "Generated Dashboard"}
            </h2>

            {source && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  source === "gemini"
                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                    : source === "retry"
                    ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                    : "bg-blue-500/10 text-blue-300 border-blue-500/30"
                }`}
              >
                <Sparkles className="w-3 h-3" />
                {source === "gemini"
                  ? "Gemini AI (1st Pass)"
                  : source === "retry"
                  ? "Gemini AI (Self-Corrected)"
                  : "Deterministic Fallback"}
                {attempts ? ` • ${attempts} attempt(s)` : ""}
              </span>
            )}
          </div>

          <p className="text-xs text-slate-400">
            Synthesized across {data?.length || 0} dataset records • {spec.widgets.length} UI widgets rendered
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowJsonModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/80 text-slate-300 border border-slate-700 hover:bg-slate-700/80 hover:text-white transition-all shadow-sm"
          >
            <Code className="w-3.5 h-3.5 text-blue-400" />
            Inspect Schema JSON
          </button>

          {onNewQuery && (
            <button
              type="button"
              onClick={onNewQuery}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600/20 text-blue-300 border border-blue-500/30 hover:bg-blue-600/30 hover:text-white transition-all shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              New Prompt
            </button>
          )}
        </div>
      </div>

      {/* Responsive Grid Layout */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {spec.widgets.map((widget, i) => renderWidget(widget, data, i))}
      </div>

      {/* Inspect JSON Modal */}
      {showJsonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="relative w-full max-w-2xl max-h-[85vh] rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
              <div className="flex items-center gap-2">
                <Code className="w-4 h-4 text-blue-400" />
                <h3 className="text-sm font-bold text-white">
                  Dashboard Specification (Schema JSON)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-800 text-slate-300 hover:text-white border border-slate-700 transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied!" : "Copy JSON"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowJsonModal(false)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1 bg-slate-950 font-mono text-xs text-slate-200">
              <pre className="whitespace-pre-wrap leading-relaxed">
                {JSON.stringify(spec, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
