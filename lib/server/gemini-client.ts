/**
 * Shared Gemini plumbing: model selection, automatic failover, and response extraction.
 *
 * Free-tier quota is metered per project PER MODEL (the API reports the limit as
 * "GenerateRequestsPerDayPerProjectPerModel"). Exhausting one model therefore does not
 * exhaust the next, which is what makes an ordered failover chain worthwhile: a demo can
 * survive running out of quota mid-presentation instead of silently degrading to the
 * deterministic fallback.
 */

/** Ordered fallback chain used when no environment override is set. Best quality first. */
export const DEFAULT_MODEL_CHAIN = [
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
];

/**
 * Resolves the model chain at CALL time, not import time.
 *
 * This must not be a module-level const: ES imports are hoisted above calls like
 * loadEnvConfig(), so a const would capture process.env before .env.local was read and
 * silently ignore the override — the failure looks exactly like a working config.
 *
 * GEMINI_MODELS takes a comma-separated chain; GEMINI_MODEL takes a single model and is
 * tried first, with the default chain appended behind it as backup.
 */
export function getModelChain(): string[] {
  const listed = process.env.GEMINI_MODELS?.trim();
  if (listed) {
    const chain = listed
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean);
    if (chain.length > 0) return chain;
  }

  const single = process.env.GEMINI_MODEL?.trim();
  if (single) {
    return [single, ...DEFAULT_MODEL_CHAIN.filter((m) => m !== single)];
  }

  return [...DEFAULT_MODEL_CHAIN];
}

/** The model that will be attempted first. Resolved lazily for the reason above. */
export function getPrimaryModel(): string {
  return getModelChain()[0];
}

/**
 * True for errors where a different model is likely to succeed: quota exhaustion, a model
 * that has been retired, or transient overload. A 400 means the request itself is malformed,
 * so retrying it against another model would just waste more quota.
 */
function isFailoverWorthy(err: any): boolean {
  const status = err?.status ?? err?.code ?? err?.response?.status;
  if (status === 429 || status === 404 || status === 503 || status === 500) return true;

  const message = String(err?.message || err);
  return (
    /\b(429|404|503|500)\b/.test(message) ||
    /RESOURCE_EXHAUSTED|quota|no longer available|not found|overloaded|UNAVAILABLE/i.test(message)
  );
}

export interface GenerateWithFailoverResult {
  response: any;
  /** Which model actually answered, so callers can surface it. */
  model: string;
  /** Models that were tried and failed before this one succeeded. */
  skipped: string[];
}

/**
 * Calls generateContent against each model in the chain until one succeeds.
 *
 * Throws the last error only if every model fails, so callers keep their existing
 * catch-and-fall-back behaviour unchanged.
 */
export async function generateWithFailover(
  ai: any,
  request: { contents: string; config?: Record<string, any> }
): Promise<GenerateWithFailoverResult> {
  const chain = getModelChain();
  const skipped: string[] = [];
  let lastError: any = new Error("No models configured.");

  for (const model of chain) {
    try {
      const response = await ai.models.generateContent({ ...request, model });
      return { response, model, skipped };
    } catch (err: any) {
      lastError = err;
      if (!isFailoverWorthy(err)) throw err;

      const reason = String(err?.message || err).slice(0, 90);
      console.warn(`[Gemini] Model "${model}" unavailable, trying next. ${reason}`);
      skipped.push(model);
    }
  }

  throw lastError;
}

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
