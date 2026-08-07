import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { buildQueryPrompt, buildQueryRetryPrompt } from "@/lib/prompt-builder";
import { querySpecSchema } from "@/lib/query-schema";
import { validateQuerySpec } from "@/lib/server/query-validator";
import { normalizeQuerySpec } from "@/lib/server/query-normalizer";
import { extractResponseText, generateWithFailover } from "@/lib/server/gemini-client";
import { CSVAnalysisResult, QuerySpec, QueryValidationError } from "@/lib/types";

export interface QueryDataResponse {
  /** Null when the question could not be turned into a valid calculation. */
  spec: QuerySpec | null;
  source: "gemini" | "retry" | "unresolved";
  attempts: number;
  validationErrors?: QueryValidationError[];
  error?: string;
}

/**
 * Translates a natural-language question into a validated QuerySpec.
 *
 * Deliberately has NO deterministic fallback, unlike the dashboard and dataset routes.
 * There is no honest way to guess what someone meant by an unparseable question, and
 * inventing a plausible-looking calculation would produce exactly the confidently-wrong
 * number this whole design exists to prevent. When interpretation fails, it says so.
 *
 * The route never executes the query or returns a number: execution happens client-side in
 * lib/query-executor.ts against the rows already in memory.
 */
export async function POST(req: Request) {
  let question = "";
  let analysis: CSVAnalysisResult | null = null;

  try {
    const body = await req.json();
    question = typeof body.question === "string" ? body.question : "";
    if (body.analysis && Array.isArray(body.analysis.columns) && body.analysis.columns.length > 0) {
      analysis = body.analysis as CSVAnalysisResult;
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON request payload." }, { status: 400 });
  }

  if (!question || question.trim() === "") {
    return NextResponse.json(
      { error: "A non-empty 'question' is required." },
      { status: 400 }
    );
  }

  if (!analysis) {
    return NextResponse.json(
      { error: "A dataset 'analysis' is required to interpret a question." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === "") {
    return NextResponse.json<QueryDataResponse>({
      spec: null,
      source: "unresolved",
      attempts: 0,
      error: "GEMINI_API_KEY is not configured, so questions cannot be interpreted.",
    });
  }

  const ai = new GoogleGenAI({ apiKey });

  // ---------------------------------------------------------------
  // STEP 1: First-pass query planning
  // ---------------------------------------------------------------
  let firstPass: any = null;
  try {
    const { response } = await generateWithFailover(ai, {
      contents: buildQueryPrompt(question, analysis),
      config: {
        responseMimeType: "application/json",
        responseSchema: querySpecSchema,
      },
    });

    const text = extractResponseText(response);
    if (!text) throw new Error("Empty response returned from Gemini API.");
    firstPass = JSON.parse(text);
  } catch (err: any) {
    console.error("[QueryData API] Initial query planning failed:", err?.message || err);
    return NextResponse.json<QueryDataResponse>({
      spec: null,
      source: "unresolved",
      attempts: 1,
      error: `Could not interpret the question: ${err?.message || "planning failure"}`,
    });
  }

  // The model is asked to declare whether the dataset can answer at all. Honour a "no"
  // immediately: left to improvise, it will substitute a semantically unrelated column
  // (answering "average employee satisfaction" with average Profit) and produce a
  // confident, arithmetically correct answer to a question nobody asked.
  if (firstPass && firstPass.answerable === false) {
    return NextResponse.json<QueryDataResponse>({
      spec: null,
      source: "unresolved",
      attempts: 1,
      error:
        typeof firstPass.unsupportedReason === "string" && firstPass.unsupportedReason.trim() !== ""
          ? firstPass.unsupportedReason.trim()
          : "This dataset doesn't contain the information needed to answer that question.",
    });
  }

  // Deterministic repair before validation: recovers a groupBy the user named explicitly.
  const firstNormalized = normalizeQuerySpec(firstPass, question, analysis);
  if (firstNormalized.normalizations.length > 0) {
    console.info(
      "[QueryData API] Applied deterministic normalization(s):",
      firstNormalized.normalizations.map((n) => n.reason)
    );
    firstPass = firstNormalized.spec;
  }

  const firstValidation = validateQuerySpec(firstPass, analysis);
  if (firstValidation.valid && firstValidation.normalized) {
    return NextResponse.json<QueryDataResponse>({
      spec: firstValidation.normalized,
      source: "gemini",
      attempts: 1,
    });
  }

  // ---------------------------------------------------------------
  // STEP 2: Single structured retry
  // ---------------------------------------------------------------
  console.warn(
    `[QueryData API] First-pass query failed validation with ${firstValidation.errors.length} error(s):`,
    firstValidation.errors
  );

  let retryPass: any = null;
  try {
    const { response: retryResponse } = await generateWithFailover(ai, {
      contents: buildQueryRetryPrompt(question, firstPass, firstValidation.errors, analysis),
      config: {
        responseMimeType: "application/json",
        responseSchema: querySpecSchema,
      },
    });

    const retryText = extractResponseText(retryResponse);
    if (!retryText) throw new Error("Empty response returned on retry.");
    retryPass = JSON.parse(retryText);
  } catch (err: any) {
    console.error("[QueryData API] Retry query planning failed:", err?.message || err);
    return NextResponse.json<QueryDataResponse>({
      spec: null,
      source: "unresolved",
      attempts: 2,
      validationErrors: firstValidation.errors,
      error: `Could not interpret the question: ${err?.message || "retry failure"}`,
    });
  }

  if (retryPass && retryPass.answerable === false) {
    return NextResponse.json<QueryDataResponse>({
      spec: null,
      source: "unresolved",
      attempts: 2,
      error:
        typeof retryPass.unsupportedReason === "string" && retryPass.unsupportedReason.trim() !== ""
          ? retryPass.unsupportedReason.trim()
          : "This dataset doesn't contain the information needed to answer that question.",
    });
  }

  const retryNormalized = normalizeQuerySpec(retryPass, question, analysis);
  if (retryNormalized.normalizations.length > 0) {
    retryPass = retryNormalized.spec;
  }

  const retryValidation = validateQuerySpec(retryPass, analysis);
  if (retryValidation.valid && retryValidation.normalized) {
    return NextResponse.json<QueryDataResponse>({
      spec: retryValidation.normalized,
      source: "retry",
      attempts: 2,
    });
  }

  // ---------------------------------------------------------------
  // STEP 3: Give up honestly rather than fabricate a calculation.
  // ---------------------------------------------------------------
  console.warn(
    `[QueryData API] Retry query also failed validation (${retryValidation.errors.length} errors).`
  );
  return NextResponse.json<QueryDataResponse>({
    spec: null,
    source: "unresolved",
    attempts: 2,
    validationErrors: retryValidation.errors,
    error:
      "That question couldn't be turned into a calculation over this dataset. Try naming a specific column, or rephrasing.",
  });
}
