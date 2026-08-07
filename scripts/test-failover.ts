import {
  DEFAULT_MODEL_CHAIN,
  generateWithFailover,
  getModelChain,
  getPrimaryModel,
} from "../lib/server/gemini-client";

let passed = 0;
let total = 0;

function assert(condition: boolean, name: string, details?: any) {
  total++;
  if (condition) {
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    if (details) console.error("    Details:", JSON.stringify(details, null, 2));
  }
}

console.log("==================================================");
console.log("   MODEL FAILOVER TEST SUITE                      ");
console.log("==================================================\n");

const originalModel = process.env.GEMINI_MODEL;
const originalModels = process.env.GEMINI_MODELS;

function resetEnv() {
  delete process.env.GEMINI_MODEL;
  delete process.env.GEMINI_MODELS;
}

// ---------------------------------------------------------------
console.log("--- 1. CHAIN RESOLUTION ---");
// ---------------------------------------------------------------
resetEnv();
assert(
  JSON.stringify(getModelChain()) === JSON.stringify(DEFAULT_MODEL_CHAIN),
  "With no env override, the default chain is used"
);

resetEnv();
process.env.GEMINI_MODEL = "gemini-flash-latest";
const singleChain = getModelChain();
assert(singleChain[0] === "gemini-flash-latest", "GEMINI_MODEL is tried first");
assert(singleChain.length > 1, "Default chain is appended behind GEMINI_MODEL as backup");
assert(
  singleChain.filter((m) => m === "gemini-flash-latest").length === 1,
  "The override is not duplicated in the backup chain"
);

resetEnv();
process.env.GEMINI_MODELS = "model-a, model-b ,model-c";
assert(
  JSON.stringify(getModelChain()) === JSON.stringify(["model-a", "model-b", "model-c"]),
  "GEMINI_MODELS is split and trimmed"
);

resetEnv();
process.env.GEMINI_MODELS = "only-this";
process.env.GEMINI_MODEL = "ignored-when-list-present";
assert(getModelChain()[0] === "only-this", "GEMINI_MODELS takes precedence over GEMINI_MODEL");

resetEnv();
process.env.GEMINI_MODELS = "  ,  , ";
assert(
  JSON.stringify(getModelChain()) === JSON.stringify(DEFAULT_MODEL_CHAIN),
  "An all-empty GEMINI_MODELS falls back to the default chain"
);

// The bug this replaced: a module-level const captured process.env at import time, so an
// override set after import was silently ignored.
resetEnv();
process.env.GEMINI_MODEL = "set-after-import";
assert(
  getPrimaryModel() === "set-after-import",
  "Env changes after module import are picked up (resolution is lazy, not import-time)"
);

// ---------------------------------------------------------------
console.log("\n--- 2. FAILOVER BEHAVIOUR ---");
// ---------------------------------------------------------------
resetEnv();
process.env.GEMINI_MODELS = "first,second,third";

function fakeAi(behaviour: Record<string, "ok" | Error>) {
  const calls: string[] = [];
  return {
    calls,
    ai: {
      models: {
        generateContent: async ({ model }: { model: string }) => {
          calls.push(model);
          const outcome = behaviour[model];
          if (outcome instanceof Error) throw outcome;
          return { text: `answered by ${model}` };
        },
      },
    },
  };
}

function quotaError() {
  return new Error(
    '{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}'
  );
}

async function run() {
  // First model works -> no failover.
  const happy = fakeAi({ first: "ok", second: "ok", third: "ok" });
  const happyResult = await generateWithFailover(happy.ai, { contents: "x" });
  assert(happyResult.model === "first", "Uses the first model when it succeeds");
  assert(happy.calls.length === 1, "Does not call further models unnecessarily");
  assert(happyResult.skipped.length === 0, "Reports no skipped models on a clean run");

  // First exhausted -> falls through to second.
  const oneDown = fakeAi({ first: quotaError(), second: "ok", third: "ok" });
  const oneDownResult = await generateWithFailover(oneDown.ai, { contents: "x" });
  assert(oneDownResult.model === "second", "Falls over to the next model on a 429");
  assert(
    JSON.stringify(oneDownResult.skipped) === JSON.stringify(["first"]),
    "Reports which model was skipped"
  );

  // Two exhausted -> reaches the third.
  const twoDown = fakeAi({ first: quotaError(), second: quotaError(), third: "ok" });
  const twoDownResult = await generateWithFailover(twoDown.ai, { contents: "x" });
  assert(twoDownResult.model === "third", "Walks the whole chain until one succeeds");
  assert(twoDown.calls.length === 3, "Tries each model exactly once");

  // Retired model (404) is also failover-worthy.
  const retired = fakeAi({
    first: new Error('{"error":{"code":404,"message":"This model is no longer available"}}'),
    second: "ok",
    third: "ok",
  });
  const retiredResult = await generateWithFailover(retired.ai, { contents: "x" });
  assert(retiredResult.model === "second", "A retired (404) model also triggers failover");

  // Overload (503) is failover-worthy.
  const overloaded = fakeAi({
    first: new Error('{"error":{"code":503,"message":"The model is overloaded"}}'),
    second: "ok",
    third: "ok",
  });
  assert(
    (await generateWithFailover(overloaded.ai, { contents: "x" })).model === "second",
    "An overloaded (503) model also triggers failover"
  );

  // A malformed request (400) must NOT burn the rest of the chain.
  const badRequest = fakeAi({
    first: new Error('{"error":{"code":400,"message":"Invalid JSON payload"}}'),
    second: "ok",
    third: "ok",
  });
  let threw = false;
  try {
    await generateWithFailover(badRequest.ai, { contents: "x" });
  } catch {
    threw = true;
  }
  assert(threw, "A 400 rethrows immediately instead of failing over");
  assert(
    badRequest.calls.length === 1,
    "A 400 does not waste quota on the remaining models"
  );

  // Everything exhausted -> throws, so callers keep their existing fallback behaviour.
  const allDown = fakeAi({ first: quotaError(), second: quotaError(), third: quotaError() });
  let allThrew = false;
  try {
    await generateWithFailover(allDown.ai, { contents: "x" });
  } catch {
    allThrew = true;
  }
  assert(allThrew, "Throws when every model in the chain fails");
  assert(allDown.calls.length === 3, "Exhausts the full chain before giving up");

  // Restore the caller's environment.
  resetEnv();
  if (originalModel !== undefined) process.env.GEMINI_MODEL = originalModel;
  if (originalModels !== undefined) process.env.GEMINI_MODELS = originalModels;

  console.log("\n==================================================");
  console.log(`  FAILOVER TEST RESULTS: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log("==================================================\n");

  if (passed !== total) process.exit(1);
}

run().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
