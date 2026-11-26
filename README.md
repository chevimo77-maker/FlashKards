# Kartei (web)

German flashcards as a web app you can add to your iPhone home screen. Mobile first, with a sidebar layout on desktop. Port of the native SwiftUI app.

**Live:** https://chevimo77-maker.github.io/FlashKards/

## Features

- Library with category filter, cards sorted by creation date
- Per-word formatting (bold, italic, underline, six colors) and bionic reading
- Search by sentence, translation, category or label
- Categories and labels (several per card)
- Create with AI: photo (camera or library) to cards, with Anthropic or OpenAI
- Light, dark or system appearance
- Works offline once loaded (service worker)
- Export and import as JSON, compatible with the iOS app's export

## Install on iPhone

1. Open the live URL in **Safari**.
2. Share button, then **Add to Home Screen**.
3. Open Kartei from the home screen icon. It runs full screen and never expires.

## Data and privacy

- Cards are stored in the browser (`localStorage`) on each device. They do not sync between devices: use Export and Import to move them.
- The AI token is stored only in that browser and is sent only to the chosen provider (Anthropic or OpenAI). A web app has no Keychain, so anyone with access to the unlocked device and browser could read it. Use a key with a spending limit.
- Export your cards now and then as a backup.

## Development

No build step and no dependencies: plain HTML, CSS and JavaScript modules.

```bash
npm run serve   # http://localhost:8080
npm test        # unit tests (Node 20+)
```

- `js/logic.js`: pure functions (bionic split, styles, AI parsing, search). Unit tested in `tests/`.
- `js/store.js`: cards, categories and labels in localStorage; export and import.
- `js/ai.js`: Anthropic Messages API and OpenAI Chat Completions, called from the browser.
- `js/app.js`: hash router and screens.
- `sw.js`: offline cache. Bump `VERSION` when you change a shell file.
- `tools/make_icons.py`: regenerates the PNG icons.
