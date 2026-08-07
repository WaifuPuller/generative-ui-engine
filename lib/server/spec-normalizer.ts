import { MetricAggregation } from "../types";

/**
 * Deterministic pre-validation normalizer.
 *
 * Some model mistakes are genuine design errors that only the model can resolve — a
 * hallucinated column, a categorical column on a numeric axis. Those must go back through
 * the retry loop.
 *
 * Others are *mechanically unambiguous contradictions* with exactly one sensible repair.
 * A metric_card titled "Average Monthly Net Burn" that declares aggregation "sum" is not
 * an open design question: the author's intent is stated plainly in the title. Burning a
 * whole LLM round-trip on it — and dropping to a generic fallback dashboard when the model
 * repeats itself — is strictly worse than fixing it in code.
 *
 * This runs BEFORE validateDashboardSpec, so the validator stays pure and still has final
 * say. The client continues to render exactly what the server validated; nothing is
 * repaired after validation.
 */

export interface SpecNormalization {
  widgetIndex: number;
  field: string;
  from: any;
  to: any;
  reason: string;
}

export interface NormalizationResult<T> {
  spec: T;
  normalizations: SpecNormalization[];
}

/**
 * Maps a title's leading word(s) to the aggregation it unambiguously implies.
 * Order matters: longer, more specific phrases are tested first.
 */
const TITLE_AGGREGATION_HINTS: { pattern: RegExp; aggregation: MetricAggregation }[] = [
  { pattern: /^(total\s+number\s+of|number\s+of|count\s+of)\b/i, aggregation: "count" },
  { pattern: /^(average|avg\.?|mean|typical)\b/i, aggregation: "avg" },
  { pattern: /^(maximum|max\.?|peak|highest|largest)\b/i, aggregation: "max" },
  { pattern: /^(minimum|min\.?|lowest|smallest)\b/i, aggregation: "min" },
  { pattern: /^(total|gross|overall|combined|cumulative|aggregate)\b/i, aggregation: "sum" },
];

/**
 * Infers the aggregation a metric_card title declares, or null if the title is neutral
 * (e.g. "Revenue", "Net Burn") and therefore implies nothing.
 */
export function inferAggregationFromTitle(title: string): MetricAggregation | null {
  if (typeof title !== "string") return null;
  const trimmed = title.trim();
  if (trimmed === "") return null;

  for (const hint of TITLE_AGGREGATION_HINTS) {
    if (hint.pattern.test(trimmed)) return hint.aggregation;
  }
  return null;
}

/**
 * Returns a normalized copy of the spec plus a log of every change made.
 * Never throws: malformed input is returned untouched for the validator to reject.
 */
export function normalizeDashboardSpec<T = any>(spec: T): NormalizationResult<T> {
  const normalizations: SpecNormalization[] = [];

  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    return { spec, normalizations };
  }

  const source = spec as any;
  if (!Array.isArray(source.widgets)) {
    return { spec, normalizations };
  }

  const widgets = source.widgets.map((widget: any, idx: number) => {
    if (!widget || typeof widget !== "object" || Array.isArray(widget)) {
      return widget;
    }
    if (widget.type !== "metric_card") {
      return widget;
    }

    const declared = inferAggregationFromTitle(widget.title);
    if (!declared) {
      return widget;
    }

    const current: MetricAggregation | undefined = widget.aggregation;

    // "count" is special: counting rows of a text column is legitimate and the title
    // "Number of Orders" does not contradict any numeric aggregation the model chose
    // deliberately. Only realign when the model gave no aggregation at all.
    if (declared === "count" && current) {
      return widget;
    }

    if (current === declared) {
      return widget;
    }

    normalizations.push({
      widgetIndex: idx,
      field: "aggregation",
      from: current ?? null,
      to: declared,
      reason: `Title "${widget.title}" declares a ${declared} but aggregation was ${
        current ? `"${current}"` : "omitted"
      }. Realigned to match the stated intent.`,
    });

    return { ...widget, aggregation: declared };
  });

  // Drop duplicate widgets. Two cards showing the same aggregation of the same column
  // answer the same question twice while consuming the 5-widget budget, and read on screen
  // as a rendering bug. Identity is the data question asked (type + columns + aggregation);
  // title and reasoning are ignored, since the model often rewords an identical widget.
  const seen = new Set<string>();
  const deduped: any[] = [];

  widgets.forEach((widget: any, idx: number) => {
    if (!widget || typeof widget !== "object" || Array.isArray(widget)) {
      deduped.push(widget);
      return;
    }

    const signature = JSON.stringify([
      widget.type,
      widget.column ?? null,
      widget.aggregation ?? null,
      widget.x_column ?? null,
      widget.y_column ?? null,
      Array.isArray(widget.columns) ? widget.columns : null,
    ]);

    if (seen.has(signature)) {
      normalizations.push({
        widgetIndex: idx,
        field: "widgets",
        from: widget.title ?? widget.type,
        to: null,
        reason: `Removed duplicate ${widget.type} widget "${widget.title}" — an identical widget already appears earlier in the dashboard.`,
      });
      return;
    }

    seen.add(signature);
    deduped.push(widget);
  });

  if (normalizations.length === 0) {
    return { spec, normalizations };
  }

  return { spec: { ...source, widgets: deduped } as T, normalizations };
}
