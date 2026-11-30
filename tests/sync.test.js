import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal browser globals for store.js.
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

const store = await import('../js/store.js');
const { db } = store;

/** In-memory stand-in for the Supabase tables (one user, as row level security guarantees). */
function fakeSupabase({ offline = false } = {}) {
  const tables = { categories: new Map(), labels: new Map(), cards: new Map() };
  const calls = [];
  const fail = () => Promise.reject(new TypeError('Failed to fetch'));
  return {
    tables,
    calls,
    set offline(v) { offline = v; },
    from(table) {
      return {
        select: () => ({
          order: () => ({
            range: (from, to) => (offline ? fail() : Promise.resolve({
              data: [...tables[table].values()].map((r) => structuredClone(r)).slice(from, to + 1),
              error: null,
            })),
          }),
        }),
        upsert(rows) {
          if (offline) return fail();
          calls.push(['upsert', table, rows.length]);
          for (const r of rows) tables[table].set(r.id, { ...structuredClone(r), created_at: r.created_at && `${r.created_at.slice(0, -1)}+00:00` });
          return Promise.resolve({ error: null });
        },
        delete: () => ({
          in(_, ids) {
            if (offline) return fail();
            calls.push(['delete', table, ids.length]);
            ids.forEach((id) => tables[table].delete(id));
            return Promise.resolve({ error: null });
          },
        }),
      };
    },
  };
}

const waitSync = async () => { await new Promise((r) => setTimeout(r, 450)); await store.syncNow(); };

beforeEach(() => {
  mem.clear();
  store.close();
});

test('a new account gets the sample cards uploaded', async () => {
  const sb = fakeSupabase();
  await store.open(sb, 'u1');
  assert.equal(db.cards.length, 3);
  assert.equal(sb.tables.cards.size, 3);
  assert.equal(sb.tables.categories.size, 3);
  assert.equal(store.sync.status, 'idle');
});

test('cards saved before accounts existed move into the first account', async () => {
  localStorage.setItem('kartei.data.v1', JSON.stringify({
    cards: [{ id: store.uuid(), german: 'Mein Hund', translation: 'My dog', styles: {}, categories: [], labels: [], createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' }],
    categories: [], labels: [],
  }));
  const sb = fakeSupabase();
  await store.open(sb, 'u1');
  assert.deepEqual(db.cards.map((c) => c.german), ['Mein Hund']);
  assert.equal(sb.tables.cards.size, 1);
  assert.equal(localStorage.getItem('kartei.data.v1'), null, 'old copy removed after upload');
});

test('an account with cards on the server loads them', async () => {
  const sb = fakeSupabase();
  sb.tables.cards.set('c1', {
    id: 'c1', german: 'Guten Morgen', translation: 'Good morning', styles: [0, { bold: true }],
    category_ids: [], label_ids: [], created_at: '2026-11-02T08:00:00+00:00', updated_at: '2026-11-02T08:00:00+00:00',
  });
  await store.open(sb, 'u1');
  assert.equal(db.cards.length, 1);
  assert.deepEqual(db.cards[0].styles, { 0: { bold: true } });
  assert.equal(db.cards[0].createdAt, '2026-11-02T08:00:00.000Z');
  assert.equal(sb.calls.length, 0, 'nothing pushed back');
});

test('only changed rows are pushed, and deletions are sent', async () => {
  const sb = fakeSupabase();
  await store.open(sb, 'u1');
  sb.calls.length = 0;
  const first = store.cardsNewestFirst()[0];
  first.translation = 'Changed';
  store.save();
  await waitSync();
  assert.deepEqual(sb.calls, [['upsert', 'cards', 1]]);
  assert.equal(sb.tables.cards.get(first.id).translation, 'Changed');

  sb.calls.length = 0;
  store.deleteCard(first.id);
  store.save();
  await waitSync();
  assert.deepEqual(sb.calls, [['delete', 'cards', 1]]);
  assert.equal(sb.tables.cards.has(first.id), false);
});

test('offline edits stay on the device and sync later', async () => {
  const sb = fakeSupabase();
  await store.open(sb, 'u1');
  sb.offline = true;
  store.addCard({ german: 'Neu', translation: 'New' });
  store.save();
  await waitSync();
  assert.equal(store.sync.status, 'offline');
  assert.equal(sb.tables.cards.size, 3);

  // App closed and reopened while still offline: the local copy is used.
  store.close();
  await store.open(sb, 'u1');
  assert.equal(db.cards.length, 4);

  sb.offline = false;
  await store.refresh();
  assert.equal(store.sync.status, 'idle');
  assert.equal(sb.tables.cards.size, 4);
  assert.equal(db.cards.length, 4);
});

test('edits from another device arrive on refresh', async () => {
  const sb = fakeSupabase();
  await store.open(sb, 'u1');
  const [row] = sb.tables.cards.values();
  row.german = 'Von einem anderen Gerät';
  await store.refresh();
  assert.ok(db.cards.some((c) => c.german === 'Von einem anderen Gerät'));
});

test('each user has a separate local copy', async () => {
  const a = fakeSupabase();
  await store.open(a, 'alice');
  store.addCard({ german: 'Nur Alice', translation: 'Only Alice' });
  store.save();
  await waitSync();
  store.close();

  const b = fakeSupabase();
  b.tables.labels.set('l1', { id: 'l1', name: 'Bob' });
  await store.open(b, 'bob');
  assert.equal(db.cards.length, 0);
  assert.deepEqual(db.labels.map((l) => l.name), ['Bob']);
});

test('uuid fallback has the v4 shape', () => {
  assert.match(store.uuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
