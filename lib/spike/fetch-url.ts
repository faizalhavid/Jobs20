/** Slice 0: probe whether a job-board URL is fetchable server-side.
 *  Verdicts: ok | blocked (403/429/consent-wall) | js-shell (tiny text, likely needs paste/vision).
 *  Spike only — no readability/rendering deps until results justify one. */
export type FetchVerdict = "ok" | "blocked" | "js-shell" | "fetch-error";
export interface FetchProbe { url: string; verdict: FetchVerdict; status?: number; chars: number; preview: string }

function stripHtml(html: string): string {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

export async function probeUrl(url: string, timeoutMs = 15000): Promise<FetchProbe> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36" },
      redirect: "follow",
    });
    const text = stripHtml(await res.text());
    const verdict: FetchVerdict =
      res.status === 403 || res.status === 429 ? "blocked" :
      text.length < 800 ? "js-shell" : "ok";
    return { url, verdict, status: res.status, chars: text.length, preview: text.slice(0, 300) };
  } catch (e) {
    return { url, verdict: "fetch-error", chars: 0, preview: e instanceof Error ? e.message : String(e) };
  }
}
