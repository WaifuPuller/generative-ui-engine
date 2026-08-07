import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { parseAndAnalyzeCSV } from "@/lib/csv-analyzer";
import { dashboardResponseSchema } from "@/lib/gemini-schema";
import { buildRetryPrompt, buildSystemPrompt } from "@/lib/prompt-builder";
import { generateDeterministicFallback } from "@/lib/server/fallback";
import { validateDashboardSpec } from "@/lib/server/validator";
import { normalizeDashboardSpec, SpecNormalization } from "@/lib/server/spec-normalizer";
import { extractResponseText, GEMINI_MODEL } from "@/lib/server/gemini-client";
import { CSVAnalysisResult, DashboardSpec } from "@/lib/types";

export interface GenerateDashboardResponse {
  spec: DashboardSpec;
  source: "gemini" | "retry" | "fallback";
  attempts: number;
  validationErrors?: any[];
  /** Deterministic repairs applied before validation. Surfaced for auditability. */
  normalizations?: SpecNormalization[];
  error?: string;
}

export async function POST(req: Request) {
  let analysis: CSVAnalysisResult | null = null;
  let userPrompt = "";

  try {
    const body = await req.json();
    userPrompt = typeof body.prompt === "string" ? body.prompt : "";

    // Resolve analysis either from direct payload or by parsing raw CSV data
    if (body.analysis && Array.isArray(body.analysis.columns) && body.analysis.columns.length > 0) {
      analysis = body.analysis as CSVAnalysisResult;
    } else if (typeof body.csvData === "string" && body.csvData.trim() !== "") {
      analysis = parseAndAnalyzeCSV(body.csvData);
    }
  } catch (parseErr) {
    return NextResponse.json(
      { error: "Invalid JSON request payload." },
      { status: 400 }
    );
  }

  // Guard: If analysis could not be determined
  if (!analysis || !analysis.columns || analysis.columns.length === 0) {
    return NextResponse.json(
      { error: "Missing required 'analysis' or 'csvData' in request." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;

  // Reliability Guard: If GEMINI_API_KEY is not configured, gracefully fall back immediately
  if (!apiKey || apiKey.trim() === "") {
    console.warn("[GenerateDashboard API] GEMINI_API_KEY not configured. Using deterministic fallback.");
    const fallbackSpec = generateDeterministicFallback(analysis);
    return NextResponse.json<GenerateDashboardResponse>({
      spec: fallbackSpec,
      source: "fallback",
      attempts: 0,
      error: "GEMINI_API_KEY is not configured in environment.",
    });
  }

  // Orchestration: Initialize Gemini SDK
  const ai = new GoogleGenAI({ apiKey });

  // -------------------------------------------------------------
  // STEP 1: First-Pass Generation
  // -------------------------------------------------------------
  const initialPrompt = buildSystemPrompt(userPrompt, analysis);
  let firstPassSpec: any = null;

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: initialPrompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: dashboardResponseSchema,
      },
    });

    const responseText = extractResponseText(response);
    if (!responseText) {
      throw new Error("Empty response returned from Gemini API.");
    }
    firstPassSpec = JSON.parse(responseText);
  } catch (geminiErr: any) {
    console.error("[GenerateDashboard API] Initial Gemini call failed:", geminiErr?.message || geminiErr);
    const fallbackSpec = generateDeterministicFallback(analysis);
    return NextResponse.json<GenerateDashboardResponse>({
      spec: fallbackSpec,
      source: "fallback",
      attempts: 1,
      error: `Gemini API initial call error: ${geminiErr?.message || "Generation failure"}`,
    });
  }

  // STEP 2: Deterministic normalization, then pure server-side validation.
  // Normalizing first means an unambiguous contradiction (e.g. an "Average ..." title
  // declaring aggregation "sum") is repaired in code rather than spending a retry — and
  // rather than degrading to a generic fallback when the model repeats the mistake.
  const firstNormalized = normalizeDashboardSpec(firstPassSpec);
  if (firstNormalized.normalizations.length > 0) {
    console.info(
      `[GenerateDashboard API] Applied ${firstNormalized.normalizations.length} deterministic normalization(s):`,
      firstNormalized.normalizations.map((n) => n.reason)
    );
  }
  firstPassSpec = firstNormalized.spec;

  const initialValidation = validateDashboardSpec(firstPassSpec, analysis);
  if (initialValidation.valid) {
    return NextResponse.json<GenerateDashboardResponse>({
      spec: firstPassSpec,
      source: "gemini",
      attempts: 1,
      normalizations: firstNormalized.normalizations.length > 0 ? firstNormalized.normalizations : undefined,
    });
  }

  // -------------------------------------------------------------
  // STEP 3: Single Structured Retry Loop
  // -------------------------------------------------------------
  console.warn(
    `[GenerateDashboard API] Initial spec failed validation with ${initialValidation.errors.length} error(s):`,
    initialValidation.errors
  );

  const retryPrompt = buildRetryPrompt(
    userPrompt,
    firstPassSpec,
    initialValidation.errors,
    analysis
  );

  let retrySpec: any = null;
  try {
    const retryResponse = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: retryPrompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: dashboardResponseSchema,
      },
    });

    const retryText = extractResponseText(retryResponse);
    if (!retryText) {
      throw new Error("Empty response returned on retry from Gemini API.");
    }
    retrySpec = JSON.parse(retryText);
  } catch (retryErr: any) {
    console.error("[GenerateDashboard API] Retry Gemini call failed:", retryErr?.message || retryErr);
    const fallbackSpec = generateDeterministicFallback(analysis);
    return NextResponse.json<GenerateDashboardResponse>({
      spec: fallbackSpec,
      source: "fallback",
      attempts: 2,
      validationErrors: initialValidation.errors,
      error: `Gemini API retry call error: ${retryErr?.message || "Retry failure"}`,
    });
  }

  // STEP 4: Normalize and validate retry output
  const retryNormalized = normalizeDashboardSpec(retrySpec);
  retrySpec = retryNormalized.spec;

  const retryValidation = validateDashboardSpec(retrySpec, analysis);
  if (retryValidation.valid) {
    return NextResponse.json<GenerateDashboardResponse>({
      spec: retrySpec,
      source: "retry",
      attempts: 2,
      normalizations: retryNormalized.normalizations.length > 0 ? retryNormalized.normalizations : undefined,
    });
  }

  // -------------------------------------------------------------
  // STEP 5: Fallback to Deterministic Dashboard if Retry Fails
  // -------------------------------------------------------------
  console.warn(
    `[GenerateDashboard API] Retry spec also failed validation (${retryValidation.errors.length} errors). Falling back to deterministic dashboard.`
  );
  const fallbackSpec = generateDeterministicFallback(analysis);
  return NextResponse.json<GenerateDashboardResponse>({
    spec: fallbackSpec,
    source: "fallback",
    attempts: 2,
    validationErrors: retryValidation.errors,
    error: "Dashboard failed schema validation after 1 retry attempt.",
  });
}
