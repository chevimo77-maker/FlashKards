// Pure logic shared by the UI and the unit tests (no DOM, no storage).

export const WORD_COLORS = [
  { name: 'Black', hex: '1C1B19', dark: 'F2EFE8' },
  { name: 'Red', hex: 'C0392B', dark: 'FF7B6E' },
  { name: 'Orange', hex: 'B45309', dark: 'F5A04A' },
  { name: 'Green', hex: '1F7A4D', dark: '5CCB92' },
  { name: 'Blue', hex: '2A4BD0', dark: '8C9EFF' },
  { name: 'Purple', hex: '7C3AED', dark: 'B99BFF' },
];
export const CATEGORY_COLORS = ['3340C9', 'B45309', '1F7A4D', 'C0392B', '7C3AED'];
export const EMPHASIS = { bold: true, colorHex: '2A4BD0' };

export const ANTHROPIC_MODEL = 'claude-sonnet-5-5';
export const DEFAULT_MODELS = {
  openai: 'gpt-4o',
  openrouter: 'google/gemma-4-31b-it:free', // open weights, reads images, free
};

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

export function splitWords(s) {
  return String(s ?? '').split(/\s+/).filter(Boolean);
}

/** Bionic reading: the first half of the letters (rounded up, punctuation not counted) is the bold head. */
export function bionicSplit(word) {
  const chars = Array.from(word);
  const letters = chars.filter((c) => !'.,!?;:'.includes(c)).length;
  const n = Math.ceil(letters / 2);
  return { head: chars.slice(0, n).join(''), tail: chars.slice(n).join('') };
}

/** A clean style object, or null when it has no formatting. */
export function cleanStyle(st) {
  if (!st || typeof st !== 'object') return null;
  const out = {};
  if (st.bold === true) out.bold = true;
  if (st.italic === true) out.italic = true;
  if (st.underline === true) out.underline = true;
  if (typeof st.colorHex === 'string' && /^#?[0-9a-fA-F]{6}$/.test(st.colorHex)) {
    out.colorHex = st.colorHex.replace('#', '').toUpperCase();
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Per-word styles as { "index": style }. Also accepts the iOS export format, where Swift encodes
 * an [Int: WordStyle] dictionary as a flat array [index, style, index, style, ...].
 */
export function normalizeStyles(raw) {
  const out = {};
  const put = (k, v) => {
    const i = Number(k);
    const st = cleanStyle(v);
    if (Number.isInteger(i) && i >= 0 && st) out[i] = st;
  };
  if (Array.isArray(raw)) {
    for (let i = 0; i + 1 < raw.length; i += 2) put(raw[i], raw[i + 1]);
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) put(k, v);
  }
  return out;
}

export function emphasisStyles(indexes) {
  const out = {};
  for (const i of indexes || []) if (Number.isInteger(i) && i >= 0) out[i] = { ...EMPHASIS };
  return out;
}

// MARK: AI

export function aiPrompt(autoMeta, highlight) {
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

export class ParseError extends Error {
  constructor() { super('The AI answer could not be read. Try another photo.'); }
}

/** Finds the JSON array in the model's answer (it may be wrapped in prose or a code fence). */
export function parseCards(text) {
  const s = String(text ?? '');
  const start = s.indexOf('[');
  const end = s.lastIndexOf(']');
  if (start < 0 || end < 0 || start >= end) throw new ParseError();
  let arr;
  try { arr = JSON.parse(s.slice(start, end + 1)); } catch { throw new ParseError(); }
  if (!Array.isArray(arr)) throw new ParseError();
  return arr.map((r) => {
    if (typeof r?.german !== 'string' || typeof r?.translation !== 'string') throw new ParseError();
    return {
      german: r.german,
      translation: r.translation,
      emphasized: Array.isArray(r.emphasized) ? r.emphasized.filter(Number.isInteger) : [],
      category: typeof r.category === 'string' ? r.category : '',
      labels: Array.isArray(r.labels) ? r.labels.filter((x) => typeof x === 'string') : [],
    };
  });
}

/** Text of an Anthropic Messages API response (first text block). */
export function anthropicText(json) {
  const blocks = json?.content;
  if (!Array.isArray(blocks)) return null;
  const b = blocks.find((x) => typeof x?.text === 'string');
  return b ? b.text : null;
}

/** Text of an OpenAI Chat Completions response (first choice). */
export function openAIText(json) {
  const c = json?.choices?.[0]?.message?.content;
  return typeof c === 'string' ? c : null;
}

/** Short message from either provider's error body ({"error": {"message": ...}}). */
export function apiErrorMessage(body) {
  try {
    const j = JSON.parse(body);
    if (typeof j?.error?.message === 'string') return j.error.message;
  } catch { /* not JSON */ }
  return body || 'unknown error';
}

// MARK: Dates and search

/** Explains the failures a free OpenRouter model runs into; otherwise the provider's own text. */
export function failureMessage(provider, status, body) {
  if (provider === 'openrouter') {
    if (status === 401) return 'OpenRouter did not accept the API token.';
    if (status === 404) return 'this model is not available. Choose another one in Settings, API token.';
    if (status === 429) return 'the free model is busy or today’s free limit is used up. Try again later.';
  }
  return apiErrorMessage(body);
}

export function relativeLabel(iso, now = new Date()) {
  const d = new Date(iso);
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const SCOPES = ['All', 'Sentence', 'Translation', 'Category', 'Label'];

export function searchCards(cards, nameOfCategory, nameOfLabel, query, scope) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const has = (s) => s.toLowerCase().includes(q);
  return cards.filter((c) => {
    const inSentence = has(c.german);
    const inTranslation = has(c.translation);
    const inCategory = c.categories.some((id) => has(nameOfCategory(id)));
    const inLabel = c.labels.some((id) => has(nameOfLabel(id)));
    switch (scope) {
      case 'Sentence': return inSentence;
      case 'Translation': return inTranslation;
      case 'Category': return inCategory;
      case 'Label': return inLabel;
      default: return inSentence || inTranslation || inCategory || inLabel;
    }
  });
}

/** Escaped HTML with every case-insensitive match of the query wrapped in <mark>. */
export function highlightHTML(text, query) {
  const q = query.trim();
  if (!q) return esc(text);
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  let out = '';
  let from = 0;
  for (let i = lower.indexOf(needle); i >= 0; i = lower.indexOf(needle, from)) {
    out += esc(text.slice(from, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>';
    from = i + q.length;
  }
  return out + esc(text.slice(from));
}
