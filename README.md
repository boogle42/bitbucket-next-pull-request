# Bitbucket Next Pull Request

A lightweight Chrome extension (Manifest V3) that adds a **Next →** button to Bitbucket pull request pages so you can jump straight to the next pull request awaiting your review.

## What It Does

- **Top nav button on PR detail pages:** Injects a button next to Bitbucket's **Create** button showing the current state of your review queue:
  - `Next…` (gray) — fetching your review queue
  - `Next → (N)` (blue) — `N` pull requests awaiting your review; click to jump to the most recently updated one (excluding the PR you're currently viewing)
  - `✓ All clear` (green, disabled) — no open, non-draft PRs waiting for your approval
  - `Next ⚠` (red) — internal API request failed; clicking falls back to loading the Bitbucket overview page and selecting the first reviewable PR
- **API-first with fallback:** Queries Bitbucket's same-origin internal `overview-view-state` endpoint using your existing session cookies and CSRF token, filtering out drafts, closed PRs, and PRs you've already approved or requested changes on. If the endpoint fails, it falls back to scraping the overview dashboard.
- **Toolbar popup:** Includes a popup button (**Next PR**) that triggers the same navigation from any Bitbucket tab, or opens Bitbucket if you're elsewhere.

## Installation

1. Clone or download this repository.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select this directory (`bitbucket-next-pull-request`).

## Permissions

- `tabs` — used by the popup to find or navigate the active tab.
- `https://bitbucket.org/*` — used to inject the button and query Bitbucket's same-origin review queue endpoint.

## License

[MIT](LICENSE)
