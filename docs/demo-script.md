# Demo Script

A runbook for presenting the Generative UI Engine live. Includes what to say while the model
is thinking, and what to do when something goes wrong on stage.

---

## Pre-flight (do this 30 minutes before, not 3)

```bash
npm run verify:model     # confirm at least 2 models are reachable
npm run test:unit        # 193 assertions, ~15s, no quota used
npm run dev
```

Then open <http://localhost:3000> and **run one full generation before the audience arrives.**
This matters: Next.js compiles each API route on first hit, which adds several seconds to the
first request only. Warming it up removes that from the demo.

**Checklist**

- [ ] `verify:model` shows ≥2 usable models
- [ ] `.env.local` has `GEMINI_MODELS` with a chain, not a single model
- [ ] One full run completed, badge read **"Gemini AI (1st Pass)"** — not "Deterministic Fallback"
- [ ] Browser zoom set so a whole dashboard widget fits on screen
- [ ] `sales_trends.csv` handy as a backup dataset

> **Quota maths.** The free tier allows 20 requests/day *per model*. One full run ≈ 4
> requests. With a five-model chain you have roughly 25 runs per day. Rehearse in the
> morning, demo in the afternoon, and do not burn the chain testing the same thing twice.

---

## The demo (≈4 minutes)

### Act 1 — The cold start (60s)

**Do:** Type, without uploading anything:

> `Set up a dashboard to track my startup's burn rate`

**Say while it runs:**

> "I haven't given it any data. Most dashboard tools stop here and ask for a CSV. This one is
> going to design a realistic dataset for the domain first — because the interesting question
> isn't 'can you chart my file', it's 'do you understand what burn rate means'."

**Point at** the *"Dataset designed by the engine"* banner and the schema chips: `Month` DATE,
`Department` CATEGORICAL, `Payroll` `NetBurn` NUMERIC.

> "It decided a burn-rate dataset needs a time axis, a department breakdown, and separate
> payroll and net burn columns. Those column types aren't the model's word for it — our
> analyzer classified them independently after the data was generated."

### Act 2 — The dashboard (45s)

**Point at** the provenance badge — **"Gemini AI (1st Pass) · 1 attempt"**.

> "That badge is honest telemetry. It tells you whether this came from the model first try,
> from a self-correction, or from our deterministic fallback. If the model had failed twice,
> you'd be looking at a rule-based dashboard right now and the badge would say so."

**Point at** a reasoning caption under any widget.

> "Every widget explains why it was chosen. That comes free — it's a field in the same JSON
> the model already returns."

### Act 3 — The question (60s)

**Do:** In the query panel, ask:

> `Which month had the highest payroll?`

**When the answer appears**, point at the audit line beneath it:

> `Computed locally: sum(Payroll) grouped by Month sorted desc · over 20 rows`

**Say:**

> "This is the part I'd want to be asked about. The model did **not** answer this question. It
> only wrote the plan — sum payroll, group by month, sort descending. Our code ran that plan
> over the actual rows. The number you're seeing is arithmetic you can check against the table,
> because a language model doing mental maths in front of judges is how you get a confident,
> wrong number."

### Act 4 — The refusal (30s) — *optional but strong*

**Do:** Ask something the data cannot answer:

> `What is the average employee satisfaction score?`

**Expect:** *"The dataset does not contain employee satisfaction score data."*

> "It could easily have grabbed the nearest numeric column and shown you a confident average
> of something irrelevant. Knowing what you can't answer is the harder half."

### Close (20s)

> "So: the AI makes design decisions — which widgets, which columns, which calculation. Our
> system decides how those decisions are executed, using components we wrote and tested. That's
> why it's reliable enough to demo live rather than in a recorded video."

---

## When it goes wrong

**Badge says "Deterministic Fallback"**

Not a crash — the reliability layer doing its job. Own it:

> "That's the fallback engine. The model output failed our schema validation twice, so rather
> than show you a broken dashboard we generated one from dataset heuristics. This is the path
> that guarantees the demo can't die."

Then carry on. The dashboard is still real and populated.

**Generation is slow (20–30s per stage)**

Expected, especially on backup models. Talk over it using the Act 1 script — the pipeline
tracker gives you something to point at. Never apologise for it in silence; narrate the stages.

**Query says "Couldn't interpret that"**

> "It refuses rather than guessing. I'd rather it decline than invent a number."

Then ask a simpler question naming a column explicitly, e.g. `total NetBurn by Department`.

**Everything is out of quota**

`verify:model` before the demo prevents this. If it happens live, the app still works — every
route degrades to its deterministic engine and produces a full dashboard. Present the fallback
story as the feature it is.

---

## Likely judge questions

**"What if the model hallucinates a column?"**
Server-side validation rejects it with a structured error code, that specific error is fed
back for one retry, and if it fails again a rule-based engine takes over. Four layers: schema
constraint, deterministic normalizer, pure validator, retry then fallback.

**"How do I know the numbers are right?"**
The model never produces numbers. It produces a plan; our code does the arithmetic over the
real rows. The plan is displayed next to every answer. The response schema has no field that
could carry a number, so it isn't a matter of trusting the prompt.

**"Isn't this just a chart library with a prompt?"**
The model chooses which of five widget types fit, which columns are appropriate for each axis,
what aggregation is semantically valid, and explains why. And it can invent an entire coherent
dataset for a domain it was only given one sentence about.

**"Why only five widget types?"**
Every widget type is a failure surface. Five pre-built, tested components mean the AI's design
space is fully covered by code we've verified. Adding a sixth is a documented, deliberate
process — not something the model can do at runtime.

**"What happens with a really messy CSV?"**
The analyzer handles currency symbols, thousands separators, percentages, and sparse missing
values, classifying on a 75% confidence threshold. Columns that can't drive a chart are caught
before generation.

**"Could this build a whole app, not just dashboards?"**
That's the roadmap direction — the same spec-validate-render architecture generalises from
`DashboardSpec` to a broader `AppSpec`. The point of the constraint is that adding capability
doesn't mean giving up the guarantee.

---

## Two-sentence version

> This is a Generative UI Engine — dashboards are its first application. The AI makes the
> design decisions and explains them; our system controls exactly how those decisions get
> executed, which is what makes it safe enough to run live in front of you.
