"use client";
import React, { useState } from "react";
import DashboardRenderer from "@/components/DashboardRenderer";
import { DashboardSpec } from "@/lib/types";

// Hardcoded mock dataset for Phase 3 visual verification
const MOCK_SALES_DATA = [
  { Month: "2024-01", Category: "Electronics", Region: "North America", Revenue: 45000, Expenses: 32000, Profit: 13000, UnitsSold: 320 },
  { Month: "2024-01", Category: "Clothing", Region: "North America", Revenue: 28000, Expenses: 19000, Profit: 9000, UnitsSold: 450 },
  { Month: "2024-01", Category: "Home & Kitchen", Region: "North America", Revenue: 21000, Expenses: 15000, Profit: 6000, UnitsSold: 210 },
  { Month: "2024-02", Category: "Electronics", Region: "North America", Revenue: 52000, Expenses: 35000, Profit: 17000, UnitsSold: 370 },
  { Month: "2024-02", Category: "Clothing", Region: "North America", Revenue: 31000, Expenses: 20000, Profit: 11000, UnitsSold: 510 },
  { Month: "2024-02", Category: "Home & Kitchen", Region: "North America", Revenue: 24000, Expenses: 16000, Profit: 8000, UnitsSold: 240 },
  { Month: "2024-03", Category: "Electronics", Region: "Europe", Revenue: 48000, Expenses: 33000, Profit: 15000, UnitsSold: 340 },
  { Month: "2024-03", Category: "Clothing", Region: "Europe", Revenue: 35000, Expenses: 22000, Profit: 13000, UnitsSold: 580 },
  { Month: "2024-03", Category: "Home & Kitchen", Region: "Europe", Revenue: 26000, Expenses: 17000, Profit: 9000, UnitsSold: 260 },
  { Month: "2024-04", Category: "Electronics", Region: "Europe", Revenue: 61000, Expenses: 39000, Profit: 22000, UnitsSold: 430 },
  { Month: "2024-04", Category: "Clothing", Region: "Europe", Revenue: 39000, Expenses: 24000, Profit: 15000, UnitsSold: 620 },
  { Month: "2024-04", Category: "Home & Kitchen", Region: "Europe", Revenue: 29000, Expenses: 19000, Profit: 10000, UnitsSold: 290 },
];

// Hardcoded mock dashboard specification covering all 5 widget types
const MOCK_DASHBOARD_SPEC: DashboardSpec = {
  title: "Executive Revenue & Operations Dashboard",
  widgets: [
    {
      type: "metric_card",
      title: "Total Revenue Generated",
      column: "Revenue",
      aggregation: "sum",
      reasoning: "High-level headline KPI tracking gross top-line earnings across all product lines.",
    },
    {
      type: "metric_card",
      title: "Average Monthly Profit",
      column: "Profit",
      aggregation: "avg",
      reasoning: "Evaluates standard monthly profitability to benchmark performance targets.",
    },
    {
      type: "line_chart",
      title: "Revenue Trajectory Over Time",
      x_column: "Month",
      y_column: "Revenue",
      reasoning: "Month is a temporal field, so a continuous line chart effectively highlights monthly growth velocity.",
    },
    {
      type: "bar_chart",
      title: "Profitability by Product Category",
      x_column: "Category",
      y_column: "Profit",
      reasoning: "Category is discrete and categorical, making a bar comparison ideal for ranking segment contribution.",
    },
    {
      type: "pie_chart",
      title: "Regional Sales Distribution",
      column: "Region",
      reasoning: "Shows the relative market share distribution between North America and European territories.",
    },
    {
      type: "data_table",
      title: "Granular Performance Records",
      columns: ["Month", "Category", "Region", "Revenue", "Expenses", "Profit", "UnitsSold"],
      reasoning: "Provides line-item auditability so operators can inspect raw financial metrics directly.",
    },
  ],
};

export default function Home() {
  const [useEmptyData, setUseEmptyData] = useState(false);

  const activeData = useEmptyData ? [] : MOCK_SALES_DATA;

  return (
    <main className="min-h-screen bg-[#090d16] text-slate-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Phase 3 Visual Verification Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl bg-slate-900/60 border border-slate-800">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-2">
              Phase 3: Widget Library Visual Verification
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white">
              Self-Contained Pre-built Widgets Test Harness
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Visualizing all 5 widgets (Line Chart, Bar Chart, Pie Chart, Metric Card, Data Table) with static mock data.
            </p>
          </div>

          {/* Test Control Buttons */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setUseEmptyData(!useEmptyData)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-all ${
                useEmptyData
                  ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                  : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700"
              }`}
            >
              {useEmptyData ? "Switch to Real Mock Data" : "Test Empty State Resilience"}
            </button>
          </div>
        </div>

        {/* Dashboard Renderer View */}
        <DashboardRenderer spec={MOCK_DASHBOARD_SPEC} data={activeData} />
      </div>
    </main>
  );
}
