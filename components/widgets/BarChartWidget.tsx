"use client";
import React, { useMemo, useState, useEffect } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from "recharts";
import WidgetCard from "./WidgetCard";
import { aggregateByGroup, formatMetricValue } from "@/lib/aggregations";

export interface BarChartWidgetProps {
  title: string;
  reasoning: string;
  x_column: string;
  y_column: string;
  data: Record<string, any>[];
}

const BAR_COLORS = [
  "#06b6d4",
  "#3b82f6",
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#f43f5e",
  "#10b981",
  "#f59e0b",
];

export default function BarChartWidget({
  title,
  reasoning,
  x_column,
  y_column,
  data = [],
}: BarChartWidgetProps) {
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);

  const chartData = useMemo(() => {
    if (!data || data.length === 0 || !x_column || !y_column) {
      return [];
    }
    return aggregateByGroup(data, x_column, y_column, "sum");
  }, [data, x_column, y_column]);

  const isEmpty = !isMounted || chartData.length === 0;

  return (
    <WidgetCard
      type="bar_chart"
      title={title}
      reasoning={reasoning}
      isEmpty={isEmpty}
      emptyMessage={`No valid category/value data found for columns "${x_column}" and "${y_column}"`}
    >
      <div className="w-full h-[260px]">
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={chartData} margin={{ top: 10, right: 15, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
            <XAxis
              dataKey="group"
              stroke="#64748b"
              fontSize={12}
              tickLine={false}
              axisLine={{ stroke: "#334155" }}
              tickFormatter={(val) => (String(val).length > 12 ? `${String(val).slice(0, 10)}...` : String(val))}
            />
            <YAxis
              stroke="#64748b"
              fontSize={12}
              tickLine={false}
              axisLine={{ stroke: "#334155" }}
              tickFormatter={(val) => formatMetricValue(val)}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (active && payload && payload.length) {
                  return (
                    <div className="bg-slate-900/95 border border-slate-700 p-3 rounded-lg shadow-xl text-xs backdrop-blur-md">
                      <p className="font-semibold text-slate-200 mb-1">{label}</p>
                      <p className="text-cyan-400 font-medium">
                        {y_column}: <span className="text-white font-bold">{formatMetricValue(payload[0].value as number)}</span>
                      </p>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Bar dataKey="value" radius={[5, 5, 0, 0]} maxBarSize={48} isAnimationActive={false}>
              {chartData.map((_, index) => (
                <Cell key={`bar-cell-${index}`} fill={BAR_COLORS[index % BAR_COLORS.length]} fillOpacity={0.9} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </WidgetCard>
  );
}
