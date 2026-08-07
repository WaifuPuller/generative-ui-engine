import { loadEnvConfig } from "@next/env";
import { GoogleGenAI } from "@google/genai";
import { getModelChain, extractResponseText } from "../lib/server/gemini-client";

loadEnvConfig(process.cwd());

/**
 * Verifies which Gemini models this API key can actually reach right now.
 *
 * This exists because model failures are SILENT in this app: the routes catch the error and
 * serve a deterministic fallback with HTTP 200, so an exhausted quota or a retired model id
 * looks exactly like a working app until you notice every dashboard is heuristic. This
 * script makes that failure loud, and reports a ready-to-paste failover chain.
 *
 * Free-tier quota is metered per project PER MODEL, so each candidate has its own daily
 * budget and exhausting one does not exhaust the others.
 */

/** Text-generation candidates, best quality first. Image/TTS variants cannot emit JSON specs. */
const CANDIDATES = [
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite-preview",
  "gemini-2.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-2.0-flash-lite",
  "gemini-2.0-flash-001",
  "gemini-3-pro-preview",
  "gemini-3.1-pro-preview",
  "gemini-pro-latest",
  "gemini-2.5-pro",
];

function classify(err: any): string {
  const message = String(err?.message || err);
  if (/RESOURCE_EXHAUSTED|quota|\b429\b/i.test(message)) return "quota exhausted for today";
  if (/no longer available/i.test(message)) return "retired";
  if (/not found|\b404\b/i.test(message)) return "does not exist";
  if (/\b503\b|overloaded|UNAVAILABLE/i.test(message)) return "temporarily overloaded";
  return message.split("\n")[0].slice(0, 80);
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === "") {
    console.error("FATAL: GEMINI_API_KEY not found in environment or .env.local.");
    process.exit(1);
  }

  const chain = getModelChain();
  console.log(`API key detected (${apiKey.trim().length} chars, value not printed).`);
  console.log(`Configured chain: ${chain.join(" -> ")}\n`);

  const ai = new GoogleGenAI({ apiKey });

  console.log("--- LIVE PROBE (one tiny request per model) ---");
  const working: string[] = [];
  const exhausted: string[] = [];
  const tried = new Set<string>();

  for (const model of CANDIDATES) {
    if (tried.has(model)) continue;
    tried.add(model);

    try {
      const res = await ai.models.generateContent({
        model,
        contents: "Reply with exactly: OK",
      });
      const text = extractResponseText(res).trim();
      console.log(`  [OK]   ${model} - reachable (replied "${text.slice(0, 12)}")`);
      working.push(model);
    } catch (err: any) {
      const reason = classify(err);
      console.log(`  [FAIL] ${model} - ${reason}`);
      if (/quota/.test(reason)) exhausted.push(model);
    }
  }

  console.log("\n==================================================");
  console.log(`  USABLE NOW: ${working.length} model(s)`);
  if (exhausted.length > 0) {
    console.log(`  OUT OF QUOTA TODAY: ${exhausted.length} model(s) - these reset daily`);
  }

  if (working.length === 0) {
    console.log("\n  No model responded. Check the API key, billing, or network.");
    console.log("==================================================\n");
    process.exit(1);
  }

  console.log("\n  Paste this into .env.local to use all of them with automatic failover:");
  console.log(`\n  GEMINI_MODELS=${working.join(",")}\n`);

  const primaryUsable = working.includes(chain[0]);
  console.log(
    primaryUsable
      ? `  Current primary "${chain[0]}" is usable.`
      : `  WARNING: current primary "${chain[0]}" is NOT usable; failover will skip to "${working[0]}".`
  );
  console.log("==================================================\n");

  process.exit(0);
}

main().catch((err) => {
  console.error("Fatal error during model verification:", err);
  process.exit(1);
});
