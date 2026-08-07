"use client";
import React, { useState, useRef } from "react";
import Papa from "papaparse";
import CsvUploader from "@/components/CsvUploader";
import DatasetSchemaViewer from "@/components/DatasetSchemaViewer";
import PromptInput from "@/components/PromptInput";
import PipelineStatusIndicator, { PipelineStage } from "@/components/PipelineStatusIndicator";
import DashboardRenderer from "@/components/DashboardRenderer";
import QueryPanel from "@/components/QueryPanel";
import { parseAndAnalyzeCSV } from "@/lib/csv-analyzer";
import { CSVAnalysisResult, DashboardSpec } from "@/lib/types";
import type { GenerateDashboardResponse } from "./api/generate-dashboard/route";
import type { SynthesizeDatasetResponse } from "./api/synthesize-dataset/route";
import { MAX_ALLOWED_ROWS } from "@/lib/request-spec";
import {
  Sparkles,
  LayoutDashboard,
  AlertTriangle,
  RotateCcw,
  Layers,
  CheckCircle2,
  Cpu,
  Database,
} from "lucide-react";

export default function Home() {
  // -------------------------------------------------------------
  // Application State
  // -------------------------------------------------------------
  const [csvText, setCsvText] = useState<string>("");
  const [activeFileName, setActiveFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<Record<string, any>[]>([]);
  const [analysis, setAnalysis] = useState<CSVAnalysisResult | null>(null);

  const [userPrompt, setUserPrompt] = useState<string>("");
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>("idle");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [dashboardSpec, setDashboardSpec] = useState<DashboardSpec | null>(null);
  const [genMeta, setGenMeta] = useState<{
    source: "gemini" | "retry" | "fallback";
    attempts: number;
  } | null>(null);

  // Provenance of the active dataset: uploaded by the user, or invented from the prompt.
  const [datasetOrigin, setDatasetOrigin] = useState<"upload" | "synthesis" | null>(null);
  const [synthMeta, setSynthMeta] = useState<{
    datasetTitle: string;
    domain: string;
    source: "gemini" | "retry" | "fallback";
    rowsClampedFrom?: number;
  } | null>(null);

  const dashboardRef = useRef<HTMLDivElement>(null);

  // Any stage where the pipeline is mid-flight and inputs should be locked.
  const isBusy =
    pipelineStage === "synthesizing" ||
    pipelineStage === "analyzing" ||
    pipelineStage === "generating" ||
    pipelineStage === "validating" ||
    pipelineStage === "rendering";

  // -------------------------------------------------------------
  // Pipeline Step 1 & 2: CSV Upload & Analysis
  // -------------------------------------------------------------
  const handleCsvLoaded = (text: string, fileName: string) => {
    setErrorMessage(null);
    setPipelineStage("analyzing");
    setStatusMessage("Ingesting dataset and profiling column types...");

    try {
      // 1. Analyze schema
      const analysisResult = parseAndAnalyzeCSV(text);
      if (analysisResult.columns.length === 0 || analysisResult.totalRows === 0) {
        throw new Error("The uploaded CSV appears to be empty or missing headers.");
      }

      // 2. Parse full dataset rows for live widget rendering
      const parsed = Papa.parse<Record<string, any>>(text, {
        header: true,
        dynamicTyping: true,
        skipEmptyLines: "greedy",
        transformHeader: (h) => h.trim(),
      });

      setCsvText(text);
      setActiveFileName(fileName);
      setAnalysis(analysisResult);
      setParsedRows(parsed.data || []);
      setDatasetOrigin("upload");
      setSynthMeta(null);

      // If no dashboard exists yet, clear old spec
      setDashboardSpec(null);
      setGenMeta(null);
      setPipelineStage("idle");
      setStatusMessage("");
    } catch (err: any) {
      console.error("CSV Parsing Error:", err);
      setErrorMessage(err.message || "Failed to analyze CSV file.");
      setPipelineStage("error");
    }
  };

  // -------------------------------------------------------------
  // Pipeline Step 3 to 6: Generate Dashboard Orchestration
  // -------------------------------------------------------------
  const handleGenerateDashboard = async () => {
    // Two entry paths converge here:
    //   1. A dataset is already loaded (uploaded file or a previously synthesized one).
    //   2. Nothing is loaded, but the user described what they want -> invent the dataset.
    // Only the second needs a prompt; an uploaded file can generate with an empty prompt.
    if (!analysis && userPrompt.trim() === "") {
      setErrorMessage(
        "Describe the dashboard you want, or upload a CSV to build one from your own data."
      );
      return;
    }

    setErrorMessage(null);

    let activeAnalysis = analysis;
    let activeCsv = csvText;
    let activeRows = parsedRows;

    try {
      // ---------------------------------------------------------------
      // Step 0 (no-file path): synthesize a dataset from the prompt alone.
      // ---------------------------------------------------------------
      if (!activeAnalysis) {
        setPipelineStage("synthesizing");
        setStatusMessage("No dataset provided — designing a realistic one from your request...");

        const synthRes = await fetch("/api/synthesize-dataset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: userPrompt }),
        });

        if (!synthRes.ok) {
          const errJson = await synthRes.json().catch(() => ({}));
          throw new Error(errJson.error || `Dataset synthesis failed with status ${synthRes.status}`);
        }

        const synth: SynthesizeDatasetResponse = await synthRes.json();

        const synthParsed = Papa.parse<Record<string, any>>(synth.csvText, {
          header: true,
          dynamicTyping: true,
          skipEmptyLines: "greedy",
          transformHeader: (h) => h.trim(),
        });

        activeAnalysis = synth.analysis;
        activeCsv = synth.csvText;
        activeRows = synthParsed.data || [];

        setAnalysis(synth.analysis);
        setCsvText(synth.csvText);
        setParsedRows(activeRows);
        setActiveFileName(`${synth.datasetTitle}.csv`);
        setDatasetOrigin("synthesis");
        setSynthMeta({
          datasetTitle: synth.datasetTitle,
          domain: synth.domain,
          source: synth.source,
          rowsClampedFrom: synth.rowsClampedFrom,
        });
      }

      setPipelineStage("generating");
      setStatusMessage("Synthesizing executive dashboard layout with Gemini...");

      // Step 3 & 4: Call /api/generate-dashboard
      const res = await fetch("/api/generate-dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: userPrompt,
          analysis: activeAnalysis,
          csvData: activeCsv,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Server responded with status ${res.status}`);
      }

      const data: GenerateDashboardResponse = await res.json();

      setPipelineStage("validating");
      setStatusMessage("Verifying schema constraints and widget fidelity...");

      // Small delay for smooth visual transition
      await new Promise((resolve) => setTimeout(resolve, 300));

      setPipelineStage("rendering");
      setStatusMessage("Assembling responsive interactive charts & metrics...");

      setDashboardSpec(data.spec);
      setGenMeta({
        source: data.source,
        attempts: data.attempts,
      });

      setPipelineStage("complete");
      setStatusMessage("");

      // Smooth scroll down to dashboard
      setTimeout(() => {
        dashboardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    } catch (err: any) {
      console.error("Generation API Error:", err);
      setErrorMessage(err.message || "Failed to generate dashboard.");
      setPipelineStage("error");
    }
  };

  // Reset entire state
  const handleReset = () => {
    setCsvText("");
    setActiveFileName(null);
    setParsedRows([]);
    setAnalysis(null);
    setUserPrompt("");
    setPipelineStage("idle");
    setStatusMessage("");
    setErrorMessage(null);
    setDashboardSpec(null);
    setGenMeta(null);
    setDatasetOrigin(null);
    setSynthMeta(null);
  };

  // Download the active dataset as a .csv file. Works for both generated and uploaded data:
  // a generated dataset is real CSV, so there is no reason to withhold it.
  const handleDownloadDataset = () => {
    if (!csvText) return;

    const base =
      datasetOrigin === "synthesis"
        ? `generated-${(synthMeta?.datasetTitle || "dataset")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 60)}`
        : (activeFileName || "dataset").replace(/\.csv$/i, "");

    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${base || "dataset"}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Reset just the prompt/spec to create another dashboard on same dataset
  const handleNewQuery = () => {
    setDashboardSpec(null);
    setGenMeta(null);
    setPipelineStage("idle");
    setStatusMessage("");
  };

  return (
    <main className="min-h-screen bg-[#090d16] text-slate-100 selection:bg-blue-500/30">
      {/* Top Background Glow */}
      <div className="fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_80%_40%_at_50%_-20%,rgba(59,130,246,0.15),rgba(255,255,255,0))]" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* =========================================================
            1. HEADER & BRAND BAR
           ========================================================= */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800/80">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-bold uppercase tracking-wider mb-2.5">
              <Sparkles className="w-3.5 h-3.5" />
              Generative UI Engine • Multi-Phase MVP
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Adaptive Executive Analytics
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Turn raw tabular data into tailored, validated executive dashboards with Google Gemini 3.5 structured outputs.
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto">
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 shadow-sm text-xs font-semibold text-slate-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <Cpu className="w-3.5 h-3.5 text-blue-400" />
              Gemini 3.5 Engine Ready
            </div>

            {analysis && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/60 text-slate-300 border border-slate-700/60 hover:bg-slate-700/60 hover:text-white transition-all text-xs font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </header>

        {/* Error Notification Banner */}
        {errorMessage && (
          <div className="flex items-start justify-between gap-3 p-4 rounded-xl bg-red-950/40 border border-red-500/40 text-red-200 animate-in fade-in">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-red-300">
                  Execution Notice
                </h4>
                <p className="text-xs text-red-200/90 mt-0.5">{errorMessage}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs text-red-400 hover:text-red-200 font-bold px-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* =========================================================
            2. PROMPT STUDIO — always available, no dataset required
           ========================================================= */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-400" />
              Step 1: Describe the dashboard you need
            </h2>
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              No data required — the engine will design a dataset if you don&apos;t have one
            </span>
          </div>

          <div className="rounded-2xl bg-slate-900/40 border border-slate-800/80 p-5 sm:p-6">
            <PromptInput
              prompt={userPrompt}
              onChange={setUserPrompt}
              onGenerate={handleGenerateDashboard}
              isGenerating={isBusy}
              hasDataset={!!analysis}
            />
          </div>
        </section>

        {/* =========================================================
            3. OPTIONAL DATA INGESTION
           ========================================================= */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-400" />
              Step 2 (optional): Use your own data
            </h2>
            {activeFileName && (
              <span
                className={`text-xs font-semibold flex items-center gap-1 ${
                  datasetOrigin === "synthesis" ? "text-indigo-300" : "text-emerald-400"
                }`}
              >
                {datasetOrigin === "synthesis" ? (
                  <Sparkles className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                {datasetOrigin === "synthesis" ? "Generated Dataset" : "Uploaded Dataset"}
              </span>
            )}
          </div>

          <CsvUploader
            onCsvLoaded={handleCsvLoaded}
            isLoading={isBusy}
            activeFileName={activeFileName}
            totalRows={parsedRows.length}
            datasetOrigin={datasetOrigin}
            onDownload={csvText ? handleDownloadDataset : undefined}
          />
        </section>

        {/* =========================================================
            4. SCHEMA PROFILE (once a dataset exists, uploaded or invented)
           ========================================================= */}
        {analysis && (
          <section className="space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-200">
            {datasetOrigin === "synthesis" && synthMeta && (
              <div className="flex items-start gap-3 p-4 rounded-xl bg-indigo-950/30 border border-indigo-500/30">
                <Database className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                    Dataset designed by the engine
                  </h4>
                  <p className="text-xs text-indigo-200/80 mt-0.5">
                    You didn&apos;t upload a file, so a realistic{" "}
                    <span className="font-semibold">{synthMeta.domain}</span> dataset was
                    generated to satisfy your request:{" "}
                    <span className="font-semibold">{synthMeta.datasetTitle}</span> (
                    {analysis.totalRows} rows).{" "}
                    {synthMeta.source === "fallback"
                      ? "Produced by the deterministic engine."
                      : "Produced by Gemini, then structurally validated."}
                  </p>
                  {synthMeta.rowsClampedFrom && (
                    <p className="text-xs text-amber-300/90 mt-1.5">
                      You asked for {synthMeta.rowsClampedFrom.toLocaleString()} rows; generation is
                      capped at {MAX_ALLOWED_ROWS} to keep synthesis fast and the charts readable.
                    </p>
                  )}
                </div>
              </div>
            )}

            <DatasetSchemaViewer
              analysis={analysis}
              sampleRows={parsedRows.slice(0, 10)}
            />

            {parsedRows.length > 0 && (
              <QueryPanel analysis={analysis} data={parsedRows} disabled={isBusy} />
            )}
          </section>
        )}

        {/* =========================================================
            4. PROGRESSIVE PIPELINE STATUS INDICATOR
           ========================================================= */}
        <PipelineStatusIndicator
          stage={pipelineStage}
          message={statusMessage}
          source={genMeta?.source}
          attempts={genMeta?.attempts}
          mode={
            pipelineStage === "synthesizing" || datasetOrigin === "synthesis"
              ? "synthesis"
              : "upload"
          }
        />

        {/* =========================================================
            5. RENDERED DASHBOARD VIEW
           ========================================================= */}
        <div ref={dashboardRef}>
          {dashboardSpec && parsedRows.length > 0 && (
            <section className="pt-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
              <DashboardRenderer
                spec={dashboardSpec}
                data={parsedRows}
                source={genMeta?.source}
                attempts={genMeta?.attempts}
                onNewQuery={handleNewQuery}
              />
            </section>
          )}
        </div>

        {/* Empty State / Welcome Guide */}
        {!analysis && (
          <div className="rounded-2xl bg-slate-900/20 border border-slate-800/60 p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-400 mx-auto flex items-center justify-center border border-blue-500/20">
              <LayoutDashboard className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-white">
              Ready to generate your first adaptive dashboard
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed max-w-lg mx-auto">
              Just describe what you want to track. If you have no data, the engine designs a
              realistic dataset for the domain, classifies its columns, applies structured
              schema constraints, and assembles interactive widgets. Bring your own CSV only
              if you want the dashboard built on real numbers.
            </p>

            <div className="pt-2 space-y-2">
              <span className="text-[11px] text-slate-500 font-medium">Try one of these — no upload needed:</span>
              <div className="flex flex-wrap gap-2 justify-center">
                {[
                  "Set up a dashboard to track my startup's burn rate",
                  "Track warehouse inventory levels and supplier performance",
                  "Monitor patient admissions and bed occupancy by department",
                ].map((example) => (
                  <button
                    key={example}
                    type="button"
                    disabled={isBusy}
                    onClick={() => setUserPrompt(example)}
                    className="text-left text-[11px] px-3 py-1.5 rounded-lg bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-blue-600/60 hover:bg-slate-800/80 hover:text-white transition-all disabled:opacity-50"
                  >
                    &ldquo;{example}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
