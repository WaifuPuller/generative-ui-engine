import { Type } from "@google/genai";

/**
 * Gemini response_schema strictly enforcing the DashboardSpec structure
 * with 1 to 5 widgets from the fixed 5-widget vocabulary.
 */
export const dashboardResponseSchema = {
  type: Type.OBJECT,
  description: "Specification for an executive generative dashboard containing 1 to 5 widgets.",
  properties: {
    title: {
      type: Type.STRING,
      description: "Concise, professional title summarizing the executive dashboard.",
    },
    widgets: {
      type: Type.ARRAY,
      description: "Array of 1 to 5 visualization and KPI widgets. MUST NOT contain more than 5 widgets.",
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            enum: [
              "line_chart",
              "bar_chart",
              "pie_chart",
              "metric_card",
              "data_table",
            ],
            description: "The widget component type: line_chart, bar_chart, pie_chart, metric_card, or data_table.",
          },
          title: {
            type: Type.STRING,
            description: "Descriptive title for this specific widget.",
          },
          reasoning: {
            type: Type.STRING,
            description: "Concise design reasoning explaining why this widget and column were chosen.",
          },
          x_column: {
            type: Type.STRING,
            description: "Column name for x-axis. For line_chart use temporal/date; for bar_chart use categorical.",
          },
          y_column: {
            type: Type.STRING,
            description: "Column name for y-axis. MUST be a numeric column.",
          },
          column: {
            type: Type.STRING,
            description: "Target column name in dataset. For pie_chart use categorical; for metric_card use numeric.",
          },
          aggregation: {
            type: Type.STRING,
            enum: ["sum", "avg", "count", "max", "min"],
            description: "Aggregation method to compute metric value. MANDATORY for metric_card (sum, avg, count, max, or min).",
          },
          columns: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "List of existing column names to display in the data table.",
          },
        },
        required: ["type", "title", "reasoning"],
      },
    },
  },
  required: ["title", "widgets"],
};
