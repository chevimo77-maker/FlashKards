import {
  WORD_COLORS, SCOPES, esc, splitWords, bionicSplit, cleanStyle, emphasisStyles, relativeLabel,
  searchCards, highlightHTML, DEFAULT_MODELS,
} from './logic.js';
import * as store from './store.js';
import { db } from './store.js';
import { PROVIDERS, settings, generate, prepareImage } from './ai.js';
import * as freeAI from './free.js';
import * as auth from './auth.js';

// MARK: Preferences (not secret, plain localStorage)

const pref = {
  get appearance() { return localStorage.getItem('kartei.appearance') || 'system'; },
  set appearance(v) { localStorage.setItem('kartei.appearance', v); },
  get bionic() { return localStorage.getItem('kartei.bionic') === '1'; },
  set bionic(v) { localStorage.setItem('kartei.bionic', v ? '1' : '0'); },
  get name() { return localStorage.getItem('kartei.name') || ''; },
  set name(v) { localStorage.setItem('kartei.name', v); },
  get autoMeta() { return localStorage.getItem('kartei.autoMeta') !== '0'; },
  set autoMeta(v) { localStorage.setItem('kartei.autoMeta', v ? '1' : '0'); },
  get highlight() { return localStorage.getItem('kartei.highlight') !== '0'; },
  set highlight(v) { localStorage.setItem('kartei.highlight', v ? '1' : '0'); },
};

const systemDark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => pref.appearance === 'dark' || (pref.appearance === 'system' && systemDark.matches);

function applyTheme() {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#141311' : '#F5F2EB';
}

// MARK: Icons

