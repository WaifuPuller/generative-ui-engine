import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { parseAndAnalyzeCSV } from "@/lib/csv-analyzer";
import { syntheticDatasetToCsv } from "@/lib/csv-serializer";
import { buildSynthesisPrompt, buildSynthesisRetryPrompt } from "@/lib/prompt-builder";
import { syntheticDatasetSchema } from "@/lib/synthesis-schema";
import { generateDeterministicDataset } from "@/lib/server/dataset-fallback";
import {
  validateAnalyzedDataset,
  validateSyntheticDataset,
} from "@/lib/server/dataset-validator";
import { extractResponseText, GEMINI_MODEL } from "@/lib/server/gemini-client";
import {
  CSVAnalysisResult,
  DatasetValidationError,
  SyntheticDataset,
} from "@/lib/types";

export interface SynthesizeDatasetResponse {
  csvText: string;
  analysis: CSVAnalysisResult;
  datasetTitle: string;
  domain: string;
  source: "gemini" | "retry" | "fallback";
  attempts: number;
  validationErrors?: DatasetValidationError[];
  error?: string;
}

/**
 * Builds the success payload. Authoritative column types always come from
 * parseAndAnalyzeCSV, never from the model's self-declared types, so synthesized data is
 * classified by exactly the same heuristics as an uploaded file.
 */
function buildPayload(
  dataset: SyntheticDataset,
  source: SynthesizeDatasetResponse["source"],
  attempts: number,
  extra?: Partial<SynthesizeDatasetResponse>
): SynthesizeDatasetResponse {
  const csvText = syntheticDatasetToCsv(dataset);
  return {
    csvText,
    analysis: parseAndAnalyzeCSV(csvText),
    datasetTitle: dataset.datasetTitle,
    domain: dataset.domain,
    source,
    attempts,
    ...extra,
  };
}

function fallbackPayload(
  userPrompt: string,
  attempts: number,
  extra?: Partial<SynthesizeDatasetResponse>
): SynthesizeDatasetResponse {
  return buildPayload(
    generateDeterministicDataset(userPrompt),
    "fallback",
    attempts,
    extra
  );
}

/**
 * Runs both validation gates: structural shape first, then the analyzer's verdict on
 * whether the classified dataset can actually drive a dashboard.
 */
function validateCandidate(candidate: any): {
  ok: boolean;
  errors: DatasetValidationError[];
} {
  const structural = validateSyntheticDataset(candidate);
  if (!structural.valid) {
    return { ok: false, errors: structural.errors };
  }

  const csvText = syntheticDatasetToCsv(candidate as SyntheticDataset);
  const analyzed = validateAnalyzedDataset(parseAndAnalyzeCSV(csvText));
  if (!analyzed.valid) {
    return { ok: false, errors: analyzed.errors };
  }

  return { ok: true, errors: [] };
}

export async function POST(req: Request) {
  let userPrompt = "";

  try {
    const body = await req.json();
    userPrompt = typeof body.prompt === "string" ? body.prompt : "";
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request payload." },
      { status: 400 }
    );
  }

  if (!userPrompt || userPrompt.trim() === "") {
    return NextResponse.json(
      { error: "A non-empty 'prompt' is required to synthesize a dataset." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;

  // Reliability guard: no key configured -> deterministic dataset immediately.
  if (!apiKey || apiKey.trim() === "") {
    console.warn("[SynthesizeDataset API] GEMINI_API_KEY not configured. Using deterministic dataset.");
    return NextResponse.json<SynthesizeDatasetResponse>(
      fallbackPayload(userPrompt, 0, {
        error: "GEMINI_API_KEY is not configured in environment.",
      })
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  // ---------------------------------------------------------------
  // STEP 1: First-pass synthesis
  // ---------------------------------------------------------------
  let firstPass: any = null;
  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: buildSynthesisPrompt(userPrompt),
      config: {
        responseMimeType: "application/json",
        responseSchema: syntheticDatasetSchema,
      },
    });

    const text = extractResponseText(response);
    if (!text) {
      throw new Error("Empty response returned from Gemini API.");
    }
    firstPass = JSON.parse(text);
  } catch (err: any) {
    console.error("[SynthesizeDataset API] Initial synthesis failed:", err?.message || err);
    return NextResponse.json<SynthesizeDatasetResponse>(
      fallbackPayload(userPrompt, 1, {
        error: `Gemini synthesis error: ${err?.message || "Generation failure"}`,
      })
    );
  }

  // STEP 2: Validate first pass
  const firstCheck = validateCandidate(firstPass);
  if (firstCheck.ok) {
    return NextResponse.json<SynthesizeDatasetResponse>(
      buildPayload(firstPass as SyntheticDataset, "gemini", 1)
    );
  }

  // ---------------------------------------------------------------
  // STEP 3: Single structured retry
  // ---------------------------------------------------------------
  console.warn(
    `[SynthesizeDataset API] First-pass dataset failed validation with ${firstCheck.errors.length} error(s):`,
    firstCheck.errors
  );

  let retryPass: any = null;
  try {
    const retryResponse = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: buildSynthesisRetryPrompt(userPrompt, firstCheck.errors),
      config: {
        responseMimeType: "application/json",
        responseSchema: syntheticDatasetSchema,
      },
    });

    const retryText = extractResponseText(retryResponse);
    if (!retryText) {
      throw new Error("Empty response returned on retry from Gemini API.");
    }
    retryPass = JSON.parse(retryText);
  } catch (err: any) {
    console.error("[SynthesizeDataset API] Retry synthesis failed:", err?.message || err);
    return NextResponse.json<SynthesizeDatasetResponse>(
      fallbackPayload(userPrompt, 2, {
        validationErrors: firstCheck.errors,
        error: `Gemini synthesis retry error: ${err?.message || "Retry failure"}`,
      })
    );
  }

  // STEP 4: Validate retry
  const retryCheck = validateCandidate(retryPass);
  if (retryCheck.ok) {
    return NextResponse.json<SynthesizeDatasetResponse>(
      buildPayload(retryPass as SyntheticDataset, "retry", 2)
    );
  }

  // ---------------------------------------------------------------
  // STEP 5: Deterministic fallback
  // ---------------------------------------------------------------
  console.warn(
    `[SynthesizeDataset API] Retry dataset also failed validation (${retryCheck.errors.length} errors). Falling back to deterministic dataset.`
  );
  return NextResponse.json<SynthesizeDatasetResponse>(
    fallbackPayload(userPrompt, 2, {
      validationErrors: retryCheck.errors,
      error: "Synthesized dataset failed validation after 1 retry attempt.",
    })
  );
}
