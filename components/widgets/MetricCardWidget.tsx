"use client";
import React, { useMemo } from "react";
import WidgetCard from "./WidgetCard";
import { MetricAggregation } from "@/lib/types";
import { calculateAggregation, formatMetricValue } from "@/lib/aggregations";
import { Calculator, Layers } from "lucide-react";

export interface MetricCardWidgetProps {
  title: string;
  reasoning: string;
  column: string;
  aggregation: MetricAggregation;
  data: Record<string, any>[];
}

const AGGREGATION_LABELS: Record<MetricAggregation, string> = {
  sum: "Total Sum",
  avg: "Average",
  count: "Count",
  max: "Maximum",
  min: "Minimum",
};

export default function MetricCardWidget({
  title,
  reasoning,
  column,
  aggregation = "sum",
  data = [],
}: MetricCardWidgetProps) {
  const metricValue = useMemo(() => {
    if (!data || data.length === 0 || !column) {
      return null;
    }
    return calculateAggregation(data, column, aggregation);
  }, [data, column, aggregation]);

  const isEmpty = metricValue === null;
  const formattedNumber = metricValue !== null ? formatMetricValue(metricValue) : "0";
  const aggLabel = AGGREGATION_LABELS[aggregation] || aggregation.toUpperCase();

  return (
    <WidgetCard
      type="metric_card"
      title={title}
      reasoning={reasoning}
      isEmpty={isEmpty}
      emptyMessage={`Unable to calculate ${aggregation} for column "${column}"`}
    >
      <div className="flex flex-col justify-between h-full py-3">
        {/* Aggregation Badge & Column */}
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/30 uppercase tracking-wider">
            <Calculator className="w-3 h-3" />
            {aggLabel}
          </span>
          <span className="text-xs text-slate-400 font-mono truncate max-w-[150px]">
            {column}
          </span>
        </div>

        {/* Large Metric Display */}
        <div className="my-6">
          <div className="text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-teal-300 to-indigo-300 tracking-tight font-mono">
            {formattedNumber}
          </div>
          {metricValue !== null && Math.abs(metricValue) >= 10000 && (
            <p className="text-xs text-slate-400 mt-1 font-mono">
              Exact: {metricValue.toLocaleString("en-US")}
            </p>
          )}
        </div>

        {/* Dataset sample context */}
        <div className="flex items-center gap-1.5 text-xs text-slate-400 pt-2 border-t border-slate-800/80">
          <Layers className="w-3.5 h-3.5 text-slate-400" />
          <span>Calculated over {data.length} records</span>
        </div>
      </div>
    </WidgetCard>
  );
}
