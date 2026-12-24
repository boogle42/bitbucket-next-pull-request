# Store listing

Paste-ready text for the extension store dashboards. Upload `store/out/bitbucket-next-pull-request-<version>-chrome.zip` or `-firefox.zip` from `npm run package`.

## Store listing tab

**Category:** Developer Tools

**Language:** English (localized in `en`, `fr`, `es`, `de`, `pt_BR`, `ja`, `zh_CN`)

**Summary** (from `src/_locales/en/messages.json`, max 132 characters):

> Adds a Next PR button to Bitbucket pull request pages to jump straight to the next PR awaiting your review.

**Description:**

```
Move through your Bitbucket Cloud pull request review queue without bouncing back to the dashboard after every PR.

Bitbucket Next Pull Request adds a compact Next PR button right next to Bitbucket's Create button on pull request pages so you can jump straight to the next open pull request waiting for your approval.

WHAT IT DOES
• Shows your remaining review count directly on the button: Next PR → (N).
• One click advances round-robin to the next open, non-draft pull request awaiting your review (most recently updated first, wrapping around at the end so skipped PRs don't repeat).
• Appears on the Bitbucket workspace overview/home page as well as pull request pages.
• Turns green (✓ All clear) when your review queue is empty.
• Uses Bitbucket's same-origin internal overview endpoint with automatic fallback to the overview dashboard if the endpoint is unavailable.
• Includes a toolbar popup with a Next PR button that works from any Bitbucket tab (or opens Bitbucket if you're elsewhere).
• Localized in English, French, Spanish, German, Brazilian Portuguese, Japanese, and Simplified Chinese.

PRIVATE BY DESIGN
The extension collects no data and makes no external network requests. It only talks to bitbucket.org using your existing browser session to check which pull requests are waiting for your review.

Open source: https://github.com/boogle42/bitbucket-next-pull-request

Find it useful? Buy me a donut: https://ko-fi.com/jamiegoodfellow

Not affiliated with or endorsed by Atlassian. Bitbucket is a trademark of Atlassian.
```

**Images:**

| Slot | File |
|---|---|
| Store icon (128×128) | `store/out/store-icon-128.png` |
| Screenshots (1280×800) | `store/out/1-next-pr-button.png`, `2-all-clear.png`, `3-toolbar-i18n.png` |
| Small promo tile (440×280) | `store/out/promo-tile-440x280.png` |

Regenerate all store images with `npm run store:images` (`scripts/store-images.sh`).

**Homepage URL:** https://github.com/boogle42/bitbucket-next-pull-request

**Support URL:** https://github.com/boogle42/bitbucket-next-pull-request/issues

## Privacy tab

**Single purpose:**

> Add a Next PR button to Bitbucket pull request pages so users can jump directly to the next pull request awaiting their review.

**Permission justifications:**

- **activeTab:** Used by the toolbar popup to check the active tab's URL and navigate it to the next PR (or open `https://bitbucket.org/` when clicked outside Bitbucket).
- **Host permissions** (`https://bitbucket.org/*`): Required to inject the Next PR button on Bitbucket pull request pages and query Bitbucket's same-origin `overview-view-state` endpoint for pull requests awaiting the user's review.

**Remote code:** No, I am not using remote code.

**Data usage:** Tick none of the data types. Certify all three statements:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://github.com/boogle42/bitbucket-next-pull-request/blob/main/PRIVACY.md

## Distribution tab

- **Payments:** Free.
- **Visibility:** Public, or Unlisted to share by link only.
- **Regions:** All regions.

## Firefox Add-ons (AMO)

- **Package:** `store/out/bitbucket-next-pull-request-<version>-firefox.zip` (built via `npm run package:firefox`).
- **Add-on ID:** `bitbucket-next-pull-request@boogle42.github.io` (set in `scripts/build.mjs`; permanent once first submitted to AMO).
- **Minimum Firefox version:** `142.0` (required for `data_collection_permissions` on Desktop and Android).
- **Category:** Web Development.
- **Listing text & images:** Reuse the Summary, Description, Homepage URL, Support URL, Privacy policy URL, and screenshots from above.
- **Data collection:** Declared in `manifest.json` via `browser_specific_settings.gecko.data_collection_permissions.required: ["none"]`.
- **Source code / reviewer notes:**
  - All extension source code under `src/` is plain, unminified JavaScript/CSS/HTML with zero runtime or build dependencies.
  - No remote code or third-party requests; the only network request is a same-origin GET to `https://bitbucket.org/!api/internal/workspaces/<workspace>/overview-view-state/` with the user's existing session cookies and CSRF token.
  - Build command: `npm run build:firefox` (Node.js 20+, output in `dist/firefox/`).
