// Free AI with the shared key on the server, and the admin calls behind the dashboard.
// The key is write-only from here: the server never sends it back.
import { client } from './auth.js';
import { parseCards } from './logic.js';

const OFF = { admin: false, enabled: false, limit: 0, left: 0 };
export let free = OFF;
export const resetFree = () => { free = OFF; };

/** Loads today's allowance. Stays off when the server part is not installed or there is no connection. */
export async function loadFree() {
  try {
    const { data, error } = await client.rpc('ai_status');
    free = error || !data ? OFF : { ...OFF, ...data };
  } catch { free = OFF; }
  return free;
}

export async function generateFree(image, { autoMeta, highlight }) {
  const { data, error } = await client.functions.invoke('free-ai', { body: { image, autoMeta, highlight } });
  await loadFree();
  if (error) {
    const body = await error.context?.json?.().catch(() => null);
    throw new Error(body?.error || 'The free AI could not be reached. Check your internet and try again.');
  }
  return parseCards(data?.text);
}

async function call(name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

export const loadAdmin = () => call('admin_ai');
export const removeKey = () => call('admin_remove_ai_key');
export const saveAdmin = ({ enabled, model, dailyLimit, totalLimit, key }) => call('admin_save_ai', {
  p_enabled: enabled, p_model: model, p_daily_limit: dailyLimit, p_total_limit: totalLimit, p_key: key || null,
});
