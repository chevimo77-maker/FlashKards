// Cards, categories and labels, persisted in this browser's localStorage.
import { CATEGORY_COLORS, normalizeStyles } from './logic.js';

const KEY = 'kartei.data.v1';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

export const db = { cards: [], categories: [], labels: [] };

export function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw && Array.isArray(raw.cards)) Object.assign(db, raw);
    else seed();
  } catch {
    seed();
  }
  // Ask the browser not to evict our data under storage pressure.
  navigator.storage?.persist?.().catch(() => {});
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(db));
}

const findByName = (list, name) => list.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());

export function categoryNamed(name) {
  const hit = findByName(db.categories, name);
  if (hit) return hit;
  const created = { id: uid(), name: name.trim(), colorHex: CATEGORY_COLORS[db.categories.length % CATEGORY_COLORS.length] };
  db.categories.push(created);
  return created;
}

export function labelNamed(name) {
  const hit = findByName(db.labels, name);
  if (hit) return hit;
  const created = { id: uid(), name: name.trim() };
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
    id: uid(), german, translation, styles,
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

function seed() {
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
  save();
}