// Drawn for this app in the style of the iOS version: solid tab icons, thin line icons for controls.
const SOLID = ['library', 'sparkles', 'tag'];
const icon = (path, size = 22) => (SOLID.some((k) => I[k] === path)
  ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${path}</svg>`
  : `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`);
const I = {
  library: '<path fill-rule="evenodd" d="M3.2 4.5h2.6a1 1 0 0 1 1 1v13.8a1 1 0 0 1-1 1H3.2a1 1 0 0 1-1-1V5.500a1 1 0 0 1 1-1z"/><path fill-rule="evenodd" d="M8.9 6.500h2.600a1 1 0 0 1 1 1v11.800a1 1 0 0 1-1 1H8.900a1 1 0 0 1-1-1V7.500a1 1 0 0 1 1-1zm-.1 3v1.300h2.800V9.500zm0 6.500v1.300h2.800V16z"/><path d="m14.5 4.3 2.5-.5a1 1 0 0 1 1.2.8l2.9 14.200a1 1 0 0 1-.8 1.200l-2.5.5a1 1 0 0 1-1.2-.8L13.7 5.500a1 1 0 0 1 .8-1.200z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.8"/><path d="m20.5 20.5-5-5"/>',
  sparkles: '<path d="M13.6 5.800c.5 4.2 2 5.9 6.4 6.4-4.4.5-5.9 2.2-6.4 6.4-.5-4.2-2-5.9-6.4-6.4 4.4-.5 5.9-2.2 6.4-6.400z"/><path d="M6.2 3.500c.3 2.3 1 3.1 3.3 3.4-2.3.3-3 1.1-3.3 3.4-.3-2.3-1-3.1-3.3-3.4 2.3-.3 3-1.1 3.3-3.400z"/><path d="M6.8 15.200c.2 1.9.8 2.5 2.7 2.7-1.9.2-2.5.9-2.7 2.7-.2-1.8-.8-2.5-2.7-2.7 1.9-.2 2.5-.8 2.7-2.700z"/>',
  tag: '<path fill-rule="evenodd" d="M13.7 3h5.600A1.7 1.7 0 0 1 21 4.700v5.600c0 .7-.3 1.3-.8 1.800l-8.3 8.300a2.3 2.3 0 0 1-3.3 0l-5-5a2.3 2.3 0 0 1 0-3.300l8.3-8.300c.5-.5 1.1-.8 1.8-.8zm3.5 5.200a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.800z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
 pencil: '<path d="m4 20 1.100-4L17 4.100a1.6 1.6 0 0 1 2.3 0l.6.600a1.6 1.6 0 0 1 0 2.300L8 18.900z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  updown: '<path d="m7 9 5-5 5 5M7 15l5 5 5-5"/>',
  download: '<path d="M8.5 9H6.5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2"/><path d="M12 3v12M8.5 11.5 12 15l3.5-3.5"/>',
  upload: '<path d="M8.5 9H6.5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2"/><path d="M12 15V3M8.5 6.5 12 3l3.5 3.5"/>',
  clear: '<circle cx="12" cy="12" r="10" fill="currentColor" stroke="none"/><path d="m8.5 8.5 7 7M15.5 8.5l-7 7" stroke="var(--surface)"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  photo: '<path d="M5 16.5H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1"/><rect x="6" y="8" width="16" height="12.5" rx="2"/><circle cx="11" cy="12.5" r="1.3"/><path d="m7 19 4-3.5 2.5 2 4-4 4 4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};

// MARK: Shared pieces

const wordColor = (hex) => {
  const known = WORD_COLORS.find((c) => c.hex === hex);
  return '#' + (known && isDark() ? known.dark : hex);
};

function piece(text, st, bold) {
  if (!text) return '';
  const cls = [bold ? 'b' : '', st.italic ? 'i' : '', st.underline ? 'u' : ''].filter(Boolean).join(' ');
  const color = st.colorHex ? ` style="color:${wordColor(st.colorHex)}"` : '';
  return `<span class="${cls}"${color}>${esc(text)}</span>`;
}

function sentenceHTML(words, styles, bionic = pref.bionic) {
  return words.map((w, i) => {
    const st = styles[i] || {};
    if (!bionic) return piece(w, st, st.bold);
    const { head, tail } = bionicSplit(w);
    return piece(head, st, true) + piece(tail, st, st.bold);
  }).join(' ');
}

const chip = (text, kind = 'label', remove = '') =>
  `<span class="chip ${kind}${remove ? ' removable' : ''}">${esc(text)}${remove}</span>`;

const removeBtn = (act, id, name) =>
  `<button class="chip-x" data-act="${act}" data-id="${esc(id)}" aria-label="Remove ${esc(name)}">${icon(I.x, 14)}</button>`;

function chipsFor(c, withDate = true) {
  const cats = c.categories.map(store.category).filter(Boolean).map((x) => chip(x.name, 'category'));
  const labs = c.labels.map(store.label).filter(Boolean).map((x) => chip(x.name));
  const date = withDate ? `<span class="date">${relativeLabel(c.createdAt)}</span>` : '';
  return `<div class="flow">${cats.join('')}${labs.join('')}${date}</div>`;
}

const fullDate = (iso) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-US', { dateStyle: 'medium' })} at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};

/**
 * Top of a screen, as on iOS. Main screens: a floating button group with the large title below it.
 * With `back`, `left` or `inline`: a centered title between round buttons.
 */
function header(title, { back, left = '', actions = '', inline = false } = {}) {
  if (!back && !left && !inline) {
    return `<header class="bar large">${actions ? `<div class="actions glass">${actions}</div>` : ''}</header>
      <h1 class="large-title">${esc(title)}</h1>`;
  }
  const start = back ? `<a class="round glass" href="${back}" aria-label="Back">${icon(I.back, 24)}</a>` : left;
  return `<header class="bar inline"><div class="side">${start}</div><h1>${esc(title)}</h1><div class="side end">${actions}</div></header>`;
}

const toggle = (id, label, checked, hint = '', disabled = false) => `
  <label class="toggle-row">
    <span><span class="toggle-label">${esc(label)}</span>${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</span>
    <input type="checkbox" role="switch" id="${id}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
  </label>`;

// MARK: State

const ui = {
  filter: null,
  query: '',
  scope: 'All',
  showTranslation: false,
  editor: null,
  aiFile: null,
  aiPreview: null,
  aiLoading: false,
  aiError: '',
  tokenDraft: '', // typed but not connected yet
  tokenError: '',
  drafts: [],
  importMessage: '',
  admin: null, // dashboard data
  adminError: '',
  adminInfo: '',
  adminBusy: false,
  booting: true,
  session: null,
  recovery: false, // arrived from a password reset email
  authMode: 'signin', // signin | signup | reset
  authBusy: false,
  authError: '',
  authInfo: '',
  authEmail: '',
};

const view = document.getElementById('view');

/** Screens that iOS opens as a sheet over the tabs. */
const SHEETS = ['edit', 'new', 'settings', 'account', 'token', 'admin'];
const PARENT_TAB = { card: 'library', edit: 'library', new: 'library', review: 'ai', account: 'settings', token: 'settings', admin: 'settings' };

function route() {
  const [, name = 'library', id] = location.hash.split('/');
  return { name, id };
}

function render() {
  const signedOut = !ui.session || ui.recovery;
  document.body.classList.toggle('signed-out', signedOut);
  if (signedOut) {
    view.innerHTML = authScreen();
    document.title = 'Kartei';
    return;
  }
  const { name, id } = route();
  document.body.classList.toggle('sheet', SHEETS.includes(name));
  document.querySelectorAll('.tabs a').forEach((a) => {
    const on = a.dataset.tab === name || a.dataset.tab === PARENT_TAB[name];
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const screens = { library, card: cardDetail, edit: editor, new: editor, search, ai, review, labels, settings: settingsView, account, token: tokenScreen, admin };
  view.innerHTML = (screens[name] || library)(id);
  document.title = `Kartei · ${document.querySelector('#view h1')?.textContent || ''}`;
}

const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
const persist = () => { store.save(); render(); };

// MARK: Sign in

function authScreen() {
  if (ui.booting) return '<div class="auth"><div class="auth-brand">Kartei</div><span class="spinner dark" aria-label="Loading"></span></div>';
  if (!auth.configured) {
    return `<div class="auth"><div class="auth-brand">Kartei</div>
      <section class="card stack"><h1 class="title big">Setup needed</h1>
      <p class="muted">Add the Supabase project URL and publishable key to <code>js/config.js</code> to turn on accounts.</p></section></div>`;
  }
  const mode = ui.recovery ? 'recovery' : ui.authMode;
  const copy = {
    signin: { title: 'Welcome back', sub: 'Sign in to see your cards on every device.', button: 'Sign in' },
    signup: { title: 'Create your account', sub: 'Your cards are saved to your account and synced.', button: 'Create account' },
    reset: { title: 'Reset password', sub: 'We email you a link to choose a new password.', button: 'Send reset link' },
    recovery: { title: 'New password', sub: 'Choose a new password for your account.', button: 'Save password' },
  }[mode];
  const email = mode === 'recovery' ? '' : `
      <label class="section" for="auth-email">Email</label>
      <input id="auth-email" class="field" type="email" name="email" required autocomplete="email" inputmode="email"
        autocapitalize="off" spellcheck="false" value="${esc(ui.authEmail)}">`;
  const password = mode === 'reset' ? '' : `
      <label class="section" for="auth-password">${mode === 'recovery' ? 'New password' : 'Password'}</label>
      <input id="auth-password" class="field" type="password" name="password" required minlength="6"
        autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}">
      ${mode === 'signin' ? '' : '<p class="muted small">At least 6 characters.</p>'}`;
  const links = {
    signin: `<button type="button" class="link-btn" data-act="auth-mode" data-mode="reset">Forgot password?</button>`,
    signup: '',
    reset: '<button type="button" class="link-btn" data-act="auth-mode" data-mode="signin">Back to sign in</button>',
    recovery: '',
  }[mode];
  return `<div class="auth">
    <div class="auth-brand"><img src="icons/icon-192.png" alt="" width="56" height="56"> Kartei</div>
    <form class="card stack auth-form" data-form="auth" data-mode="${mode}" novalidate>
      ${mode === 'signin' || mode === 'signup' ? `<div class="segmented" role="tablist" aria-label="Mode">
        ${[['signin', 'Sign in'], ['signup', 'Create account']].map(([m, t]) => `<button type="button" role="tab" aria-selected="${mode === m}" class="${mode === m ? 'on' : ''}" data-act="auth-mode" data-mode="${m}">${t}</button>`).join('')}</div>` : ''}
      <div><h1 class="title big">${copy.title}</h1><p class="muted small">${copy.sub}</p></div>
      <div class="stack tight">${email}${password}</div>
      ${ui.authError ? `<p class="error" role="alert">${esc(ui.authError)}</p>` : ''}
      ${ui.authInfo ? `<p class="notice" role="status">${esc(ui.authInfo)}</p>` : ''}
      <button class="btn primary large" ${ui.authBusy ? 'disabled' : ''}>
        ${ui.authBusy ? '<span class="spinner" aria-hidden="true"></span>' : ''}${copy.button}</button>
      ${links ? `<div class="auth-links">${links}</div>` : ''}
    </form>
  </div>`;
}

async function submitAuth(form) {
  const mode = form.dataset.mode;
  const email = form.elements.email?.value.trim() ?? '';
  const password = form.elements.password?.value ?? '';
  ui.authEmail = email || ui.authEmail;
  ui.authError = '';
  ui.authInfo = '';
  if (mode !== 'recovery' && !/^\S+@\S+\.\S+$/.test(email)) { ui.authError = 'Enter a valid email address.'; render(); return; }
  if (mode !== 'reset' && password.length < 6) { ui.authError = 'The password needs at least 6 characters.'; render(); return; }
  ui.authBusy = true;
  render();
  try {
    if (mode === 'signin') await auth.signIn(email, password);
    if (mode === 'signup' && await auth.signUp(email, password)) {
      ui.authMode = 'signin';
      ui.authInfo = `We sent a confirmation link to ${email}. Open it, then sign in.`;
    }
    if (mode === 'reset') {
      await auth.sendReset(email);
      ui.authMode = 'signin';
      ui.authInfo = `If ${email} has an account, a reset link is on its way.`;
    }
    if (mode === 'recovery') {
      await auth.setPassword(password);
      ui.recovery = false;
    }
  } catch (e) {
    ui.authError = e.message;
  }
  ui.authBusy = false;
  render();
}

function syncText() {
  const s = store.sync;
  if (s.status === 'syncing' || s.status === 'pending') return 'Syncing…';
  if (s.status === 'offline') return 'Offline';
  if (s.status === 'error') return 'Failed';
  return 'Up to date';
}

// MARK: Library

function library() {
  const cats = [...db.categories].sort(store.byName);
  if (ui.filter && !store.category(ui.filter)) ui.filter = null;
  const shown = store.cardsNewestFirst().filter((c) => !ui.filter || c.categories.includes(ui.filter));
  const filterChip = (id, name) =>
    `<button class="pill${ui.filter === id ? ' active' : ''}" data-act="filter" data-id="${id ?? ''}">${esc(name)}</button>`;
  return `${header('Library', {
    actions: `<a class="icon-btn only-mobile" href="#/settings" aria-label="Settings">${icon(I.gear, 25)}</a>
              <a class="icon-btn" href="#/new" aria-label="New card">${icon(I.plus, 25)}</a>`,
  })}
  <div class="scroller"><div class="pills">${filterChip(null, 'All')}${cats.map((c) => filterChip(c.id, c.name)).join('')}</div></div>
  <p class="muted small">Sorted by creation date</p>
  <div class="grid">${shown.map(cardRow).join('') || '<p class="empty">No cards yet. Tap + to add one.</p>'}</div>`;
}

const cardRow = (c) => `
  <a class="card row" href="#/card/${c.id}">
    <div class="sentence">${sentenceHTML(splitWords(c.german), c.styles)}</div>
    <div class="translation">${esc(c.translation)}</div>
    ${chipsFor(c)}
  </a>`;

// MARK: Card detail

function cardDetail(id) {
  const c = store.card(id);
  if (!c) return `${header('Card', { back: '#/library' })}<p class="empty">This card no longer exists.</p>`;
  const cats = c.categories.map(store.category).filter(Boolean);
  const labs = c.labels.map(store.label).filter(Boolean);
  return `${header('Card', {
    back: '#/library',
    actions: `<a class="round glass accent" href="#/edit/${c.id}" aria-label="Edit">${icon(I.pencil, 23)}</a>`,
  })}
  <div class="narrow stack">
    <section class="card stack">
      <h2 class="section">German</h2>
      <div class="sentence big">${sentenceHTML(splitWords(c.german), c.styles)}</div>
      <hr>
      <h2 class="section">English</h2>
      ${ui.showTranslation ? `<p class="translation big">${esc(c.translation)}</p>` : '<div class="redacted" aria-hidden="true"></div>'}
      <button class="btn tint" data-act="toggle-translation">${ui.showTranslation ? 'Hide translation' : 'Show translation'}</button>
    </section>
    ${cats.length ? `<div><h2 class="section">Categories</h2><div class="flow">${cats.map((x) => chip(x.name, 'category')).join('')}</div></div>` : ''}
    ${labs.length ? `<div><h2 class="section">Labels</h2><div class="flow">${labs.map((x) => chip(x.name)).join('')}</div></div>` : ''}
    <p class="muted small">Created: ${fullDate(c.createdAt)}<br>Edited: ${fullDate(c.updatedAt)}</p>
    <button class="btn danger-text" data-act="delete-card" data-id="${c.id}">Delete card</button>
  </div>`;
}

// MARK: Editor

function openEditor(id) {
  const c = id ? store.card(id) : null;
  ui.editor = {
    id: c?.id ?? null,
    german: c?.german ?? '',
    translation: c?.translation ?? '',
    styles: structuredClone(c?.styles ?? {}),
    categories: [...(c?.categories ?? [])],
    labels: [...(c?.labels ?? [])],
    selected: null,
    adding: null,
  };
}

function editor(id) {
  if (!ui.editor || ui.editor.id !== (id ?? null)) openEditor(id);
  const e = ui.editor;
  const c = e.id ? store.card(e.id) : null;
  if (e.id && !c) return `${header('Edit card', { back: '#/library' })}<p class="empty">This card no longer exists.</p>`;
  const back = e.id ? `#/card/${e.id}` : '#/library';
  return `${header(e.id ? 'Edit card' : 'New card', {
    left: `<a class="pill-btn glass" href="${back}">Cancel</a>`,
    actions: `<button class="pill-btn glass strong" data-act="save-card" ${e.german.trim() ? '' : 'disabled'} id="save-card">Save</button>`,
  })}
  <div class="narrow stack editor">
    <section class="card stack">
      <label class="section" for="german">German sentence</label>
      <textarea id="german" rows="2" placeholder="Type a German sentence" autocapitalize="sentences">${esc(e.german)}</textarea>
      <hr>
      <div id="words" class="flow words">${wordsHTML()}</div>
      <p class="muted small">Tap a word to change its format and color.</p>
    </section>
    <div>
      <label class="section" for="translation">Translation</label>
      <input id="translation" class="field" placeholder="English translation" value="${esc(e.translation)}">
    </div>
    ${metaEditor('categories', 'Categories')}
    ${metaEditor('labels', 'Labels')}
    ${c ? `<p class="muted small">Created: ${fullDate(c.createdAt)}<br>Edited: ${fullDate(c.updatedAt)}</p>` : ''}
  </div>
  <div id="formatbar" class="formatbar">${formatBarHTML()}</div>`;
}

