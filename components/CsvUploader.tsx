"use client";
import React, { useState, useRef } from "react";
import { UploadCloud, FileText, CheckCircle2, Sparkles, Download } from "lucide-react";

export interface SampleFixture {
  id: string;
  name: string;
  filename: string;
  path: string;
  description: string;
  icon: string;
}

export const SAMPLE_FIXTURES: SampleFixture[] = [
  {
    id: "sales",
    name: "Sales & Financial Trends",
    filename: "sales_trends.csv",
    path: "/fixtures/sales_trends.csv",
    description: "Monthly revenue, expenses, net profit, units sold across regions and categories.",
    icon: "📊",
  },
  {
    id: "saas",
    name: "SaaS Product Metrics",
    filename: "saas_metrics.csv",
    path: "/fixtures/saas_metrics.csv",
    description: "Weekly MRR, new signups, churn rate, plan tiers, and customer acquisition costs.",
    icon: "🚀",
  },
  {
    id: "ecommerce",
    name: "E-Commerce Orders",
    filename: "ecommerce_orders.csv",
    path: "/fixtures/ecommerce_orders.csv",
    description: "Transaction records with order values, discounts, payment methods, and shipping statuses.",
    icon: "🛒",
  },
];

interface CsvUploaderProps {
  onCsvLoaded: (csvText: string, fileName: string) => void;
  isLoading?: boolean;
  activeFileName?: string | null;
  totalRows?: number;
  /** Where the active dataset came from — drives the label, colour, and wording. */
  datasetOrigin?: "upload" | "synthesis" | null;
  /** Supplied when a dataset is loaded; downloads it as a .csv file. */
  onDownload?: () => void;
}

export default function CsvUploader({
  onCsvLoaded,
  isLoading = false,
  activeFileName = null,
  totalRows = 0,
  datasetOrigin = null,
  onDownload,
}: CsvUploaderProps) {
  const isGenerated = datasetOrigin === "synthesis";
  const [isDragging, setIsDragging] = useState(false);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (!file) return;
    if (!file.name.endsWith(".csv") && file.type !== "text/csv" && file.type !== "application/vnd.ms-excel") {
      alert("Please select a valid CSV (.csv) file.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (text) {
        onCsvLoaded(text, file.name);
      }
    };
    reader.readAsText(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleSelectSample = async (sample: SampleFixture) => {
    try {
      setLoadingSample(sample.id);
      const res = await fetch(sample.path);
      if (!res.ok) {
        throw new Error(`Failed to load sample file ${sample.filename}`);
      }
      const text = await res.text();
      onCsvLoaded(text, sample.filename);
    } catch (err: any) {
      console.error("Error loading sample fixture:", err);
      alert(`Could not load ${sample.name}. Please try uploading a file.`);
    } finally {
      setLoadingSample(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Upload Dropzone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center transition-all cursor-pointer select-none ${
          isDragging
            ? "border-blue-500 bg-blue-500/10 scale-[1.008]"
            : activeFileName && isGenerated
            ? "border-indigo-500/40 bg-indigo-950/10 hover:border-indigo-500/60"
            : activeFileName
            ? "border-emerald-500/40 bg-emerald-950/10 hover:border-emerald-500/60"
            : "border-slate-700/80 bg-slate-900/40 hover:border-slate-600 hover:bg-slate-900/70"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleFile(e.target.files[0]);
            }
          }}
        />

        <div className="flex flex-col items-center justify-center space-y-3">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-transform ${
              activeFileName && isGenerated
                ? "bg-indigo-500/20 text-indigo-300"
                : activeFileName
                ? "bg-emerald-500/20 text-emerald-400"
                : "bg-blue-600/20 text-blue-400 group-hover:scale-105"
            }`}
          >
            {activeFileName && isGenerated ? (
              <Sparkles className="w-7 h-7" />
            ) : activeFileName ? (
              <CheckCircle2 className="w-7 h-7" />
            ) : (
              <UploadCloud className="w-7 h-7" />
            )}
          </div>

          {activeFileName ? (
            <div>
              <div
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border mb-1 ${
                  isGenerated
                    ? "bg-indigo-500/10 text-indigo-300 border-indigo-500/30"
                    : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                }`}
              >
                {isGenerated ? <Sparkles className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                {isGenerated ? "Generated Dataset" : "Uploaded Dataset"}
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                {activeFileName}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {totalRows.toLocaleString()} rows{" "}
                {isGenerated ? "designed by the engine" : "loaded from your file"}. Click or drag to
                replace with another CSV.
              </p>

              {onDownload && (
                <button
                  type="button"
                  onClick={(e) => {
                    // The whole dropzone is clickable; don't open the file picker.
                    e.stopPropagation();
                    onDownload();
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/80 text-slate-200 border border-slate-700 hover:bg-slate-700/80 hover:text-white transition-all"
                >
                  <Download className="w-3.5 h-3.5 text-blue-400" />
                  Download {isGenerated ? "generated" : "this"} dataset (.csv)
                </button>
              )}
            </div>
          ) : (
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Drop your CSV file here, or <span className="text-blue-400 underline underline-offset-2">browse</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Supports standard comma-separated tabular files. Headers will be analyzed automatically for date, numeric, and categorical dimensions.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Sample Fixtures Quick-Select */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium px-1">
          <span className="flex items-center gap-1.5 text-slate-300">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Or try with pre-configured static demo datasets:
          </span>
          <span className="text-[11px] text-slate-500 hidden sm:inline">1-click instant load</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {SAMPLE_FIXTURES.map((sample) => {
            const isSelected = activeFileName === sample.filename;
            const isFetchingThis = loadingSample === sample.id;

            return (
              <button
                key={sample.id}
                type="button"
                disabled={isLoading || isFetchingThis}
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelectSample(sample);
                }}
                className={`p-3.5 rounded-xl border text-left transition-all relative overflow-hidden group ${
                  isSelected
                    ? "bg-blue-600/15 border-blue-500/60 ring-1 ring-blue-500/40"
                    : "bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-800/60"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="text-xl shrink-0 p-1 rounded-lg bg-slate-800/80 border border-slate-700/50">
                    {sample.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-white truncate">
                        {sample.name}
                      </h4>
                      {isSelected && (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                      {sample.description}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
