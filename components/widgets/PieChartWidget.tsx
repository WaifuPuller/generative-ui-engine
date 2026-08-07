"use client";
import React, { useMemo, useState, useEffect } from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from "recharts";
import WidgetCard from "./WidgetCard";
import { aggregateFrequencies } from "@/lib/aggregations";

export interface PieChartWidgetProps {
  title: string;
  reasoning: string;
  column: string;
  data: Record<string, any>[];
}

const PIE_COLORS = [
  "#3b82f6",
  "#06b6d4",
  "#10b981",
  "#8b5cf6",
  "#f59e0b",
  "#ec4899",
  "#6366f1",
  "#64748b",
];

export default function PieChartWidget({
  title,
  reasoning,
  column,
  data = [],
}: PieChartWidgetProps) {
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);

  const chartData = useMemo(() => {
    if (!data || data.length === 0 || !column) {
      return [];
    }
    return aggregateFrequencies(data, column, 7);
  }, [data, column]);

  const totalCount = useMemo(() => {
    return chartData.reduce((acc, item) => acc + item.value, 0);
  }, [chartData]);

  const isEmpty = !isMounted || chartData.length === 0;

  return (
    <WidgetCard
      type="pie_chart"
      title={title}
      reasoning={reasoning}
      isEmpty={isEmpty}
      emptyMessage={`No valid category distribution found for column "${column}"`}
    >
      <div className="w-full h-[260px] flex items-center justify-center">
        <ResponsiveContainer width="100%" height={260}>
          <PieChart>
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const item = payload[0];
                  const percent = totalCount > 0 ? ((Number(item.value) / totalCount) * 100).toFixed(1) : "0";
                  return (
                    <div className="bg-slate-900/95 border border-slate-700 p-3 rounded-lg shadow-xl text-xs backdrop-blur-md">
                      <p className="font-semibold text-slate-200 mb-1">{item.name}</p>
                      <p className="text-slate-300">
                        Count: <span className="text-white font-bold">{item.value}</span> ({percent}%)
                      </p>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Legend
              verticalAlign="bottom"
              height={36}
              iconType="circle"
              iconSize={8}
              formatter={(value) => <span className="text-xs text-slate-400">{value}</span>}
            />
            <Pie
              data={chartData}
              cx="50%"
              cy="45%"
              innerRadius={55}
              outerRadius={80}
              paddingAngle={3}
              dataKey="value"
              nameKey="name"
              isAnimationActive={false}
            >
              {chartData.map((_, index) => (
                <Cell
                  key={`pie-cell-${index}`}
                  fill={PIE_COLORS[index % PIE_COLORS.length]}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
    </WidgetCard>
  );
}