function wordsHTML() {
  const e = ui.editor;
  const words = splitWords(e.german);
  if (!words.length) return '<span class="muted small">Your sentence appears here.</span>';
  return words.map((w, i) => `<button class="word${e.selected === i ? ' selected' : ''}" data-act="select-word" data-i="${i}" aria-pressed="${e.selected === i}">${sentenceHTML([w], { 0: e.styles[i] || {} }, false)}</button>`).join('');
}

function formatBarHTML() {
  const e = ui.editor;
  const words = splitWords(e.german);
  const st = (e.selected != null && e.styles[e.selected]) || {};
  const off = e.selected == null ? 'disabled' : '';
  const word = e.selected != null ? words[e.selected].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') : '';
  const current = st.colorHex || WORD_COLORS[0].hex;
  return `<div class="formatbar-inner${off ? ' off' : ''}">
    <p class="muted small">${e.selected != null ? `Format of «${esc(word)}»` : 'Select a word'}</p>
    <div class="fmt-row">
      <button class="fmt b${st.bold ? ' on' : ''}" data-act="fmt" data-k="bold" aria-pressed="${!!st.bold}" aria-label="Bold" ${off}>B</button>
      <button class="fmt i${st.italic ? ' on' : ''}" data-act="fmt" data-k="italic" aria-pressed="${!!st.italic}" aria-label="Italic" ${off}>I</button>
      <button class="fmt u${st.underline ? ' on' : ''}" data-act="fmt" data-k="underline" aria-pressed="${!!st.underline}" aria-label="Underline" ${off}>U</button>
      <span class="spacer"></span>
      <button class="link-btn" data-act="clear-format" ${off}>Clear format</button>
    </div>
    <div class="swatches">${WORD_COLORS.map((c) => `
      <button class="swatch${current === c.hex ? ' on' : ''}" data-act="color" data-hex="${c.hex}" aria-label="${c.name}" aria-pressed="${current === c.hex}" ${off}>
        <span style="background:${wordColor(c.hex)};--ring:${wordColor(c.hex)}"></span></button>`).join('')}
    </div>
  </div>`;
}

