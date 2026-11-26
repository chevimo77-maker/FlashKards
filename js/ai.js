// Photo in, draft cards out. Calls Anthropic or OpenAI directly from the browser with the user's own token.
import {
  ANTHROPIC_MODEL, DEFAULT_OPENAI_MODEL, aiPrompt, anthropicText, apiErrorMessage, openAIText, parseCards,
} from './logic.js';

export const PROVIDERS = { anthropic: 'Anthropic', openai: 'OpenAI' };

const tokenKey = (provider) => `kartei.token.${provider}`;
export const settings = {
  get provider() { return localStorage.getItem('kartei.provider') === 'openai' ? 'openai' : 'anthropic'; },
  set provider(v) { localStorage.setItem('kartei.provider', v); },
  get openaiModel() { return localStorage.getItem('kartei.openaiModel') || DEFAULT_OPENAI_MODEL; },
  set openaiModel(v) { localStorage.setItem('kartei.openaiModel', v.trim()); },
  token(provider = settings.provider) { return localStorage.getItem(tokenKey(provider)) || ''; },
  setToken(value, provider = settings.provider) {
    if (value) localStorage.setItem(tokenKey(provider), value.trim());
    else localStorage.removeItem(tokenKey(provider));
  },
};

/** Downscales to at most 1568 px on the long edge and returns base64 JPEG (no data: prefix). */
export async function prepareImage(file) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('The photo could not be read.');
  const scale = Math.min(1, 1568 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
}

export async function generate(file, { autoMeta, highlight }) {
  const provider = settings.provider;
  const token = settings.token(provider);
  if (!token) throw new Error('Add your API token first.');
  const jpeg = await prepareImage(file);
  const prompt = aiPrompt(autoMeta, highlight);

  const req = provider === 'openai'
    ? {
      url: 'https://api.openai.com/v1/chat/completions',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        model: settings.openaiModel,
        max_completion_tokens: 2000,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg}` } },
          ],
        }],
      },
    }
    : {
      url: 'https://api.anthropic.com/v1/messages',
      headers: {
        'x-api-key': token,
        'anthropic-version': '2023-06-01',
        // Required for calling the API straight from a browser with the user's own key.
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: {
        model: ANTHROPIC_MODEL,
        max_tokens: 2000,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg } },
            { type: 'text', text: prompt },
          ],
        }],
      },
    };

  let res;
  try {
    res = await fetch(req.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...req.headers },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(90000),
    });
  } catch (e) {
    throw new Error(`The AI request failed: ${e.name === 'TimeoutError' ? 'it took too long' : 'no connection'}.`);
  }
  const body = await res.text();
  if (!res.ok) throw new Error(`The AI request failed: ${apiErrorMessage(body)}`);
  let json;
  try { json = JSON.parse(body); } catch { json = null; }
  const text = provider === 'openai' ? openAIText(json) : anthropicText(json);
  if (text == null) throw new Error('The AI answer could not be read. Try another photo.');
  return parseCards(text);
}
