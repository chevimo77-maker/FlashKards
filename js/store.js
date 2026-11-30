// Cards, categories and labels. Kept in memory, cached per user in localStorage (so the app works
// offline) and synced to Supabase: every save() pushes what changed since the last successful sync.
import { CATEGORY_COLORS, normalizeStyles } from './logic.js';

const LEGACY_KEY = 'kartei.data.v1'; // cards saved before accounts existed
const TABLES = ['categories', 'labels', 'cards'];

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const db = { cards: [], categories: [], labels: [] };

// MARK: Sync state

let client = null; // Supabase client of the signed-in user
let userId = null;
let synced = emptySnapshot(); // what the server holds, as far as we know
let running = null;
let again = false;
let timer = null;
const listeners = new Set();

export const sync = { status: 'idle', error: '' }; // idle | syncing | pending | offline | error
export const onSyncChange = (fn) => listeners.add(fn);
function setStatus(status, error = '') {
  Object.assign(sync, { status, error });
  listeners.forEach((fn) => fn(sync));
}

function emptySnapshot() {
  return { categories: {}, labels: {}, cards: {} };
}

/** id -> JSON of every row, used to find what changed since the last sync. */
export function snapshot(data) {
  const out = emptySnapshot();
  for (const t of TABLES) for (const row of data[t]) out[t][row.id] = JSON.stringify(row);
  return out;
}

/** Rows to upsert and ids to delete per table to turn `before` into `data`. */
export function diff(data, before) {
  const now = snapshot(data);
  const out = {};
  for (const t of TABLES) {
    out[t] = {
      upsert: data[t].filter((row) => before[t][row.id] !== now[t][row.id]),
      remove: Object.keys(before[t]).filter((id) => !(id in now[t])),
    };
  }
  return { changes: out, now };
}

export const hasChanges = ({ changes }) =>
  TABLES.some((t) => changes[t].upsert.length || changes[t].remove.length);

// MARK: Local <-> database rows

const toRow = {
  categories: (c) => ({ id: c.id, name: c.name, color_hex: c.colorHex }),
  labels: (l) => ({ id: l.id, name: l.name }),
  cards: (c) => ({
    id: c.id, german: c.german, translation: c.translation, styles: c.styles,
    category_ids: c.categories, label_ids: c.labels, created_at: c.createdAt, updated_at: c.updatedAt,
  }),
};

const iso = (v) => new Date(v).toISOString();
const fromRow = {
  categories: (r) => ({ id: r.id, name: r.name, colorHex: r.color_hex }),
  labels: (r) => ({ id: r.id, name: r.name }),
  cards: (r) => ({
    id: r.id, german: r.german, translation: r.translation, styles: normalizeStyles(r.styles),
    categories: r.category_ids || [], labels: r.label_ids || [],
    createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
  }),
};

async function fetchAll(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from(table).select('*').order('id').range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function pull() {
  const data = {};
  for (const t of TABLES) data[t] = (await fetchAll(t)).map(fromRow[t]);
  return data;
}

async function push() {
  const d = diff(db, synced);
  if (!hasChanges(d)) return;
  for (const t of TABLES) {
    const rows = d.changes[t].upsert.map(toRow[t]);
    if (rows.length) {
      const { error } = await client.from(t).upsert(rows);
      if (error) throw error;
    }
  }
  for (const t of [...TABLES].reverse()) {
    const ids = d.changes[t].remove;
    if (ids.length) {
      const { error } = await client.from(t).delete().in('id', ids);
      if (error) throw error;
    }
  }
  synced = d.now;
  writeCache();
}

const isOffline = (e) => (globalThis.navigator && navigator.onLine === false) || e instanceof TypeError
  || /fetch|network/i.test(e?.message || '');

/** Pushes local changes; runs one sync at a time and repeats if more changes arrived meanwhile. */
export function syncNow() {
  if (!client) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      setStatus('syncing');
      try {
        await push();
        setStatus('idle');
      } catch (e) {
        setStatus(isOffline(e) ? 'offline' : 'error', e?.message || String(e));
        break;
      }
    } while (again);
    running = null;
  })();
  return running;
}

// MARK: Session

const cacheKey = () => `kartei.data.${userId}`;
const syncedKey = () => `kartei.synced.${userId}`;

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function writeCache() {
  if (!userId) return;
  localStorage.setItem(cacheKey(), JSON.stringify(db));
  localStorage.setItem(syncedKey(), JSON.stringify(synced));
}

function replace(data) {
  db.cards = data.cards || [];
  db.categories = data.categories || [];
  db.labels = data.labels || [];
}

/**
 * Opens the signed-in user's cards: the local cache first, then the server.
 * The first time an account has no cards on the server, the cards from before accounts existed
 * (or the sample cards) are uploaded to it.
 */
export async function open(supabaseClient, id) {
  client = supabaseClient;
  userId = id;
  const cache = readJSON(cacheKey());
  synced = readJSON(syncedKey()) || emptySnapshot();
  replace(cache || { cards: [], categories: [], labels: [] });
  navigator.storage?.persist?.().catch(() => {});
  await refresh({ firstOpen: !cache });
}