function metaEditor(field, title) {
  const e = ui.editor;
  const isCat = field === 'categories';
  const get = isCat ? store.category : store.label;
  const kind = isCat ? 'category' : 'label';
  const chosen = e[field].map(get).filter(Boolean);
  const available = (isCat ? db.categories : db.labels).filter((x) => !e[field].includes(x.id)).sort(store.byName);
  const panel = e.adding === field ? `
    <div class="add-panel">
      ${available.length ? `<div class="flow">${available.map((x) => `<button class="chip ${kind} pick" data-act="add-existing" data-field="${field}" data-id="${x.id}">${esc(x.name)}</button>`).join('')}</div>` : ''}
      <div class="inline-add">
        <input class="field" id="new-${field}" placeholder="New ${isCat ? 'category' : 'label'}" enterkeyhint="done">
        <button class="btn small primary" data-act="add-new" data-field="${field}">Add</button>
      </div>
    </div>` : '';
  return `<div>
    <h2 class="section">${title}</h2>
    <div class="flow">
      ${chosen.map((x) => chip(x.name, kind, removeBtn('remove-meta', x.id, x.name).replace('data-act', `data-field="${field}" data-act`))).join('')}
      <button class="add-chip" data-act="toggle-add" data-field="${field}" aria-expanded="${e.adding === field}">${icon(I.plus, 16)} Add</button>
    </div>
    ${panel}
  </div>`;
}

function refreshEditorParts() {
  document.getElementById('words').innerHTML = wordsHTML();
  document.getElementById('formatbar').innerHTML = formatBarHTML();
  document.getElementById('save-card').disabled = !ui.editor.german.trim();
}

function saveEditor() {
  const e = ui.editor;
  const german = e.german.trim();
  if (!german) return;
  const styles = {};
  for (const [k, v] of Object.entries(e.styles)) {
    const st = cleanStyle(v);
    if (st && Number(k) < splitWords(german).length) styles[k] = st;
  }
  let id = e.id;
  if (id) {
    Object.assign(store.card(id), {
      german, translation: e.translation.trim(), styles,
      categories: e.categories, labels: e.labels, updatedAt: new Date().toISOString(),
    });
  } else {
    id = store.addCard({ german, translation: e.translation.trim(), styles, categories: e.categories, labels: e.labels }).id;
  }
  store.save();
  ui.editor = null;
  ui.showTranslation = false;
  go(`#/card/${id}`);
}

// MARK: Search

function search() {
  return `${header('Search')}
  <label class="searchbox">
    ${icon(I.search, 20)}
    <input id="q" type="search" placeholder="Search all cards" value="${esc(ui.query)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search all cards">
    <button type="button" class="icon-btn" data-act="clear-search" id="clear-search" aria-label="Clear search" ${ui.query ? '' : 'hidden'}>${icon(I.clear, 20)}</button>
  </label>
  <div class="scroller"><div class="pills">${SCOPES.map((s) => `<button class="pill${ui.scope === s ? ' active' : ''}" data-act="scope" data-s="${s}">${s}</button>`).join('')}</div></div>
  <div id="results">${resultsHTML()}</div>`;
}

function resultsHTML() {
  const name = (get) => (id) => get(id)?.name ?? '';
  const results = searchCards(store.cardsNewestFirst(), name(store.category), name(store.label), ui.query, ui.scope);
  if (!ui.query.trim()) return '<p class="muted small">Type a word in German or English.</p>';
  return `<p class="muted small">${results.length === 1 ? '1 result' : `${results.length} results`}</p>
  <div class="grid">${results.map((c) => `
    <a class="card row" href="#/card/${c.id}">
      <div class="sentence">${highlightHTML(c.german, ui.query)}</div>
      <div class="translation">${highlightHTML(c.translation, ui.query)}</div>
      ${chipsFor(c)}
    </a>`).join('')}</div>`;
}

// MARK: Create with AI

function tokenSection() {
  const provider = settings.provider;
  const token = settings.token();
  return `<form class="card stack" data-form="token" novalidate>
    <div class="row-between">
      <h2 class="title">Connection</h2>
      ${token ? `<span class="badge ok">${icon(I.check, 14)} Connected</span>` : ''}
    </div>
    <p class="muted small">Provider: ${PROVIDERS[provider]}</p>
    ${token ? `<p>Key saved, ends in ${esc(token.slice(-4))}</p>` : `<input id="token" class="field" type="password" placeholder="Paste your API key" value="${esc(ui.tokenDraft)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="API key">
    ${ui.tokenError ? `<p class="error" role="alert">${esc(ui.tokenError)}</p>` : ''}
    <button class="btn primary">Connect</button>`}
    ${DEFAULT_MODELS[provider] ? `<input id="ai-model" class="field" placeholder="Model" value="${esc(settings.model())}" autocapitalize="off" spellcheck="false" aria-label="${PROVIDERS[provider]} model">` : ''}
    ${provider === 'openrouter' ? '<p class="muted small">Free: create a key at <a class="text-link" href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener">openrouter.ai</a>. Free models may keep your photos for training, so avoid private documents.</p>' : ''}
    <p class="muted small">The token is stored only in this browser on this device and is sent only to ${PROVIDERS[provider]}.</p>
    ${token ? '<button type="button" class="btn danger-text" data-act="disconnect">Disconnect</button>' : ''}
  </form>`;
}

function connectToken(form) {
  const key = form.querySelector('#token')?.value.trim();
  if (key == null) return; // already connected: Enter in the model field
  ui.tokenError = key ? '' : 'Paste your API key first.';
  if (key) { settings.setToken(key); ui.tokenDraft = ''; }
  render();
}

