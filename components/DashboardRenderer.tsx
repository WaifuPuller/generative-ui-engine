"use client";
import React from "react";
import { DashboardSpec, WidgetSpec } from "@/lib/types";
import LineChartWidget from "./widgets/LineChartWidget";
import BarChartWidget from "./widgets/BarChartWidget";
import PieChartWidget from "./widgets/PieChartWidget";
import MetricCardWidget from "./widgets/MetricCardWidget";
import DataTableWidget from "./widgets/DataTableWidget";
import { LayoutDashboard } from "lucide-react";

export interface DashboardRendererProps {
  spec: DashboardSpec;
  data: Record<string, any>[];
  className?: string;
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
}: DashboardRendererProps) {
  if (!spec || !Array.isArray(spec.widgets) || spec.widgets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center rounded-xl bg-slate-900/50 border border-slate-800 text-slate-400">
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {spec.title || "Generated Dashboard"}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Rendered from {data?.length || 0} dataset records across {spec.widgets.length} UI widgets
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            ● Live Interactive UI
          </span>
        </div>
      </div>

      {/* Responsive Grid Layout */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {spec.widgets.map((widget, i) => renderWidget(widget, data, i))}
      </div>
    </div>
  );
}
