# Kartei (web)

German flashcards as a web app you can add to your iPhone home screen. Mobile first, with a sidebar layout on desktop. Port of the native SwiftUI app.

**Live:** https://chevimo77-maker.github.io/FlashKards/

## Features

- Library with category filter, cards sorted by creation date
- Per-word formatting (bold, italic, underline, six colors) and bionic reading
- Search by sentence, translation, category or label
- Categories and labels (several per card)
- Create with AI: photo (camera or library) to cards, with Anthropic, OpenAI or OpenRouter (free open models such as Gemma 4)
- Accounts (email and password) with Supabase; cards sync between devices
- Light, dark or system appearance
- Works offline once loaded (service worker)
- Export and import as JSON, compatible with the iOS app's export

## Install on iPhone

1. Open the live URL in **Safari**.
2. Share button, then **Add to Home Screen**.
3. Open Kartei from the home screen icon. It runs full screen and never expires.

## Accounts and data

- Sign in with email and password (Supabase Auth). Cards, categories and labels are stored in Supabase and synced to every device you sign in on.
- Each device keeps a local copy, so the app works offline; changes sync when you are back online.
- Row level security (`supabase/schema.sql`) limits every user to their own rows. `js/config.js` holds the project URL and the publishable key, which are meant to be public.
- The AI token is not synced: it is stored only in that browser and sent only to the chosen provider.

### Supabase setup

1. Create a project, then run `supabase/schema.sql` in the SQL Editor.
2. Authentication > URL Configuration: Site URL `https://chevimo77-maker.github.io/FlashKards/`, plus `http://localhost:8080/**` as a redirect URL.
3. Put the Project URL and publishable key in `js/config.js`.

### Free AI and admin dashboard (optional)

People without their own API key can create cards with a shared OpenRouter key. The key stays on the server.

1. Run `supabase/admin.sql` in the SQL Editor, then the `insert into private.admins` statement from its header with your email.
2. Edge Functions > Deploy a new function > Via Editor: name it `free-ai` and paste `supabase/functions/free-ai/index.ts`.
3. In the app, open Settings > Dashboard, paste the key, turn Free AI on and save.

## Development

No build step and no dependencies: plain HTML, CSS and JavaScript modules.

```bash
npm run serve   # http://localhost:8080
npm test        # unit tests (Node 20+)
```

- `js/logic.js`: pure functions (bionic split, styles, AI parsing, search). Unit tested in `tests/`.
- `js/store.js`: cards, categories and labels; local cache and Supabase sync (unit tested with a fake client); export and import.
- `js/auth.js`: sign in, sign up, password reset.
- `vendor/`: supabase-js, served from the repo so the app works offline.
- `js/ai.js`: Anthropic Messages API and OpenAI Chat Completions (also for OpenRouter), called from the browser.
- `js/free.js`: the shared AI key's client side and the admin calls.
- `js/app.js`: hash router and screens.
- `sw.js`: offline cache. Bump `VERSION` when you change a shell file.
- `tools/make_icons.py`: regenerates the PNG icons (web and iOS) from `icons/logo.svg`.