function tokenScreen() {
  return `${header('API token', { back: '#/settings' })}<div class="narrow stack">${tokenSection()}</div>`;
}

/** People without any key of their own use the shared one, when the admin turned it on. */
const usesFree = () => freeAI.free.enabled && !settings.hasAnyToken();

function freeSection() {
  const { left, limit } = freeAI.free;
  return `<section class="card stack">
    <div class="row-between"><h2 class="title">Free AI</h2><span class="badge ok">${icon(I.check, 14)} Included</span></div>
    <p>${left ? `${left} of ${limit} free ${limit === 1 ? 'photo' : 'photos'} left today.` : 'No free photos left today. Try again tomorrow, or use your own API key.'}</p>
    <p class="muted small">The free model may keep your photos for training, so avoid private documents. <a class="text-link" href="#/token">Use my own API key</a></p>
  </section>`;
}

function ai() {
  const ready = ui.aiFile && !ui.aiLoading && (usesFree() ? freeAI.free.left > 0 : settings.token());
  return `${header('Create with AI')}
  <div class="narrow stack">
    <p class="muted intro">Upload a photo and the AI creates the cards with formatting, categories, labels and date.</p>
    ${usesFree() ? freeSection() : tokenSection()}
    <section class="card stack">
      <h2 class="title">Photo</h2>
      <label class="drop">
        <input type="file" accept="image/*" id="photo-input" class="visually-hidden">
        ${ui.aiPreview ? `<img src="${ui.aiPreview}" alt="Selected photo">` : `<span class="drop-empty">${icon(I.photo, 28)}<span>Book page, notes or sign</span></span>`}
      </label>
      <label class="btn tint">
        <input type="file" accept="image/*" capture="environment" id="camera-input" class="visually-hidden">
        ${icon(I.camera, 20)} Take photo
      </label>
    </section>
    <section class="card">
      ${toggle('auto-meta', 'Automatic categories and labels', pref.autoMeta)}
      ${toggle('highlight', 'Highlight key words with formatting', pref.highlight)}
      ${toggle('record-date', 'Record creation date', true, '', true)}
    </section>
    ${ui.aiError ? `<p class="error" role="alert">${esc(ui.aiError)}</p>` : ''}
    <button class="btn primary large" data-act="generate" ${ready ? '' : 'disabled'}>
      ${ui.aiLoading ? '<span class="spinner" aria-hidden="true"></span> Generating…' : `${icon(I.sparkles, 20)} Generate cards`}
    </button>
  </div>`;
}

function review() {
  if (!ui.drafts.length) return `${header('Review cards', { back: '#/ai' })}<p class="empty">Nothing to review.</p>`;
  const n = ui.drafts.filter((d) => d.include).length;
  return `${header('Review cards', { back: '#/ai' })}
  <div class="narrow stack">
    <div><h2 class="title big">${ui.drafts.length} cards</h2><p class="muted small">Review, edit or remove before saving.</p></div>
    ${ui.drafts.map((d, i) => `
      <section class="card draft${d.include ? '' : ' excluded'}">
        <div class="stack tight">
          <span class="ai-tag">${icon(I.sparkles, 14)} Suggested by AI</span>
          <div class="sentence">${sentenceHTML(splitWords(d.german), emphasisStyles(d.emphasized), false)}</div>
          <div class="translation">${esc(d.translation)}</div>
          <div class="flow">${d.category ? chip(d.category, 'category') : ''}${d.labels.map((l) => chip(l)).join('')}<span class="date">Today</span></div>
        </div>
        <input type="checkbox" role="switch" data-draft="${i}" ${d.include ? 'checked' : ''} aria-label="Save this card">
      </section>`).join('')}
  </div>
  <div class="bottom-actions">
    <button class="btn outline" data-act="discard">Discard</button>
    <button class="btn primary grow" data-act="save-drafts" ${n ? '' : 'disabled'}>Save ${n} ${n === 1 ? 'card' : 'cards'}</button>
  </div>`;
}

function setPhoto(file) {
  if (!file) return;
  if (ui.aiPreview) URL.revokeObjectURL(ui.aiPreview);
  ui.aiFile = file;
  ui.aiPreview = URL.createObjectURL(file);
  ui.aiError = '';
  render();
}

async function runGenerate() {
  ui.aiLoading = true;
  ui.aiError = '';
  render();
  try {
    const options = { autoMeta: pref.autoMeta, highlight: pref.highlight };
    const cards = usesFree() ? await freeAI.generateFree(await prepareImage(ui.aiFile), options) : await generate(ui.aiFile, options);
    ui.drafts = cards.map((c) => ({ ...c, include: true }));
    ui.aiLoading = false;
    go('#/review');
  } catch (e) {
    ui.aiError = e.message;
    ui.aiLoading = false;
    render();
  }
}

function saveDrafts() {
  for (const d of ui.drafts.filter((x) => x.include)) {
    store.addCard({
      german: d.german, translation: d.translation, styles: emphasisStyles(d.emphasized),
      categories: d.category ? [store.categoryNamed(d.category).id] : [],
      labels: d.labels.map((l) => store.labelNamed(l).id),
    });
  }
  store.save();
  ui.drafts = [];
  ui.aiFile = null;
  ui.aiPreview = null;
  go('#/library');
}

// MARK: Categories and labels

function labels() {
  const cats = [...db.categories].sort(store.byName);
  const labs = [...db.labels].sort(store.byName);
  return `${header('Categories & labels')}
  <div class="narrow stack">
    <section>
      <h2 class="section">Categories</h2>
      <div class="list">
        ${cats.map((c) => `
          <div class="list-row">
            <span class="dot" style="background:#${c.colorHex}"></span>
            <span class="grow name">${esc(c.name)}</span>
            <span class="muted small">${store.countIn('categories', c.id)}</span>
            <button class="icon-btn" data-act="rename-cat" data-id="${c.id}" aria-label="Edit category ${esc(c.name)}">${icon(I.pencil, 20)}</button>
          </div>`).join('')}
        <form class="list-row" data-form="add-cat">
          <input class="bare grow" name="name" placeholder="New category" aria-label="New category" autocomplete="off">
          <button class="link-btn">Add</button>
        </form>
      </div>
    </section>
    <section>
      <h2 class="section">Labels</h2>
      <div class="list">
        <div class="flow label-chips">${labs.map((l) => `
          <span class="chip label removable">
            <button class="chip-name" data-act="rename-label" data-id="${l.id}" aria-label="Rename label ${esc(l.name)}">${esc(l.name)}</button>
            ${removeBtn('delete-label', l.id, l.name)}
          </span>`).join('') || '<span class="muted small">No labels yet.</span>'}</div>
        <form class="list-row" data-form="add-label">
          <input class="bare grow" name="name" placeholder="New label" aria-label="New label" autocomplete="off">
          <button class="link-btn">Add</button>
        </form>
      </div>
      <p class="footnote">A card can have several categories and several labels. Tap a label to rename it.</p>
    </section>
  </div>`;
}

