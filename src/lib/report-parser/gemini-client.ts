/**
 * Minimal Gemini API client — a plain fetch wrapper, not a full SDK, since
 * this project only ever needs one call shape (send text, get text back).
 * Server-side/local-script use only; GEMINI_API_KEY must never be
 * NEXT_PUBLIC_-prefixed or reach browser code.
 */
// Deliberately pinned to a SPECIFIC model, not the floating "gemini-flash-latest"
// alias this used to point to — confirmed via Google's own rate-limits page
// (2026-07-17) that gemini-3.1-flash-lite's free tier is 500 requests/day,
// vs. 20/day for whatever "flash-latest" currently resolves to
// (gemini-3.5-flash). Quota was the actual bottleneck on this feature, so
// the explicit pin's usual downside (needs a manual bump if Google retires
// this model — see the July 2026 404 that motivated the alias in the first
// place) is worth it here. Re-check ".../v1beta/models" (free, no quota
// cost) if this one ever 404s.
const GEMINI_MODEL = "gemini-3.1-flash-lite";
// Different model, so usually different capacity: only tried once the pinned
// model has stayed overloaded through every retry (its free quota is tiny).
const GEMINI_FALLBACK_MODEL = "gemini-flash-latest";

// "Overloaded, try later" responses. 429 (quota used up) is deliberately not
// here: retrying it only burns more quota.
const TRANSIENT_STATUSES = new Set([500, 502, 503, 504]);

/** Short enough for a web request; the backfill script passes a longer schedule. */
const DEFAULT_RETRY_DELAYS_MS = [1500, 4000];

export class GeminiHttpError extends Error {
  constructor(
    readonly status: number,
    body: string,
  ) {
    super(`Gemini API request failed (${status}): ${body}`);
  }
}

/**
 * Calls Gemini, waiting and retrying while it is overloaded, then trying the
 * fallback model once. Real failure this exists for: the 2026-11-22 game was
 * lost because every call that Tuesday morning returned 503.
 */
export async function callGemini(
  apiKey: string,
  prompt: string,
  retryDelaysMs: readonly number[] = DEFAULT_RETRY_DELAYS_MS,
): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestGemini(GEMINI_MODEL, apiKey, prompt);
    } catch (err) {
      if (!(err instanceof GeminiHttpError) || !TRANSIENT_STATUSES.has(err.status)) throw err;
      const delay = retryDelaysMs[attempt];
      if (delay === undefined) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return requestGemini(GEMINI_FALLBACK_MODEL, apiKey, prompt);
}

async function requestGemini(model: string, apiKey: string, prompt: string): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const response = await fetch(`${endpoint}?key=${apiKey}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      // Without an explicit cap, a report with many goals/mentions can hit
      // Gemini's default output limit and get cut off mid-JSON (confirmed by
      // a real response missing its final closing brace) — 8192 comfortably
      // covers any report this league is realistically going to produce.
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 8192 },
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new GeminiHttpError(response.status, errorBody);
  }

  const data = await response.json();
  const finishReason = data?.candidates?.[0]?.finishReason;
  if (finishReason === "MAX_TOKENS") {
    throw new Error(
      "Gemini's response was cut off (hit the output token limit) before finishing — try again, " +
        "or if this keeps happening, the maxOutputTokens cap in gemini-client.ts needs raising further.",
    );
  }

  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string") {
    throw new Error(`Gemini API response missing expected text content: ${JSON.stringify(data)}`);
  }
  return text;
}
