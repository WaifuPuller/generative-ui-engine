import { loadEnvConfig } from "@next/env";
import { GoogleGenAI } from "@google/genai";
import { GEMINI_MODEL, extractResponseText } from "../lib/server/gemini-client";

loadEnvConfig(process.cwd());

/**
 * Verifies that the configured model id is real and reachable.
 *
 * This exists because a wrong model id is the single most dangerous failure mode in this
 * app: the API route catches the error and serves a deterministic fallback with HTTP 200,
 * so a broken model id looks exactly like a working app until you notice every dashboard
 * is heuristic. This script makes that failure loud.
 */

const CANDIDATES = [
  GEMINI_MODEL,
  "gemini-3.5-flash",
  "gemini-3-flash",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-flash-latest",
];

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === "") {
    console.error("FATAL: GEMINI_API_KEY not found in environment or .env.local.");
    process.exit(1);
  }
  console.log(`✓ API key detected (${apiKey.trim().length} chars, value not printed).`);
  console.log(`  Configured model: "${GEMINI_MODEL}"\n`);

  const ai = new GoogleGenAI({ apiKey });

  // ---- Enumerate what this key can actually see -------------------------
  console.log("--- AVAILABLE MODELS (per this API key) ---");
  const available: string[] = [];
  try {
    const pager: any = await (ai.models as any).list();
    for await (const m of pager) {
      const name = String(m.name || "").replace(/^models\//, "");
      const methods: string[] = m.supportedActions || m.supportedGenerationMethods || [];
      if (methods.length === 0 || methods.includes("generateContent")) {
        available.push(name);
      }
    }
    available
      .filter((n) => n.includes("flash") || n.includes("pro"))
      .slice(0, 25)
      .forEach((n) => console.log(`  • ${n}`));
    if (available.length === 0) console.log("  (listing returned nothing)");
  } catch (err: any) {
    console.log(`  Could not list models: ${err?.message || err}`);
  }

  // ---- Probe candidates with a real generateContent call ----------------
  console.log("\n--- LIVE PROBE (1-token request per candidate) ---");
  const tried = new Set<string>();
  const working: string[] = [];

  for (const model of CANDIDATES) {
    if (tried.has(model)) continue;
    tried.add(model);

    try {
      const res = await ai.models.generateContent({
        model,
        contents: 'Reply with exactly: OK',
      });
      const text = extractResponseText(res).trim();
      console.log(`  ✓ ${model} — reachable (replied "${text.slice(0, 20)}")`);
      working.push(model);
    } catch (err: any) {
      const msg = String(err?.message || err).split("\n")[0].slice(0, 120);
      console.log(`  ✗ ${model} — ${msg}`);
    }
  }

  // ---- Verdict ----------------------------------------------------------
  console.log("\n==================================================");
  if (working.includes(GEMINI_MODEL)) {
    console.log(`  VERDICT: configured model "${GEMINI_MODEL}" WORKS.`);
    console.log("==================================================\n");
    process.exit(0);
  }

  console.log(`  VERDICT: configured model "${GEMINI_MODEL}" IS NOT USABLE.`);
  if (working.length > 0) {
    console.log(`  Working alternatives: ${working.join(", ")}`);
    console.log(`  Fix: set GEMINI_MODEL=${working[0]} in .env.local`);
  } else {
    console.log("  No candidate model responded. Check the API key and network.");
  }
  console.log("==================================================\n");
  process.exit(1);
}

main().catch((err) => {
  console.error("Fatal error during model verification:", err);
  process.exit(1);
});
