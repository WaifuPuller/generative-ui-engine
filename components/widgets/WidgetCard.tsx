"use client";
import React from "react";
import { 
  TrendingUp, 
  BarChart3, 
  PieChart as PieIcon, 
  Hash, 
  Table2, 
  AlertCircle,
  Lightbulb
} from "lucide-react";
import { WidgetType } from "@/lib/types";

interface WidgetCardProps {
  type: WidgetType;
  title: string;
  reasoning: string;
  children: React.ReactNode;
  isEmpty?: boolean;
  emptyMessage?: string;
  className?: string;
}

const widgetIcons: Record<WidgetType, React.ComponentType<{ className?: string }>> = {
  line_chart: TrendingUp,
  bar_chart: BarChart3,
  pie_chart: PieIcon,
  metric_card: Hash,
  data_table: Table2,
};

const widgetTypeLabels: Record<WidgetType, string> = {
  line_chart: "Line Chart",
  bar_chart: "Bar Chart",
  pie_chart: "Pie Breakdown",
  metric_card: "KPI Metric",
  data_table: "Data Table",
};

export default function WidgetCard({
  type,
  title,
  reasoning,
  children,
  isEmpty = false,
  emptyMessage = "No data available for this visualization",
  className = "",
}: WidgetCardProps) {
  const Icon = widgetIcons[type] || BarChart3;
  const typeLabel = widgetTypeLabels[type] || type;

  return (
    <div
      className={`flex flex-col bg-[#111827]/90 border border-slate-800 rounded-xl shadow-lg shadow-black/20 backdrop-blur-md overflow-hidden transition-all duration-200 hover:border-slate-700/80 ${className}`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80 bg-slate-900/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
            <Icon className="w-4 h-4" />
          </div>
          <h3 className="text-base font-semibold text-slate-100 truncate tracking-tight">
            {title || "Untitled Widget"}
          </h3>
        </div>
        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700/60 uppercase tracking-wider shrink-0 ml-2">
          {typeLabel}
        </span>
      </div>

      {/* Card Content Body */}
      <div className="p-5 flex-1 flex flex-col justify-center min-h-[260px]">
        {isEmpty ? (
          <div className="flex flex-col items-center justify-center p-6 text-center text-slate-400">
            <AlertCircle className="w-8 h-8 text-slate-500 mb-2 stroke-[1.5]" />
            <p className="text-sm font-medium">{emptyMessage}</p>
          </div>
        ) : (
          children
        )}
      </div>

      {/* Explainability Footer Reasoning */}
      {reasoning && (
        <div className="px-5 py-3 border-t border-slate-800/60 bg-slate-900/60 flex items-start gap-2.5">
          <Lightbulb className="w-3.5 h-3.5 text-amber-400/90 shrink-0 mt-0.5" />
          <p className="text-xs text-slate-400 leading-relaxed font-normal">
            <span className="text-slate-300 font-medium mr-1">Design Reasoning:</span>
            {reasoning}
          </p>
        </div>
      )}
    </div>
  );
}
