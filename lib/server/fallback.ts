import {
  CSVAnalysisResult,
  DashboardSpec,
  WidgetSpec,
} from "../types";
import {
  getCategoricalColumns,
  getDateColumns,
  getNumericColumns,
} from "../column-utils";

/**
 * Pure deterministic fallback generator.
 * Inspects dataset column classifications and synthesizes a guaranteed valid DashboardSpec
 * with between 1 and 5 widgets.
 *
 * Guaranteed to pass validateDashboardSpec with zero errors.
 */
export function generateDeterministicFallback(
  analysis: CSVAnalysisResult
): DashboardSpec {
  if (!analysis || !Array.isArray(analysis.columns) || analysis.columns.length === 0) {
    // Edge case: Empty dataset metadata
    return {
      title: "Default Dataset Overview",
      widgets: [
        {
          type: "data_table",
          title: "Raw Data View",
          reasoning: "Fallback data table to inspect available records.",
          columns: [],
        },
      ],
    };
  }

  const numericCols = getNumericColumns(analysis);
  const dateCols = getDateColumns(analysis);
  const catCols = getCategoricalColumns(analysis);

  const candidateWidgets: WidgetSpec[] = [];

  // 1. Primary Metric Card (Sum/Avg of first numeric column, or Count of first column)
  if (numericCols.length > 0) {
    const primaryNum = numericCols[0];
    const isRateOrPercentage = /rate|percent|percentage|avg|average|ratio|margin|conversion|churn/i.test(primaryNum);
    const agg = isRateOrPercentage ? "avg" : "sum";
    const titlePrefix = isRateOrPercentage ? "Average" : "Total";
    candidateWidgets.push({
      type: "metric_card",
      title: `${titlePrefix} ${formatColumnLabel(primaryNum)}`,
      reasoning: `High-level summary metric tracking ${isRateOrPercentage ? "average" : "aggregate sum"} of ${primaryNum}.`,
      column: primaryNum,
      aggregation: agg,
    });
  } else {
    const fallbackCol = analysis.columns[0];
    candidateWidgets.push({
      type: "metric_card",
      title: `Total Record Count`,
      reasoning: `Total volume of records recorded in dataset.`,
      column: fallbackCol,
      aggregation: "count",
    });
  }

  // 2. Line Chart (Temporal trend if date column + numeric column exist)
  if (dateCols.length > 0 && numericCols.length > 0) {
    const dateCol = dateCols[0];
    const numCol = numericCols[0];
    candidateWidgets.push({
      type: "line_chart",
      title: `${formatColumnLabel(numCol)} Trend over Time`,
      reasoning: `Chronological progression of ${numCol} over ${dateCol}.`,
      x_column: dateCol,
      y_column: numCol,
    });
  }

  // 3. Bar Chart (Categorical breakdown if categorical column + numeric column exist)
  if (catCols.length > 0 && numericCols.length > 0) {
    const catCol = catCols[0];
    // Pick secondary numeric column if available, else primary
    const numCol = numericCols.length > 1 ? numericCols[1] : numericCols[0];
    candidateWidgets.push({
      type: "bar_chart",
      title: `${formatColumnLabel(numCol)} by ${formatColumnLabel(catCol)}`,
      reasoning: `Categorical comparison of ${numCol} segmented by ${catCol}.`,
      x_column: catCol,
      y_column: numCol,
    });
  }

  // 4. Pie Chart (Distribution breakdown if categorical column exists)
  if (catCols.length > 0) {
    // Pick 2nd categorical column if available (to avoid duplicate with Bar Chart), else 1st
    const pieCatCol = catCols.length > 1 ? catCols[1] : catCols[0];
    candidateWidgets.push({
      type: "pie_chart",
      title: `${formatColumnLabel(pieCatCol)} Distribution`,
      reasoning: `Proportional market share distribution across ${pieCatCol}.`,
      column: pieCatCol,
    });
  }

  // 5. Data Table (Tabular audit view with up to 6 most relevant columns)
  const tableColumns = analysis.columns.slice(0, 6);
  candidateWidgets.push({
    type: "data_table",
    title: "Granular Dataset Records",
    reasoning: "Line-item tabular auditability for inspecting raw records.",
    columns: tableColumns,
  });

  // Strict enforcement: Capped at maximum 5 widgets
  const finalWidgets = candidateWidgets.slice(0, 5);

  return {
    title: "Executive Dataset Overview",
    widgets: finalWidgets,
  };
}

/**
 * Formats raw snake_case or camelCase column keys into human-readable labels.
 */
function formatColumnLabel(key: string): string {
  if (!key) return "";
  return key
    .replace(/[_-]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}
