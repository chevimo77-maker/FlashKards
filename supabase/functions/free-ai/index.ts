// Reads a photo with the shared OpenRouter key, for signed-in people without their own API key.
// The key stays on the server: the browser sends a photo and gets the model's text back.
// The prompt is fixed here, so the key cannot be used for anything else. Needs supabase/admin.sql.

const URL_ = Deno.env.get("SUPABASE_URL")!;
const OPENROUTER = Deno.env.get("OPENROUTER_URL") ?? "https://openrouter.ai/api/v1/chat/completions";
const MAX_IMAGE = 4_000_000; // base64 characters; the app sends photos of at most 1568 px

/** A key from the current JSON dictionary, or from the older single variable. */
function projectKey(dictionary: string, legacy: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(dictionary) ?? "{}");
    const key = keys.default ?? Object.values(keys)[0];
    if (typeof key === "string") return key;
  } catch { /* use the older variable */ }
  return Deno.env.get(legacy) ?? "";
}
const PUBLIC_KEY = projectKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const SECRET_KEY = projectKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });

/** Same text as aiPrompt() in js/logic.js (a test compares them). */
function aiPrompt(autoMeta: boolean, highlight: boolean): string {
  return [
    'Read the German text in this photo. Create flashcards from it: one card per useful sentence, at most 8.',
    'Return ONLY a JSON array, no prose. Each item has these keys:',
    '"german": the German sentence,',
    '"translation": its English translation,',
    `"emphasized": array of 0-based word indexes (German sentence split on spaces) of the key grammar or vocabulary words${highlight ? '' : '; use an empty array'},`,
    `"category": one short English category such as Verbs, Daily life or Travel${autoMeta ? '' : '; use an empty string'},`,
    `"labels": array of 1 to 3 short English labels such as a grammar topic or a CEFR level${autoMeta ? '' : '; use an empty array'}.`,
  ].join('\n');
}

/** Calls a database function with the project's secret key. */
async function rpc(name: string, args: unknown) {
  const headers: Record<string, string> = { apikey: SECRET_KEY, "Content-Type": "application/json" };
  if (SECRET_KEY.startsWith("eyJ")) headers.Authorization = `Bearer ${SECRET_KEY}`; // older JWT keys
  const res = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(args) });
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : await res.json();
}

const REFUSED: Record<string, [number, string]> = {
  off: [503, "Free AI is not available right now. Add your own API key in Settings."],
  user_limit: [429, "You have used today’s free photos. Try again tomorrow, or add your own API key."],
  total_limit: [429, "Today’s free photos are used up for everyone. Try again tomorrow, or add your own API key."],
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  try {
    // Who is asking? The auth server checks the token.
    const who = await fetch(`${URL_}/auth/v1/user`, {
      headers: { apikey: PUBLIC_KEY, Authorization: req.headers.get("Authorization") ?? "" },
    });
    const user = who.ok ? await who.json() : null;
    if (!user?.id) return reply(401, { error: "Sign in again to use the free AI." });

    if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE + 1000) return reply(413, { error: "The photo is too large." });
    const input = await req.json().catch(() => null);
    const image = input?.image;
    if (typeof image !== "string" || !image.startsWith("/9j/") || image.length > MAX_IMAGE) {
      return reply(400, { error: "The photo could not be read." });
    }

    const slot = await rpc("ai_reserve", { p_user: user.id });
    if (slot.error) {
      const [status, error] = REFUSED[slot.error] ?? REFUSED.off;
      return reply(status, { error });
    }

    let text: unknown = null;
    let status = 0;
    try {
      const res = await fetch(OPENROUTER, {
        method: "POST",
        headers: { Authorization: `Bearer ${slot.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: slot.model,
          max_tokens: 8000,
          messages: [{
            role: "user",
            content: [
              { type: "text", text: aiPrompt(input.autoMeta !== false, input.highlight !== false) },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${image}` } },
            ],
          }],
        }),
        signal: AbortSignal.timeout(110_000),
      });
      status = res.status;
      const json = await res.json().catch(() => null);
      if (res.ok) text = json?.choices?.[0]?.message?.content;
      if (typeof text !== "string") console.error("OpenRouter", status, json?.error?.message ?? "no text");
    } catch (e) {
      console.error("OpenRouter", String(e));
    }
    if (typeof text !== "string" || !text) {
      await rpc("ai_release", { p_id: slot.id });
      return reply(502, {
        error: status === 401 || status === 404
          ? "Free AI is not available right now. Add your own API key in Settings."
          : "The free model is busy. Try again in a moment.",
      });
    }
    return reply(200, { text });
  } catch (e) {
    console.error(String(e));
    return reply(500, { error: "Something went wrong. Try again." });
  }
});
