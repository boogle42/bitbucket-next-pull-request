# Bitbucket Next Pull Request

A lightweight browser extension for Chrome and Firefox (plus other Chromium browsers) that adds a **Next PR →** button to Bitbucket Cloud pull request pages so you can jump straight to the next pull request awaiting your review.

**Install:** [Chrome Web Store](https://chromewebstore.google.com/detail/mbkgoeikbphhncggamjlgklgjnekgalj) · [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/bitbucket-next-pull-request/)

## What It Does

- **Top nav button across Bitbucket workspace pages:** Injects a button next to Bitbucket's **Create** button on the workspace overview/home page, repositories, PR lists, and PR detail pages showing the current state of your review queue:
  - `Next PR…` (gray) — fetching your review queue
  - `Next PR → (N)` (blue) — `N` pull requests awaiting your review; click to advance **round-robin** to the next one in order (wrapping around at the end so skipping a PR keeps moving forward instead of bouncing back)
  - `✓ All clear` (green, disabled) — no open, non-draft PRs waiting for your approval
  - `Next PR ⚠` (red) — internal API request failed; clicking falls back to loading the Bitbucket overview page and selecting the first reviewable PR
- **API-first with fallback:** Queries Bitbucket's same-origin internal `overview-view-state` endpoint using your existing session cookies and CSRF token, filtering out drafts, closed PRs, and PRs you've already approved or requested changes on. If the endpoint fails, it falls back to scraping the overview dashboard.
- **Toolbar popup:** Includes a popup button (**Next PR**) that triggers the same navigation from any Bitbucket tab, or opens Bitbucket if you're elsewhere.
- **Localized (i18n):** Translated in English (`en`), French (`fr`), Spanish (`es`), German (`de`), Brazilian Portuguese (`pt_BR`), Japanese (`ja`), and Simplified Chinese (`zh_CN`).

## Development

```sh
npm test          # manifest and i18n unit tests
npm run build     # assembles dist/chrome/ and dist/firefox/
npm run package   # zips builds into store/out/
```

- **Chrome:** Load `dist/chrome/` at `chrome://extensions` with **Developer mode** on and **Load unpacked**. After code changes, run `npm run build:chrome` and click the reload icon on the extension card.
- **Firefox (142+):** Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on...**, and select `dist/firefox/manifest.json`. After code changes, run `npm run build:firefox` and click **Reload**.

`npm run icons` regenerates the PNG icons in `src/icons/` from `scripts/icon.svg` (needs `rsvg-convert`).

## Publishing

1. Bump `version` in `src/manifest.json` and `package.json`.
2. `npm run package` writes:
   - `store/out/bitbucket-next-pull-request-<version>-chrome.zip` (Chrome Web Store)
   - `store/out/bitbucket-next-pull-request-<version>-firefox.zip` (Firefox Add-ons / AMO)
   `npm run store:images` regenerates the listing images in `store/out/`; the listing text and reviewer notes are in `store/listing.md`.
3. Upload to the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole) or [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/).
   - **Chrome CLI (API v2):** `npm run cws:status`, `npm run cws:upload`, `npm run cws:publish` (uses `~/.sidehustle/google-chrome-web-store.json` and `CWS_EXTENSION_ID` once the initial draft item exists).
   - **Firefox CLI (AMO API v5):** `npm run amo:sync` syncs localized listing metadata and privacy policy from `src/_locales/`, `store/listing.md`, and `PRIVACY.md`; `npm run amo:publish` uploads and submits a new listed version (uses `~/.sidehustle/mozilla.credentials`).

## Permissions

- `activeTab` — used by the popup to check or navigate the active tab.
- `https://bitbucket.org/*` — used to inject the button and query Bitbucket's same-origin review queue endpoint.

## Privacy

See [PRIVACY.md](PRIVACY.md).

## Support

If Bitbucket Next Pull Request is useful to you, you can [buy me a donut](https://ko-fi.com/jamiegoodfellow). 🍩

## License

[MIT](LICENSE)

Not affiliated with or endorsed by Atlassian. Bitbucket is a trademark of Atlassian.
