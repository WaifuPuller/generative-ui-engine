/**
 * Shared Gemini plumbing.
 *
 * The model id lives here as a single constant so it can be changed in one place. That
 * matters more than it looks: a wrong model id fails *silently* — the route catches the
 * error and serves a deterministic fallback with HTTP 200, so the app appears to work
 * while never actually calling the model. One constant, one place to fix.
 */
export const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";

/**
 * Safely extracts text from a Gemini response across SDK response shapes.
 */
export function extractResponseText(response: any): string {
  if (!response) return "";
  if (typeof response.text === "string") return response.text;
  if (
    response.candidates &&
    response.candidates[0]?.content?.parts &&
    response.candidates[0].content.parts[0]?.text
  ) {
    return response.candidates[0].content.parts[0].text;
  }
  return "";
}
