# Privacy policy

Bitbucket Next Pull Request does not collect, store or transmit any personal data or page content to any third party.

- The extension makes only same-origin requests to Bitbucket's internal `overview-view-state` endpoint (`https://bitbucket.org/!api/internal/workspaces/<workspace>/overview-view-state/`) using your existing Bitbucket browser session and CSRF token, solely to find open pull requests awaiting your review.
- It reads only the current user UUID from the page's bootstrap meta tag, the workspace slug from the URL, and the pull request list returned by Bitbucket to identify the next PR you need to review.
- No analytics, telemetry, tracking or external network requests are performed.
- If the internal endpoint fails, a transient `sessionStorage` flag (`pr-automator-auto-next`) is set on `bitbucket.org` solely to navigate to the first reviewable pull request after loading the Bitbucket overview page, and is immediately removed.
- Nothing is synced, stored persistently, or sent anywhere outside `bitbucket.org`.
