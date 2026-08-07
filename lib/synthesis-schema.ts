import { Type } from "@google/genai";

/**
 * Gemini response_schema for dataset synthesis.
 *
 * Rows are modelled as an array of string arrays rather than an array of objects:
 * a response_schema cannot express an object whose keys depend on the dataset being
 * invented, so values are positional and aligned to `columns` order. The server
 * re-assembles them into records before handing off to the CSV analyzer.
 */
export const syntheticDatasetSchema = {
  type: Type.OBJECT,
  description:
    "A realistic, self-consistent tabular dataset invented to satisfy a user's analytics request when no file was uploaded.",
  properties: {
    datasetTitle: {
      type: Type.STRING,
      description: "Short human-readable name for this dataset, e.g. 'Startup Burn Rate — Monthly'.",
    },
    domain: {
      type: Type.STRING,
      description: "The business domain inferred from the request, e.g. 'startup finance', 'logistics'.",
    },
    columns: {
      type: Type.ARRAY,
      description:
        "The dataset's columns. If the user named specific columns, use exactly those names in that order. Otherwise use 4 to 8 columns including a date column, two numeric columns, and a categorical column. At least one column must always be numeric.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: "Column header. Use PascalCase or single words, no spaces, no units in the name.",
          },
          type: {
            type: Type.STRING,
            enum: ["numeric", "date", "categorical"],
            description: "Intended data type for this column.",
          },
        },
        required: ["name", "type"],
      },
    },
    rows: {
      type: Type.ARRAY,
      description:
        "The data rows. Honour any row count the user asked for; otherwise emit 18 to 24 rows. Each row is an array of string values positionally aligned to `columns`, and every row MUST have exactly as many values as there are columns.",
      items: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
  },
  required: ["datasetTitle", "domain", "columns", "rows"],
};
