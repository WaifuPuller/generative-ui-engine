import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { parseAndAnalyzeCSV } from "@/lib/csv-analyzer";
import { dashboardResponseSchema } from "@/lib/gemini-schema";
import { buildRetryPrompt, buildSystemPrompt } from "@/lib/prompt-builder";
import { generateDeterministicFallback } from "@/lib/server/fallback";
import { validateDashboardSpec } from "@/lib/server/validator";
import { CSVAnalysisResult, DashboardSpec } from "@/lib/types";

export interface GenerateDashboardResponse {
  spec: DashboardSpec;
  source: "gemini" | "retry" | "fallback";
  attempts: number;
  validationErrors?: any[];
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
      model: "gemini-3.5-flash",
      contents: initialPrompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: dashboardResponseSchema,
      },
    });

    const responseText = extractText(response);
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

  // STEP 2: Pure Server-Side Validation on First Pass
  const initialValidation = validateDashboardSpec(firstPassSpec, analysis);
  if (initialValidation.valid) {
    return NextResponse.json<GenerateDashboardResponse>({
      spec: firstPassSpec,
      source: "gemini",
      attempts: 1,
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
      model: "gemini-3.5-flash",
      contents: retryPrompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: dashboardResponseSchema,
      },
    });

    const retryText = extractText(retryResponse);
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

  // STEP 4: Validate Retry Output
  const retryValidation = validateDashboardSpec(retrySpec, analysis);
  if (retryValidation.valid) {
    return NextResponse.json<GenerateDashboardResponse>({
      spec: retrySpec,
      source: "retry",
      attempts: 2,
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

/**
 * Safely extracts text from the Gemini response structure.
 */
function extractText(response: any): string {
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
