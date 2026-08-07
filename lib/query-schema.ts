import { Type } from "@google/genai";

/**
 * Gemini response_schema for natural-language data queries.
 *
 * Note what is absent: there is no field for an answer, a number, or a summary. The model
 * cannot state a result even if it wants to — it can only describe the computation. That
 * is the whole safety property of this feature, enforced at the API boundary rather than
 * by asking the model nicely.
 */
export const querySpecSchema = {
  type: Type.OBJECT,
  description:
    "A structured description of the calculation that answers the user's question about a dataset.",
  properties: {
    intent: {
      type: Type.STRING,
      description:
        "One short sentence restating what the user asked, so they can confirm it was understood. Never include a numeric answer here.",
    },
    answerable: {
      type: Type.BOOLEAN,
      description:
        "True only if this dataset's actual columns can answer the question. Set FALSE when the question asks about something the dataset does not measure — never substitute a different column as an approximation.",
    },
    unsupportedReason: {
      type: Type.STRING,
      description:
        "When 'answerable' is false, one short sentence naming what the dataset would need in order to answer.",
    },
    scope: {
      type: Type.STRING,
      enum: ["overall", "per_group"],
      description:
        "'per_group' when the question is about WHICH or PER something (which month, by category, per region, top N) — then 'groupBy' is REQUIRED. 'overall' when the question wants one single figure across all rows.",
    },
    metric: {
      type: Type.STRING,
      description:
        "The numeric column being measured. Required unless 'aggregation' is 'count'. Must exactly match a dataset column name.",
    },
    aggregation: {
      type: Type.STRING,
      enum: ["sum", "avg", "count", "max", "min"],
      description:
        "How to combine the metric. Use 'count' to count rows rather than measure a numeric column.",
    },
    groupBy: {
      type: Type.STRING,
      description:
        "The column to break the result down by, e.g. 'Month' for a per-month answer or 'Department' for a per-department answer. REQUIRED whenever 'scope' is 'per_group'. Omit only when 'scope' is 'overall'.",
    },
    filters: {
      type: Type.ARRAY,
      description: "Optional row filters applied before aggregating.",
      items: {
        type: Type.OBJECT,
        properties: {
          column: {
            type: Type.STRING,
            description: "Dataset column to filter on.",
          },
          operator: {
            type: Type.STRING,
            enum: ["eq", "neq", "gt", "gte", "lt", "lte", "contains"],
            description:
              "Comparison to apply. Use 'contains' for partial text matches, 'eq' for exact matches.",
          },
          value: {
            type: Type.STRING,
            description: "Value to compare against, as a string.",
          },
        },
        required: ["column", "operator", "value"],
      },
    },
    sort: {
      type: Type.STRING,
      enum: ["asc", "desc"],
      description:
        "Sort direction for grouped results. Use 'desc' for questions about the highest, largest, or top values; 'asc' for lowest or smallest.",
    },
    limit: {
      type: Type.NUMBER,
      description:
        "Maximum number of grouped rows to return. Use 1 for questions like 'which month was highest'. Maximum 100.",
    },
  },
  required: ["intent", "answerable", "scope", "aggregation"],
};
