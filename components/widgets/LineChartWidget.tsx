"use client";
import React, { useMemo, useState, useEffect } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Area,
  AreaChart,
} from "recharts";
import WidgetCard from "./WidgetCard";
import {
  aggregateByGroup,
  formatMetricValue,
  sortGroupsChronologically,
} from "@/lib/aggregations";

export interface LineChartWidgetProps {
  title: string;
  reasoning: string;
  x_column: string;
  y_column: string;
  data: Record<string, any>[];
}

export default function LineChartWidget({
  title,
  reasoning,
  x_column,
  y_column,
  data = [],
}: LineChartWidgetProps) {
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);

  const chartData = useMemo(() => {
    if (!data || data.length === 0 || !x_column || !y_column) {
      return [];
    }
    // Aggregate values for each x_column group to prevent duplicate keys, then order them
    // in time. A line chart implies a sequence, so plotting groups in source-file order
    // draws a trend that runs backwards whenever the CSV is not already sorted.
    return sortGroupsChronologically(
      aggregateByGroup(data, x_column, y_column, "sum")
    );
  }, [data, x_column, y_column]);

  const isEmpty = !isMounted || chartData.length === 0;

  return (
    <WidgetCard
      type="line_chart"
      title={title}
      reasoning={reasoning}
      isEmpty={isEmpty}
      emptyMessage={`No valid trend data found for columns "${x_column}" and "${y_column}"`}
    >
      <div className="w-full h-[260px]">
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={chartData} margin={{ top: 10, right: 15, left: -10, bottom: 0 }}>
            <defs>
              <linearGradient id="lineColorGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
              </linearGradient>
            </defs>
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
                      <p className="text-blue-400 font-medium">
                        {y_column}: <span className="text-white font-bold">{formatMetricValue(payload[0].value as number)}</span>
                      </p>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke="#3b82f6"
              strokeWidth={2.5}
              fillOpacity={1}
              fill="url(#lineColorGradient)"
              isAnimationActive={false}
              activeDot={{ r: 5, fill: "#60a5fa", stroke: "#1e3a8a", strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </WidgetCard>
  );
}