/**
 * An iOS-style alert. Resolves with { action, text }; action is 'cancel' when it is dismissed.
 * `buttons`: [{ action, label, style }], style '' | 'strong' | 'danger'.
 */
function ask({ title, message = '', input = null, buttons }) {
  const box = document.getElementById('alert');
  box.innerHTML = `<form method="dialog">
    <h2 id="alert-title">${esc(title)}</h2>
    ${message ? `<p>${esc(message)}</p>` : ''}
    ${input != null ? `<input class="field" name="text" value="${esc(input)}" aria-label="Name" autocomplete="off">` : ''}
    <div class="alert-actions${buttons.length > 1 ? ' two' : ''}">
      ${buttons.map((b) => `<button value="${b.action}" class="${b.style || ''}">${esc(b.label)}</button>`).join('')}
      <button value="cancel" formnovalidate>Cancel</button>
    </div></form>`;
  box.returnValue = 'cancel';
  box.showModal();
  box.querySelector('input')?.select();
  return new Promise((resolve) => {
    box.addEventListener('close', () => {
      resolve({ action: box.returnValue || 'cancel', text: box.querySelector('input')?.value.trim() ?? '' });
    }, { once: true });
  });
}

const confirmDelete = async (title, message = '', label = 'Delete') =>
  (await ask({ title, message, buttons: [{ action: 'ok', label, style: 'danger' }] })).action === 'ok';

async function editMeta(item, kind) {
  const buttons = [{ action: 'save', label: 'Save', style: 'strong' }];
  if (kind === 'category') buttons.push({ action: 'delete', label: 'Delete', style: 'danger' });
  const { action, text } = await ask({ title: `Rename ${kind}`, input: item.name, buttons });
  if (action === 'delete') {
    if (await confirmDelete(`Delete “${item.name}”?`, 'Cards keep their other categories.')) { store.deleteCategory(item.id); persist(); }
    return;
  }
  if (action !== 'save' || !text || text === item.name) return;
  const list = kind === 'category' ? db.categories : db.labels;
  if (list.some((x) => x !== item && x.name.toLowerCase() === text.toLowerCase())) {
    await ask({ title: 'Name already used', message: `A ${kind} called “${text}” already exists.`, buttons: [] });
    return;
  }
  item.name = text;
  persist();
}

// MARK: Settings

