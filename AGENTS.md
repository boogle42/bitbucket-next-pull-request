# AGENTS.md — Bitbucket Next Pull Request

Chrome and Firefox (Manifest V3) browser extension that adds a **Next PR →** button to Bitbucket Cloud workspace and pull request pages so reviewers can cycle round-robin through their review queue.

- **Repo:** `https://github.com/boogle42/bitbucket-next-pull-request` (public, MIT, default branch `main`)
- **Zero npm dependencies** (uses built-in Node 20+ APIs for build, packaging, tests, and store APIs)

## Structure

```text
src/
├── _locales/<locale>/messages.json   # 7 locales: en, fr, es, de, pt_BR, ja, zh_CN
├── icons/icon{16,32,48,128}.png      # Generated from scripts/icon.svg
├── manifest.json                     # Base MV3 manifest (transformed per target)
├── queue.js                          # Pure URL/workspace/round-robin queue helpers (IIFE)
├── action.js                         # Content script: button injection, API prefetch, SPA watch
├── buttons.html                      # Toolbar popup UI (includes localized Ko-fi footer)
└── popup.js                          # Toolbar popup script (localizes UI + triggers Next PR)
scripts/
├── build.mjs                         # Builds dist/chrome/ and dist/firefox/
├── package.mjs                       # Zips dist/<target>/ into store/out/
├── icons.mjs / icon.svg              # Generates PNG icons via rsvg-convert
├── store-images.sh                   # Headless Chrome screenshots & promo tile
├── cws.mjs                           # Chrome Web Store API v2 CLI
└── amo.mjs                           # Firefox Add-ons (AMO) API v5 sync & publish CLI
store/
├── demo.html                         # Self-contained mock scenes for screenshots
├── listing.md                        # Paste-ready store listing & privacy justifications
└── out/                              # Gitignored zips & rendered store images
test/
├── i18n.test.js                      # Locale parity, placeholders, length limits (45/12/132)
├── manifest.test.js                  # Version match, activeTab, Gecko settings
└── queue.test.js                     # Workspace detection, URL normalization, round-robin tests
```

## Key Invariants & Conventions

- **Classic content scripts (no bundler):** `src/queue.js` MUST stay a classic IIFE script assigning to `globalThis.BitbucketNextPRQueue` (no `import`/`export`), loaded before `action.js` in `src/manifest.json`.
- **Cross-browser MV3:** Use `const api = globalThis.browser ?? globalThis.chrome;` with Promise-based calls. `scripts/build.mjs` adds `browser_specific_settings.gecko` (`id: "bitbucket-next-pull-request@boogle42.github.io"`, `strict_min_version: "142.0"`, `data_collection_permissions: { required: ["none"] }`) for Firefox.
- **Minimal permissions:** Keep `activeTab` (not `tabs`) and `https://bitbucket.org/*`.
- **i18n:** Keep identical message keys across all 7 locales (`en`, `fr`, `es`, `de`, `pt_BR`, `ja`, `zh_CN`). Enforce `extName ≤ 45`, `extShortName ≤ 12`, and `extDescription ≤ 132`. In `scripts/amo.mjs`, map `es` → `es-ES` (plus `en` → `en-US`, `pt_BR` → `pt-BR`, `zh_CN` → `zh-CN`).
- **Clean extension error panel:** Use `console.info` (not `console.warn`/`console.error`) for handled fallbacks and abort/unload paths so `chrome://extensions` **Errors** stays clean. Always guard fetches with `AbortController` + unload checks.
- **Support link:** Keep the **"Buy me a donut 🍩"** link (`https://ko-fi.com/jamiegoodfellow`) in `src/buttons.html` (localized), `store/listing.md`, `README.md`, `.github/FUNDING.yml`, and `contributions_url` in `scripts/amo.mjs`.
- **Public repo hygiene:** Never commit company/work URLs, repo names, API tokens, captured Bitbucket HTML, `dist/`, or `store/out/`. Use generic placeholders (e.g., `acme-cloud`, `my-workspace/my-repo`).

## Development & Testing

```sh
npm test             # Run manifest, i18n, and queue unit tests (node --test)
npm run build        # Build dist/chrome/ and dist/firefox/
npm run package      # Build and zip both store packages into store/out/
npm run icons        # Regenerate src/icons/*.png from scripts/icon.svg (needs rsvg-convert)
npm run store:images # Regenerate store screenshots & promo tile (needs Google Chrome)
```

- **Chrome:** Load `dist/chrome/` at `chrome://extensions` (**Developer mode** → **Load unpacked**). After edits, run `npm run build:chrome` and click reload (`↻`).
- **Firefox (142+):** Load `dist/firefox/manifest.json` at `about:debugging#/runtime/this-firefox`.

## Releasing a New Version

Store IDs:
- **Chrome Web Store:** `mbkgoeikbphhncggamjlgklgjnekgalj` (credentials: `~/.sidehustle/google-chrome-web-store.json`)
- **Firefox AMO:** `bitbucket-next-pull-request@boogle42.github.io` (credentials: `~/.sidehustle/mozilla.credentials`)

Steps:
1. Bump `version` in **both** `package.json` and `src/manifest.json`.
2. Run `npm test` (checks version parity, manifests, i18n limits, and queue logic).
3. If UI/popup changed, run `npm run store:images` and visually inspect `store/out/*.png`.
4. Commit and push `main` (`Jamie Goodfellow <boogle42@gmail.com>`).
5. **Chrome:** Run `npm run cws:publish`, then `npm run cws:status` to confirm `PENDING_REVIEW`.
6. **Firefox:** Run `npm run amo:publish`. If listing copy, privacy policy, or screenshots changed, also run `npm run amo:sync` (pass `-- --replace-previews` to replace existing images).
7. Reload `dist/chrome/` in `chrome://extensions` to verify locally.

## Git Identity

Set repo-local identity before committing if global git config is a work email:

```sh
git config user.name "Jamie Goodfellow"
git config user.email "boogle42@gmail.com"
```