/** Sends pending changes, then reloads everything from the server (picks up edits from other devices). */
export async function refresh({ firstOpen = false } = {}) {
  if (!client) return;
  await syncNow();
  if (sync.status !== 'idle') return; // offline or failed: keep the local copy
  let remote;
  try {
    remote = await pull();
  } catch (e) {
    setStatus(isOffline(e) ? 'offline' : 'error', e?.message || String(e));
    return;
  }
  const remoteEmpty = TABLES.every((t) => !remote[t].length);
  const neverSynced = TABLES.every((t) => !Object.keys(synced[t]).length);
  if (remoteEmpty && (firstOpen || neverSynced) && !hasLocalCards()) {
    const legacy = readJSON(LEGACY_KEY);
    if (legacy && Array.isArray(legacy.cards)) replace(legacy); else seed();
    synced = emptySnapshot();
    writeCache();
    await syncNow();
    if (sync.status === 'idle') localStorage.removeItem(LEGACY_KEY);
    return;
  }
  if (remoteEmpty && neverSynced) { // local cards that never reached the server
    await syncNow();
    return;
  }
  replace(remote);
  synced = snapshot(remote);
  writeCache();
}

const hasLocalCards = () => db.cards.length > 0 || db.categories.length > 0 || db.labels.length > 0;

export function close() {
  clearTimeout(timer);
  client = null;
  userId = null;
  synced = emptySnapshot();
  replace({});
  setStatus('idle');
}

/** Saves locally right away and syncs shortly after. */
export function save() {
  writeCache();
  clearTimeout(timer);
  if (client) {
    setStatus('pending');
    timer = setTimeout(syncNow, 400);
  }
}

// MARK: Queries and edits

const findByName = (list, name) => list.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());

export function categoryNamed(name) {
  const hit = findByName(db.categories, name);
  if (hit) return hit;
  const created = { id: uuid(), name: name.trim(), colorHex: CATEGORY_COLORS[db.categories.length % CATEGORY_COLORS.length] };
  db.categories.push(created);
  return created;
}

export function labelNamed(name) {
  const hit = findByName(db.labels, name);
  if (hit) return hit;
  const created = { id: uuid(), name: name.trim() };
  db.labels.push(created);
  return created;
}

export const category = (id) => db.categories.find((c) => c.id === id);
export const label = (id) => db.labels.find((l) => l.id === id);
export const card = (id) => db.cards.find((c) => c.id === id);
export const byName = (a, b) => a.name.localeCompare(b.name);

export function cardsNewestFirst() {
  return [...db.cards].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addCard({ german, translation, styles = {}, categories = [], labels = [], createdAt }) {
  const now = new Date().toISOString();
  const c = {
    id: uuid(), german, translation, styles,
    categories, labels, createdAt: createdAt || now, updatedAt: createdAt || now,
  };
  db.cards.push(c);
  return c;
}

export function deleteCard(id) {
  db.cards = db.cards.filter((c) => c.id !== id);
}

export function deleteCategory(id) {
  db.categories = db.categories.filter((c) => c.id !== id);
  db.cards.forEach((c) => { c.categories = c.categories.filter((x) => x !== id); });
}

export function deleteLabel(id) {
  db.labels = db.labels.filter((l) => l.id !== id);
  db.cards.forEach((c) => { c.labels = c.labels.filter((x) => x !== id); });
}

export const countIn = (field, id) => db.cards.filter((c) => c[field].includes(id)).length;

// MARK: Export / import (same shape as the iOS app's export)

export function exportJSON() {
  const items = cardsNewestFirst().map((c) => ({
    german: c.german,
    translation: c.translation,
    categories: c.categories.map((id) => category(id)?.name).filter(Boolean),
    labels: c.labels.map((id) => label(id)?.name).filter(Boolean),
    styles: c.styles,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  }));
  return JSON.stringify(items, null, 2);
}

export function importJSON(text) {
  const items = JSON.parse(text);
  if (!Array.isArray(items)) throw new Error('The file is not a list of cards.');
  let n = 0;
  for (const it of items) {
    if (typeof it?.german !== 'string' || !it.german.trim()) continue;
    const c = addCard({
      german: it.german.trim(),
      translation: typeof it.translation === 'string' ? it.translation : '',
      styles: normalizeStyles(it.styles),
      categories: (it.categories || []).filter((x) => typeof x === 'string').map((x) => categoryNamed(x).id),
      labels: (it.labels || []).filter((x) => typeof x === 'string').map((x) => labelNamed(x).id),
      createdAt: isNaN(Date.parse(it.createdAt)) ? undefined : new Date(it.createdAt).toISOString(),
    });
    if (!isNaN(Date.parse(it.updatedAt))) c.updatedAt = new Date(it.updatedAt).toISOString();
    n++;
  }
  return n;
}

export function seed() {
  replace({});
  const blue = { bold: true, colorHex: '2A4BD0' };
  const orange = { bold: true, italic: true, colorHex: 'B45309' };
  const add = (german, translation, styles, cat, labels, daysAgo) => {
    const d = new Date(Date.now() - daysAgo * 86400000).toISOString();
    addCard({
      german, translation, styles, createdAt: d,
      categories: [categoryNamed(cat).id], labels: labels.map((l) => labelNamed(l).id),
    });
  };
  add('Ich habe gestern einen langen Brief geschrieben.', 'I wrote a long letter yesterday.',
    { 1: blue, 6: blue }, 'Verbs', ['Perfect', 'B1'], 0);
  add('Das Wetter ist heute wirklich schön.', 'The weather is really nice today.',
    { 4: orange, 5: orange }, 'Daily life', ['Adjectives', 'A2'], 1);
  add('Entschuldigung, wo ist der Bahnhof?', 'Excuse me, where is the station?',
    { 1: { bold: true, colorHex: 'C0392B' } }, 'Travel', ['Questions', 'A1'], 3);
}