function settingsView() {
  const initials = pref.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
  const sample = splitWords('Ich habe gestern einen langen Brief geschrieben.');
  return `${header('Settings', { inline: true, actions: '<a class="pill-btn glass" href="#/library">Done</a>' })}
  <div class="narrow stack">
    <section>
      <h2 class="section">Profile</h2>
      <div class="list padded profile">
        <span class="avatar" id="avatar">${esc(initials)}</span>
        <div class="grow"><input id="name" class="bare title" placeholder="Your name" value="${esc(pref.name)}" aria-label="Your name" autocomplete="name">
        <p class="muted small">Learning German</p></div>
      </div>
    </section>
    <section>
      <h2 class="section">Account</h2>
      <div class="list">
        <a class="list-row tall" href="#/account"><span class="grow"><span class="ellipsis">${esc(ui.session?.user?.email ?? '')}</span>
          <span class="hint" data-sync>${esc(syncText())}</span></span><span class="chevron">${icon(I.chevron, 16)}</span></a>
        <button class="list-row action danger" data-act="sign-out">Log out</button>
      </div>
    </section>
    <section>
      <h2 class="section">Appearance</h2>
      <div class="list padded"><div class="segmented" role="radiogroup" aria-label="Dark mode">
        ${['light', 'dark', 'system'].map((v) => `<button role="radio" aria-checked="${pref.appearance === v}" class="${pref.appearance === v ? 'on' : ''}" data-act="appearance" data-v="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}
      </div></div>
    </section>
    <section>
      <h2 class="section">Reading</h2>
      <div class="list divided">
        ${toggle('bionic', 'Bionic reading', pref.bionic, 'Bolds the start of each word')}
        <div class="sentence" id="bionic-sample">${sentenceHTML(sample, {})}</div>
      </div>
    </section>
    <section>
      <h2 class="section">AI</h2>
      <div class="list">
        <a class="list-row" href="#/token"><span class="grow">API token</span>${settings.token() ? '<span class="connected">Connected</span>' : ''}<span class="chevron">${icon(I.chevron, 16)}</span></a>
        <label class="list-row"><span class="grow">Provider</span>
          <span class="picker"><select id="provider" aria-label="Provider">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}" ${k === settings.provider ? 'selected' : ''}>${v}</option>`).join('')}</select>${icon(I.updown, 16)}</span></label>
      </div>
    </section>
    <section>
      <h2 class="section">Learning</h2>
      <div class="list"><div class="list-row"><span class="grow">Learning language</span><span class="muted">German</span></div></div>
    </section>
    ${freeAI.free.admin ? `<section>
      <h2 class="section">Admin</h2>
      <div class="list"><a class="list-row" href="#/admin"><span class="grow">Dashboard</span><span class="chevron">${icon(I.chevron, 16)}</span></a></div>
    </section>` : ''}
    <section>
      <h2 class="section">Data</h2>
      <div class="list">
        <button class="list-row action" data-act="export">${icon(I.download, 22)} Export cards</button>
        <label class="list-row action">${icon(I.upload, 22)} Import cards<input type="file" accept="application/json,.json" id="import-input" class="visually-hidden"></label>
      </div>
      <p class="footnote">${ui.importMessage ? esc(ui.importMessage) : 'Cards are saved to your account and work offline. Files exported from the iOS app can be imported here.'}</p>
    </section>
    <section>
      <h2 class="section">About</h2>
      <div class="list"><div class="list-row"><span class="grow">Version</span><span class="muted">1.0 (web)</span></div></div>
    </section>
  </div>`;
}

function account() {
  const failed = store.sync.status === 'error';
  return `${header('Account', { back: '#/settings' })}
  <div class="narrow stack">
    <section>
      <div class="list">
        <div class="list-row tall"><span class="grow"><span class="hint">Signed in as</span><span class="name ellipsis">${esc(ui.session?.user?.email ?? '')}</span></span></div>
        <div class="list-row"><span class="grow">Sync</span><span class="muted" data-sync role="status">${esc(syncText())}</span></div>
        <button class="list-row action" data-act="sync-now">Sync now</button>
      </div>
      <p class="footnote error" data-sync-error>${failed ? esc(store.sync.error) : ''}</p>
    </section>
    <section>
      <div class="list"><button class="list-row action danger" data-act="sign-out">Log out</button></div>
      <p class="footnote">Your cards stay in your account.</p>
    </section>
  </div>`;
}

// MARK: Admin dashboard (the server checks the role on every call; hiding it here is only cosmetic)

function admin() {
  const head = header('Dashboard', { back: '#/settings' });
  if (!freeAI.free.admin) return `${head}<p class="empty">This page is only for admins.</p>`;
  const a = ui.admin;
  if (!a) return `${head}${ui.adminError ? `<p class="error" role="alert">${esc(ui.adminError)}</p>` : '<p class="empty">Loading…</p>'}`;
  const stat = (value, label) => `<div class="card stat"><strong>${value}</strong><span class="muted small">${label}</span></div>`;
  return `${head}
  <div class="narrow stack">
    <div class="stats">
      ${stat(a.users, a.users === 1 ? 'user' : 'users')}${stat(a.cards, a.cards === 1 ? 'card' : 'cards')}
      ${stat(`${a.today} / ${a.total_limit}`, 'free photos today')}${stat(a.week, 'free photos in 7 days')}
    </div>
    <form class="stack" data-form="admin" novalidate>
      <section>
        <h2 class="section">Free AI for users without a key</h2>
        <div class="list divided">
          ${toggle('admin-enabled', 'Free AI', a.enabled, a.key_hint ? 'New users can create cards without an API key' : 'Add a key first')}
        </div>
      </section>
      <section class="card stack">
        <div class="row-between"><h2 class="title">OpenRouter key</h2>
          ${a.key_hint ? `<span class="badge ok">${icon(I.check, 14)} Ends in ${esc(a.key_hint)}</span>` : ''}</div>
        <input class="field" type="password" name="key" placeholder="${a.key_hint ? 'Paste a new key to replace it' : 'sk-or-v1-…'}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="OpenRouter key">
        <p class="muted small">Stored on the server. Nobody can read it here again, not even you.</p>
        <button type="button" class="btn primary" data-act="admin-connect" ${ui.adminBusy ? 'disabled' : ''}>${a.key_hint ? 'Replace key' : 'Connect'}</button>
        ${a.key_hint ? '<button type="button" class="btn danger-text" data-act="admin-remove-key">Remove key</button>' : ''}
      </section>
      <section class="card stack">
        <label class="section" for="admin-model">Model (must end in :free)</label>
        <input id="admin-model" class="field" name="model" value="${esc(a.model)}" autocapitalize="off" spellcheck="false">
        <label class="section" for="admin-daily">Photos per person and day</label>
        <input id="admin-daily" class="field" name="daily" type="number" inputmode="numeric" min="1" max="1000" value="${a.daily_limit}">
        <label class="section" for="admin-total">Photos for everyone per day</label>
        <input id="admin-total" class="field" name="total" type="number" inputmode="numeric" min="1" max="1000" value="${a.total_limit}">
        <p class="muted small">OpenRouter allows 50 free requests a day per account, shared by everyone. Days start at midnight UTC.</p>
      </section>
      ${ui.adminError ? `<p class="error" role="alert">${esc(ui.adminError)}</p>` : ''}
      ${ui.adminInfo ? `<p class="notice" role="status">${esc(ui.adminInfo)}</p>` : ''}
      <button class="btn primary large" ${ui.adminBusy ? 'disabled' : ''}>Save</button>
    </form>
  </div>`;
}

/** Runs an admin call and shows its result. */
async function runAdmin(work, info = '') {
  ui.adminBusy = true;
  ui.adminError = '';
  ui.adminInfo = '';
  try {
    ui.admin = await work();
    ui.adminInfo = info;
    await freeAI.loadFree();
  } catch (e) {
    ui.adminError = e.message;
  }
  ui.adminBusy = false;
  if (route().name === 'admin') render();
}

function submitAdmin(form) {
  const f = form.elements;
  const key = f.key.value.trim();
  const values = {
    key, model: f.model.value.trim(), dailyLimit: Number(f.daily.value), totalLimit: Number(f.total.value),
    enabled: document.getElementById('admin-enabled').checked,
  };
  if (values.enabled && !key && !ui.admin.key_hint) { ui.adminError = 'Add an OpenRouter key before turning free AI on.'; render(); return; }
  runAdmin(() => freeAI.saveAdmin(values), 'Saved.');
}

const openAdmin = () => { if (route().name === 'admin' && freeAI.free.admin) runAdmin(freeAI.loadAdmin); };

function exportCards() {
  const blob = new Blob([store.exportJSON()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kartei-cards-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// MARK: Events

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const { act, id } = el.dataset;
  const e = ui.editor;
  switch (act) {
    case 'filter': ui.filter = id || null; render(); break;
    case 'toggle-translation': ui.showTranslation = !ui.showTranslation; render(); break;
    case 'delete-card':
      confirmDelete('Delete this card?').then((ok) => { if (ok) { store.deleteCard(id); store.save(); go('#/library'); } });
      break;

    case 'select-word': e.selected = Number(el.dataset.i); refreshEditorParts(); break;
    case 'fmt': {
      const st = { ...(e.styles[e.selected] || {}) };
      st[el.dataset.k] = !st[el.dataset.k];
      e.styles[e.selected] = st;
      refreshEditorParts();
      break;
    }
    case 'color': {
      const st = { ...(e.styles[e.selected] || {}) };
      if (el.dataset.hex === WORD_COLORS[0].hex) delete st.colorHex; else st.colorHex = el.dataset.hex;
      e.styles[e.selected] = st;
      refreshEditorParts();
      break;
    }
    case 'clear-format': delete e.styles[e.selected]; refreshEditorParts(); break;
    case 'toggle-add': e.adding = e.adding === el.dataset.field ? null : el.dataset.field; render(); document.getElementById(`new-${e.adding}`)?.focus(); break;
    case 'add-existing': e[el.dataset.field].push(id); render(); break;
    case 'add-new': addNewMeta(el.dataset.field); break;
    case 'remove-meta': e[el.dataset.field] = e[el.dataset.field].filter((x) => x !== id); render(); break;
    case 'save-card': saveEditor(); break;

    case 'clear-search': ui.query = ''; render(); document.getElementById('q').focus(); break;
    case 'scope': ui.scope = el.dataset.s; render(); break;

    case 'generate': runGenerate(); break;
    case 'discard': ui.drafts = []; go('#/ai'); break;
    case 'save-drafts': saveDrafts(); break;

    case 'rename-cat': editMeta(store.category(id), 'category'); break;
    case 'rename-label': editMeta(store.label(id), 'label'); break;
    case 'delete-label':
      confirmDelete(`Delete “${store.label(id).name}”?`).then((ok) => { if (ok) { store.deleteLabel(id); persist(); } });
      break;

    case 'appearance': pref.appearance = el.dataset.v; applyTheme(); render(); break;
    case 'export': exportCards(); break;
    case 'admin-connect': {
      const form = el.closest('form');
      if (form.elements.key.value.trim()) form.requestSubmit();
      else { ui.adminError = 'Paste the OpenRouter key first.'; render(); }
      break;
    }
    case 'admin-remove-key':
      confirmDelete('Remove the key?', 'Free AI stops for everyone.', 'Remove').then((ok) => { if (ok) runAdmin(freeAI.removeKey, 'Key removed.'); });
      break;
    case 'disconnect':
      confirmDelete('Disconnect?', 'The key is removed from this browser.', 'Disconnect').then((ok) => { if (ok) { settings.setToken(''); render(); } });
      break;
    case 'sync-now': store.refresh().then(render); break;
    case 'sign-out':
      confirmDelete('Log out?', 'Your cards stay in your account.', 'Log out').then((ok) => { if (ok) auth.signOut(); });
      break;
    case 'auth-mode': ui.authMode = el.dataset.mode; ui.authError = ''; ui.authInfo = ''; render(); document.getElementById('auth-email')?.focus(); break;
    default: break;
  }
});

function addNewMeta(field) {
  const input = document.getElementById(`new-${field}`);
  const name = input?.value.trim();
  if (!name) return;
  const item = field === 'categories' ? store.categoryNamed(name) : store.labelNamed(name);
  store.save();
  if (!ui.editor[field].includes(item.id)) ui.editor[field].push(item.id);
  ui.editor.adding = null;
  render();
}

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.id?.startsWith('new-')) {
    ev.preventDefault();
    addNewMeta(ev.target.id.slice(4));
  }
});

document.addEventListener('submit', (ev) => {
  const form = ev.target.closest('[data-form]');
  if (!form) return;
  ev.preventDefault();
  if (form.dataset.form === 'auth') { if (!ui.authBusy) submitAuth(form); return; }
  if (form.dataset.form === 'admin') { if (!ui.adminBusy) submitAdmin(form); return; }
  if (form.dataset.form === 'token') { connectToken(form); return; }
  const name = form.elements.name.value.trim();
  if (!name) return;
  if (form.dataset.form === 'add-cat') store.categoryNamed(name); else store.labelNamed(name);
  persist();
  document.querySelector(`[data-form="${form.dataset.form}"] input`)?.focus();
});

let nameTimer;
document.addEventListener('input', (ev) => {
  const t = ev.target;
  switch (t.id) {
    case 'german': {
      const e = ui.editor;
      e.german = t.value;
      const n = splitWords(e.german).length;
      for (const k of Object.keys(e.styles)) if (Number(k) >= n) delete e.styles[k];
      if (e.selected != null && e.selected >= n) e.selected = null;
      refreshEditorParts();
      break;
    }
    case 'translation': ui.editor.translation = t.value; break;
    case 'q': ui.query = t.value; document.getElementById('clear-search').hidden = !t.value; document.getElementById('results').innerHTML = resultsHTML(); break;
    case 'token': ui.tokenDraft = t.value; break; // saved by Connect
    case 'ai-model': settings.setModel(t.value); break;
    case 'name': {
      pref.name = t.value;
      const initials = t.value.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
      document.getElementById('avatar').textContent = initials || '?';
      clearTimeout(nameTimer);
      nameTimer = setTimeout(() => auth.saveName(t.value.trim()).catch(() => {}), 800);
      break;
    }
    default: break;
  }
});

document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.dataset.draft != null) { ui.drafts[Number(t.dataset.draft)].include = t.checked; render(); return; }
  switch (t.id) {
    case 'provider': settings.provider = t.value; ui.tokenDraft = ''; ui.tokenError = ''; render(); break;
    case 'photo-input': case 'camera-input': setPhoto(t.files[0]); break;
    case 'auto-meta': pref.autoMeta = t.checked; break;
    case 'highlight': pref.highlight = t.checked; break;
    case 'bionic':
      pref.bionic = t.checked;
      document.getElementById('bionic-sample').innerHTML = sentenceHTML(splitWords('Ich habe gestern einen langen Brief geschrieben.'), {});
      break;
    case 'import-input': {
      const file = t.files[0];
      if (!file) return;
      try {
        const n = store.importJSON(await file.text());
        store.save();
        ui.importMessage = `Imported ${n} ${n === 1 ? 'card' : 'cards'}.`;
      } catch (e) {
        ui.importMessage = `Import failed: ${e.message}`;
      }
      render();
      break;
    }
    default: break;
  }
});

window.addEventListener('hashchange', () => {
  const { name } = route();
  if (name !== 'edit' && name !== 'new') ui.editor = null;
  if (name !== 'card') ui.showTranslation = false;
  if (name !== 'admin') { ui.admin = null; ui.adminError = ''; ui.adminInfo = ''; }
  render();
  view.scrollTop = 0;
  window.scrollTo(0, 0);
  openAdmin();
});

systemDark.addEventListener('change', () => { applyTheme(); render(); });

// MARK: Start

store.onSyncChange(() => {
  document.querySelectorAll('[data-sync]').forEach((el) => { el.textContent = syncText(); });
  const error = document.querySelector('[data-sync-error]');
  if (error) error.textContent = store.sync.status === 'error' ? store.sync.error : '';
});

const editing = () => ['edit', 'new'].includes(route().name);

let opening = null;
async function startSession(session) {
  const userChanged = session?.user?.id !== ui.session?.user?.id;
  ui.session = session;
  if (!session) {
    store.close();
    freeAI.resetFree();
    ui.tokenDraft = '';
    ui.admin = null;
    ui.editor = null;
    ui.drafts = [];
    render();
    return;
  }
  if (!userChanged) return;
  const name = session.user.user_metadata?.name;
  if (name) pref.name = name;
  ui.booting = true;
  render();
  opening = store.open(auth.client, session.user.id);
  await Promise.all([opening, freeAI.loadFree()]);
  opening = null;
  ui.booting = false;
  ui.authError = '';
  ui.authInfo = '';
  render();
  openAdmin();
}

// Pick up edits made on other devices when the app comes back to the front.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !ui.session || ui.recovery) return;
  await store.refresh();
  if (!editing()) render();
});
window.addEventListener('online', () => { if (ui.session) store.syncNow(); });

async function start() {
  applyTheme();
  if (!location.hash || location.hash.startsWith('#access_token')) history.replaceState(null, '', `${location.pathname}#/library`);
  if (!auth.configured) { ui.booting = false; render(); return; }
  render();
  auth.client.auth.onAuthStateChange((event, session) => {
    // Supabase must not be called from inside this callback, so react on the next tick.
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') ui.recovery = true;
      startSession(session);
      if (event === 'PASSWORD_RECOVERY') render();
    }, 0);
  });
  const { data } = await auth.client.auth.getSession();
  // Drop ?code= from confirmation and reset links once Supabase has used it.
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  if (data.session) await startSession(data.session);
  if (opening) await opening;
  ui.booting = false;
  render();
}

start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
