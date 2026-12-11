# AGENTS.md

Guidance for coding agents working in this repository.

## What this is

Ostrich Blur is a single static page. The user pastes text, and the page shows the same text with sensitive values replaced by placeholders such as `[EMAIL_1]`. An ostrich puts its head in the sand while something is masked.

It is published with GitHub Pages from the root of the `main` branch at <https://dongss.github.io/ostrich-blur/>. There is no backend, no build step and no `package.json`.

## Files

```
index.html            page structure and the default (English) strings
style.css             styles
i18n.js               interface strings for every language
mask.js               detection rules and masking; pure functions, no DOM
app.js                the page: rendering, buttons, language menu
tests/mask.test.js    tests for mask.js
favicon.svg           icon
fonts/                subset LXGW WenKai (two weights) and its license, OFL.txt
tools/subset_font.py  rebuilds the font subset
.nojekyll             tells GitHub Pages to publish the files as they are
```

## Rules that must keep holding

People paste secrets into this page. Do not weaken any of these.

- No network. Do not add `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, analytics, CDN links, web fonts or any third-party resource.
- No storage. Do not add `localStorage`, `sessionStorage`, `IndexedDB`, cookies or a service worker. The language choice and the options are deliberately not saved.
- Keep the Content Security Policy in `index.html` as strict as it is (`default-src 'none'`, `connect-src 'none'`). Because of `style-src 'self'`, inline `<style>` blocks and `style=""` attributes do not work. Use classes, or set styles from JavaScript through `element.style`.
- Build the result with `textContent` and text nodes. Never put pasted text into `innerHTML`.
- The text is cleared on `pagehide`, and again on `pageshow` if the browser restored it.
- Keep `autocomplete`, `autocorrect`, `autocapitalize` and `spellcheck` turned off on the textarea.
- Keep every asset path relative. The site is served from a subpath.
- Keep the note that says automatic detection misses things. The page must not suggest that the result is guaranteed to be clean.

## Detection rules

- All rules are in the `RULES` list in `mask.js`. They run in order, and an earlier rule wins when two matches overlap.
- Avoid regular-expression lookbehind, so that older Safari can still parse the file. Use the `(lead)(value)` shape with `lead: true` instead.
- Prefer a missed match to a wrong one for loose patterns such as long numbers. Add a `test` function (checksum, length) where one exists.
- Placeholders stay in English in every language, because the masked text is usually pasted somewhere else.
- Every sample value in the tests and in the built-in example is made up. Assemble token-like samples from pieces at run time, so that secret scanners do not flag the repository. Never commit a real key, address or phone number as a sample.
- After changing a rule, add a test for it and run the tests.

## Interface text

- All strings live in `i18n.js`. `index.html` repeats the English ones. That is what link previews, search engines and browsers without JavaScript see; the script then switches to the browser's language. Change both together.
- Every language block must have exactly the same keys as `en`.
- Tone: plain and functional. Say what a control does or what state the page is in. Do not personify the ostrich, and do not add jokes, slogans or clever asides.
- In Latin-script languages use the straight apostrophe `'`. The curly one is full-width in this font.
- The language menu is a custom listbox (a button plus `role="listbox"`), not a native `<select>`, so it always opens below the button in the same order on every platform. Keep it usable from the keyboard.
- The menu lists languages in the order of the blocks in `i18n.js`: English first, then Latin-script languages alphabetically by their own name, then other scripts.
- To add a language, copy an existing block and use the lowercase primary language subtag as its key. It appears in the menu automatically. Browser language detection is `detectLang` in `app.js`; Chinese variants are handled there as a special case.
- Translations other than Simplified Chinese and English were machine-made and have not been reviewed by native speakers.

## Font subset

`fonts/` holds only the glyphs the interface uses. After changing any string in `index.html` or `i18n.js`, rebuild it:

```bash
npm install --no-save @fontsource/lxgw-wenkai
pip install fonttools brotli
python3 tools/subset_font.py
```

The script prints the characters the source font lacks, if any. Characters outside the subset fall back to a system font, so a stale subset degrades the look but breaks nothing. Pasted text and the masked result always use the system monospace font.

## Checking a change

```bash
node tests/mask.test.js
node --check app.js && node --check i18n.js && node --check mask.js
python3 -m http.server 8000   # then open http://localhost:8000
```

Then check by hand:

- load the example and compare the two panes;
- switch each type off and on;
- select text in the left pane and mask it by hand, then click a placeholder to show the original again;
- the copy button, the clear button and the undo button;
- each language in the menu, at a desktop width and at about 360 px;
- the console shows no errors, and the Network panel shows no requests while typing.

## Commits

- Commit and push only when asked.
- Never commit local file paths, user or host names, email addresses, keys or tokens. Do not mention the local setup in any committed file.
- The project is MIT licensed (`LICENSE`). `fonts/OFL.txt` must stay next to the font files.
