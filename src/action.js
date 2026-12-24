const api = globalThis.browser ?? globalThis.chrome;
const {
  getWorkspaceSlugFromPath,
  isWorkspacePath,
  isPRDetailUrl,
  selectNextReviewablePR
} = globalThis.BitbucketNextPRQueue;

function t(key, substitutions, fallback = '') {
  try {
    const msg = api?.i18n?.getMessage?.(key, substitutions);
    return msg || fallback;
  } catch {
    return fallback;
  }
}

// Page-lifecycle and in-flight request state so navigation/unload aborts
// never surface as spurious "Failed to fetch" extension errors.
let isPageUnloading = false;
let isNavigating = false;
let inFlightPrefetch = null;

function handlePageUnload() {
  isPageUnloading = true;
  if (inFlightPrefetch) {
    inFlightPrefetch.controller.abort();
    inFlightPrefetch = null;
  }
}

window.addEventListener('beforeunload', handlePageUnload);
window.addEventListener('pagehide', handlePageUnload);

const CONFIG = {
  PR_LIST_SELECTOR: 'a[data-qa="pull-request-row-link"]',
  REDIRECT_URL: 'https://bitbucket.org/',
  MAX_POLL_TIME: 20000,
  // API-first navigation: internal endpoint the workspace overview page calls itself.
  // Same-origin so session cookies + CSRF (from `csrftoken` cookie) auth us in.
  API_BASE: 'https://bitbucket.org/!api/internal'
};

// Visual states for the injected Next PR button. The color makes the API
// reachability status visible at a glance — blue = ready, gray = loading,
// green = queue clear, red = API failed (click will use the fallback).
const BUTTON_STATES = {
  loading: {
    bg: '#5E6C84',
    hover: '#5E6C84',
    enabled: true,
    labelKey: 'buttonLoadingLabel',
    labelFallback: 'Next PR…',
    titleKey: 'buttonLoadingTitle',
    titleFallback: 'Fetching review queue…'
  },
  ready: {
    bg: '#0052CC',
    hover: '#0065FF',
    enabled: true,
    labelKey: 'buttonReadyLabel',
    labelFallback: 'Next PR →',
    titleKey: 'buttonReadyTitle',
    titleFallback: 'Next PR to review'
  },
  empty: {
    bg: '#36B37E',
    hover: '#36B37E',
    enabled: false,
    labelKey: 'buttonEmptyLabel',
    labelFallback: '✓ All clear',
    titleKey: 'buttonEmptyTitle',
    titleFallback: 'No PRs awaiting your approval'
  },
  error: {
    bg: '#DE350B',
    hover: '#FF5630',
    enabled: true,
    labelKey: 'buttonErrorLabel',
    labelFallback: 'Next PR ⚠',
    titleKey: 'buttonErrorTitle',
    titleFallback: 'API unavailable — click will fall back to dashboard scrape'
  }
};

// Extension button container ID to avoid duplicates
const EXTENSION_BUTTONS_ID = 'pr-automator-next-button';

/**
 * Checks if the current URL is a PR detail page
 * Pattern: https://bitbucket.org/{workspace}/{repo}/pull-requests/{id}
 * Example: https://bitbucket.org/my-workspace/my-repo/pull-requests/123
 */
function isPRDetailPage() {
  return isPRDetailUrl(window.location.href);
}

/**
 * Checks if the current URL is inside a Bitbucket workspace (overview/home,
 * repo, PR list, or PR detail page).
 */
function isWorkspacePage() {
  return isWorkspacePath(window.location.pathname);
}

/**
 * Waits for the first review-queue PR link to render on the dashboard.
 * Uses a MutationObserver scoped to <body> so we react the instant React
 * mounts the row — no fixed polling interval, no log spam.
 *
 * Resolves with the link element. Resolves with null if the queue is empty
 * but the dashboard has finished loading. Rejects on timeout.
 */
function waitForReviewablePRLink(timeoutMs) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();

    // Fast path: link is already in the DOM.
    const existing = document.querySelector(CONFIG.PR_LIST_SELECTOR);
    if (existing) {
      console.log(`✅ PR link found immediately: ${existing.href}`);
      return resolve(existing);
    }

    const observer = new MutationObserver(() => {
      const link = document.querySelector(CONFIG.PR_LIST_SELECTOR);
      if (link) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        console.log(`✅ PR link appeared after ${elapsed}s: ${link.href}`);
        observer.disconnect();
        clearTimeout(timeoutHandle);
        resolve(link);
      }
    });

    const timeoutHandle = setTimeout(() => {
      observer.disconnect();
      // Distinguish "empty queue, page loaded" from "page never finished":
      // if document.readyState === 'complete' and there's still no link, treat as empty.
      if (document.readyState === 'complete') {
        console.log('ℹ️ Dashboard finished loading with no PR rows — queue is empty.');
        return resolve(null);
      }
      reject(new Error(`Timeout after ${timeoutMs / 1000}s waiting for PR link`));
    }, timeoutMs);

    observer.observe(document.body, { childList: true, subtree: true });
  });
}

/**
 * Applies a BUTTON_STATES preset (color, label, tooltip, enabled) to the Next PR button.
 * `extras.href` stores the prefetched target URL; `extras.title` overrides the tooltip.
 */
function setNextButtonState(button, state, extras) {
  const cfg = BUTTON_STATES[state];
  if (!cfg) return;
  // The `ready` state appends a count badge so the user can see how many PRs are left.
  const count = extras && typeof extras.count === 'number' ? extras.count : null;
  button.textContent = (state === 'ready' && count !== null)
    ? t('buttonReadyLabelWithCount', [String(count)], `Next PR → (${count})`)
    : t(cfg.labelKey, undefined, cfg.labelFallback);
  button.title = (extras && extras.title) || t(cfg.titleKey, undefined, cfg.titleFallback);
  button.style.backgroundColor = cfg.bg;
  button.style.cursor = cfg.enabled ? 'pointer' : 'not-allowed';
  button.style.opacity = cfg.enabled ? '1' : '0.85';
  button.disabled = !cfg.enabled;
  button.dataset.state = state;
  button.dataset.baseColor = cfg.bg;
  button.dataset.hoverColor = cfg.hover;
  if (extras && extras.href) {
    button.dataset.nextHref = extras.href;
    if (extras.prefetchedForUrl) {
      button.dataset.prefetchedForUrl = extras.prefetchedForUrl;
    } else {
      delete button.dataset.prefetchedForUrl;
    }
  } else {
    delete button.dataset.nextHref;
    delete button.dataset.prefetchedForUrl;
  }
}

/**
 * Calls the REST API and decorates the button with the result. Run on inject
 * and on every SPA URL change so the cached target stays fresh as the user reviews.
 */
async function prefetchNextPR(button) {
  if (!button || isPageUnloading) return;

  if (inFlightPrefetch) {
    inFlightPrefetch.controller.abort();
    inFlightPrefetch = null;
  }

  const controller = new AbortController();
  const targetUrl = window.location.href;
  setNextButtonState(button, 'loading');

  const promise = fetchNextReviewablePRUrl(controller.signal);
  const entry = { url: targetUrl, controller, promise };
  inFlightPrefetch = entry;

  try {
    const { href, count } = await promise;
    if (isPageUnloading || controller.signal.aborted || window.location.href !== targetUrl) {
      return;
    }
    if (href) {
      const title = count === 1
        ? t('buttonReadyTitleOne', [href], `1 PR to review. Next: ${href}`)
        : t('buttonReadyTitleMany', [String(count), href], `${count} PRs to review. Next: ${href}`);
      setNextButtonState(button, 'ready', { href, count, title, prefetchedForUrl: targetUrl });
    } else {
      setNextButtonState(button, 'empty');
    }
  } catch (e) {
    if (isPageUnloading || controller.signal.aborted || e?.name === 'AbortError') {
      return;
    }
    console.info(`⚠️ Prefetch failed: ${e.message}. Click will use dashboard fallback.`);
    setNextButtonState(button, 'error', {
      title: t(
        'buttonErrorTitleWithReason',
        [e.message],
        `API unavailable (${e.message}) — click will fall back to dashboard scrape`
      )
    });
  } finally {
    if (inFlightPrefetch === entry) {
      inFlightPrefetch = null;
    }
  }
}

/**
 * Click handler: prefer the prefetched URL for zero-latency navigation,
 * otherwise defer to goToNextPR which handles in-flight reuse + fallback.
 */
async function handleNextClick(event) {
  const btn = event.currentTarget;
  if (btn.disabled || isNavigating) return;

  const cached = btn.dataset.nextHref;
  if (cached && btn.dataset.prefetchedForUrl === window.location.href) {
    isNavigating = true;
    window.location.href = cached;
    return;
  }
  // Loading (race) or error: run the full path. goToNextPR reuses any in-flight
  // prefetch and falls back to dashboard scrape if needed.
  await goToNextPR();
}

/**
 * Creates a Next PR button element
 */
function createNextButton() {
  const nextButton = document.createElement('button');
  nextButton.className = 'pr-automator-next-btn';
  nextButton.setAttribute('data-pr-automator-next', 'true');
  nextButton.style.cssText = `
    padding: 8px 16px;
    color: white;
    border: none;
    border-radius: 4px;
    font-weight: 600;
    font-size: 14px;
    white-space: nowrap;
    transition: background-color 0.2s;
    margin-right: 8px;
  `;

  // Initialize in loading state until prefetch resolves.
  setNextButtonState(nextButton, 'loading');

  // Hover reads the per-state colors written by setNextButtonState.
  nextButton.addEventListener('mouseenter', () => {
    if (nextButton.disabled) return;
    nextButton.style.backgroundColor = nextButton.dataset.hoverColor || '#0065FF';
  });
  nextButton.addEventListener('mouseleave', () => {
    nextButton.style.backgroundColor = nextButton.dataset.baseColor || '#0052CC';
  });

  nextButton.addEventListener('click', handleNextClick);

  return nextButton;
}

/**
 * Creates and injects the "Next PR" button into the top navigation bar after "Create"
 */
function injectNextButton() {
  // Only run on Bitbucket workspace pages
  if (!isWorkspacePage()) {
    return;
  }

  // Check if button already exists
  if (document.querySelector('[data-pr-automator-next="true"]')) {
    return;
  }

  // Find the "Create" button in the top navigation
  // Try multiple selectors to find the Create button
  const createButton = document.querySelector('button[aria-label*="Create"]') ||
                       document.querySelector('button[aria-label*="create"]') ||
                       Array.from(document.querySelectorAll('button, a[role="button"]')).find(btn => {
                         const text = (btn.textContent || btn.innerText || '').trim().toLowerCase();
                         return text === 'create' || text.includes('create');
                       });

  if (!createButton) {
    // Create button not found yet, try again later
    setTimeout(injectNextButton, 500);
    return;
  }

  // Find the container that holds the Create button (usually a nav bar or header)
  let createButtonContainer = createButton.parentElement;

  // Look for navigation container patterns
  const navContainer = createButton.closest('nav') ||
                       createButton.closest('header') ||
                       createButton.closest('[role="navigation"]') ||
                       createButton.closest('[class*="nav"]') ||
                       createButton.closest('[class*="header"]');

  if (navContainer) {
    createButtonContainer = navContainer;
  }

  // Create and insert the Next PR button after Create
  const nextButton = createNextButton();

  // Nav-bar layout tweak: margin-left instead of right. Re-apply the state
  // styling after so background/cursor/opacity stay correct.
  nextButton.style.cssText = `
    padding: 8px 16px;
    color: white;
    border: none;
    border-radius: 4px;
    font-weight: 600;
    font-size: 14px;
    white-space: nowrap;
    transition: background-color 0.2s;
    margin-left: 8px;
  `;
  setNextButtonState(nextButton, nextButton.dataset.state || 'loading');

  // Insert after the Create button
  if (createButton.nextSibling) {
    createButton.parentElement.insertBefore(nextButton, createButton.nextSibling);
  } else {
    createButton.parentElement.appendChild(nextButton);
  }

  console.log('✅ Injected Next PR button into top navigation bar');

  // Fire-and-forget prefetch so the user sees API status immediately.
  prefetchNextPR(nextButton);
}

/**
 * Reads the logged-in user's UUID (braced form, e.g. "{abc-...}") from the
 * bootstrap meta tag on every Bitbucket page.
 */
function getCurrentUserUuid() {
  const meta = document.querySelector('meta#bb-bootstrap');
  if (!meta || !meta.dataset.currentUser) return null;
  try {
    const data = JSON.parse(meta.dataset.currentUser);
    return data?.uuid || null;
  } catch (e) {
    console.info('🛑 Could not parse bb-bootstrap meta:', e);
    return null;
  }
}

/**
 * Derives the workspace slug from the current URL pathname.
 */
function getWorkspaceSlugFromUrl() {
  return getWorkspaceSlugFromPath(window.location.pathname);
}

/**
 * Reads the Django CSRF token from the `csrftoken` cookie. Bitbucket's internal
 * `/!api/internal/...` endpoints reject requests without `X-CSRFToken` matching
 * the cookie value, even for GETs flagged via `X-Requested-With: XMLHttpRequest`.
 */
function getCsrfToken() {
  const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Asks the dashboard's own internal endpoint for the next PR that needs my
 * approval. Same-origin GET — session cookie auths the user, CSRF cookie
 * (round-tripped via X-CSRFToken header) satisfies Django.
 *
 * Filters: draft=false; my participants entry has role=REVIEWER, !approved,
 * and state is neither 'approved' nor 'changes_requested'.
 */
async function fetchNextReviewablePRUrl(signal) {
  const myUuid = getCurrentUserUuid();
  if (!myUuid) throw new Error('current user uuid not found in bootstrap meta');

  const workspace = getWorkspaceSlugFromUrl();
  if (!workspace) throw new Error('could not determine workspace slug from URL');

  // Request only the fields we actually filter on / navigate to.
  const fields = [
    '+pullRequests.*.id',
    '+pullRequests.*.title',
    '+pullRequests.*.draft',
    '+pullRequests.*.state',
    '+pullRequests.*.participants',
    '+pullRequests.*.links.html',
    '+pullRequests.*.updated_on'
  ].join(',');

  const url = `${CONFIG.API_BASE}/workspaces/${encodeURIComponent(workspace)}` +
    `/overview-view-state/?fields=${encodeURIComponent(fields)}`;

  const headers = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'X-Bitbucket-Frontend': 'frontbucket'
  };
  const csrf = getCsrfToken();
  if (csrf) headers['X-CSRFToken'] = csrf;

  console.log(`📡 Fetching review queue: ${url}`);
  let res;
  try {
    res = await fetch(url, { credentials: 'include', headers, signal });
  } catch (e) {
    // Retry once on transient network failures (TypeError: Failed to fetch),
    // unless the request was aborted or the page is unloading.
    if (e?.name === 'TypeError' && !isPageUnloading && !signal?.aborted) {
      await new Promise(resolve => setTimeout(resolve, 300));
      if (isPageUnloading || signal?.aborted) {
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      res = await fetch(url, { credentials: 'include', headers, signal });
    } else {
      throw e;
    }
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);

  const data = await res.json();

  // Response shape: { pullRequests: { authored: [...], reviewing: [...], closed: [...] } }.
  // The "reviewing" bucket is what feeds the dashboard's "Pull requests to review" tab —
  // but Bitbucket still includes drafts and PRs we've already acted on, so filter below.
  const reviewing = (data.pullRequests && Array.isArray(data.pullRequests.reviewing))
    ? data.pullRequests.reviewing
    : [];
  console.log(`📡 API returned ${reviewing.length} PR(s) in "${workspace}" reviewing bucket`);

  const { next, href, count } = selectNextReviewablePR(reviewing, myUuid, window.location.href);

  if (!next || !href) {
    console.log('📡 No PRs require my approval — queue is clear');
    return { href: null, count: 0 };
  }

  console.log(`📡 ${count} other PR(s) to review. Next: #${next.id} "${next.title}" → ${href}`);
  return { href, count };
}

/**
 * Navigates to the next PR in the review queue.
 * Primary path: REST API → direct navigation. Fallback: legacy dashboard scrape.
 */
async function goToNextPR() {
  if (isNavigating || isPageUnloading) return;
  console.log('🔗 Navigating to next PR...');

  // Reuse a fresh prefetched URL on the injected button (e.g. when triggered from popup).
  const existingBtn = document.querySelector('[data-pr-automator-next="true"]');
  if (
    existingBtn &&
    existingBtn.dataset.nextHref &&
    existingBtn.dataset.prefetchedForUrl === window.location.href
  ) {
    isNavigating = true;
    window.location.href = existingBtn.dataset.nextHref;
    return;
  }

  try {
    // Reuse an in-flight prefetch for the current URL instead of firing a duplicate fetch.
    const result = (inFlightPrefetch && inFlightPrefetch.url === window.location.href)
      ? await inFlightPrefetch.promise
      : await fetchNextReviewablePRUrl();
    if (isPageUnloading || isNavigating) return;
    if (result && result.href) {
      isNavigating = true;
      window.location.href = result.href;
      return;
    }
    // Empty queue — drop the user on the dashboard so they can see "all clear".
    console.log('✅ Review queue empty. Heading to overview.');
    isNavigating = true;
    window.location.href = CONFIG.REDIRECT_URL;
    return;
  } catch (e) {
    if (isPageUnloading || isNavigating || e?.name === 'AbortError') {
      return;
    }
    console.info(`⚠️ API path failed (${e.message}); falling back to dashboard scrape.`);
  }

  // Fallback: legacy handshake — redirect to overview, then click first PR after load.
  isNavigating = true;
  sessionStorage.setItem('pr-automator-auto-next', 'true');
  window.location.href = CONFIG.REDIRECT_URL;
}

/**
 * Auto-navigates to next PR if we're on overview page and flag is set
 */
function checkAutoNavigate() {
  const shouldAutoNavigate = sessionStorage.getItem('pr-automator-auto-next');
  if (!shouldAutoNavigate || isPRDetailPage()) return;

  sessionStorage.removeItem('pr-automator-auto-next');

  waitForReviewablePRLink(CONFIG.MAX_POLL_TIME)
    .then(link => {
      if (!link) return; // empty queue; stay on the dashboard
      window.location.href = link.href;
    })
    .catch(e => {
      console.info(`❌ Error finding next PR: ${e.message}`);
    });
}

// Initialize: Wait for page to load, then inject the Next PR button
function initialize() {
  if (!isPRDetailPage()) {
    // On overview/non-PR page, check if we should auto-navigate
    checkAutoNavigate();
  }
  if (isWorkspacePage()) {
    injectNextButton();
  }
}

// Wait for DOM to be ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  // DOM already loaded, but wait a bit for React to render
  setTimeout(initialize, 500);
}

// Listen for messages from popup
try {
  if (api?.runtime?.onMessage) {
    api.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'goToNextPR') {
        goToNextPR();
        sendResponse({ success: true });
      }
      return false;
    });
  }
} catch (e) {
  console.info('Extension context may be invalidated. Please reload the extension.');
}

// Track if we're currently injecting to prevent overlapping calls
let isInjecting = false;
let injectTimeout = null;
let lastCheckTime = 0;
const MIN_CHECK_INTERVAL = 2000; // Minimum 2 seconds between checks

// Efficient check function that only runs when needed
function checkAndInjectIfNeeded() {
  // Only run on Bitbucket workspace pages
  if (!isWorkspacePage()) {
    return;
  }

  // Don't check if we're already injecting or if page is hidden
  if (isInjecting || document.hidden) {
    return;
  }

  const now = Date.now();
  if (now - lastCheckTime < MIN_CHECK_INTERVAL) {
    return; // Too soon since last check
  }

  // Simple check: see if Next PR button already exists
  if (document.querySelector('[data-pr-automator-next="true"]')) {
    return; // Already exists, no need to inject
  }

  // Check if Create button exists (required for injection)
  const createButton = document.querySelector('button[aria-label*="Create"]') ||
                       document.querySelector('button[aria-label*="create"]') ||
                       Array.from(document.querySelectorAll('button, a[role="button"]')).find(btn => {
                         const text = (btn.textContent || btn.innerText || '').trim().toLowerCase();
                         return text === 'create' || text.includes('create');
                       });

  if (!createButton) {
    return; // Create button not found yet
  }

  // Inject the Next PR button
  lastCheckTime = now;
  isInjecting = true;
  injectNextButton();
  // Reset flag after injection completes
  setTimeout(() => {
    isInjecting = false;
  }, 300);
}

// Watch for DOM changes (Bitbucket is a SPA, so buttons may appear dynamically)
// Use a more efficient approach: only check when buttons are actually added
const observer = new MutationObserver((mutations) => {
  // Only run on Bitbucket workspace pages
  if (!isWorkspacePage()) {
    return;
  }

  // Skip if page is hidden or we're already injecting
  if (document.hidden || isInjecting) {
    return;
  }

  // Only process if buttons were added or if Next PR button was removed
  let hasRelevantChanges = false;

  // Check if Next PR button was removed
  if (!document.querySelector('[data-pr-automator-next="true"]')) {
    hasRelevantChanges = true;
  }

  // Or check if buttons were added (might be Create button appearing)
  if (!hasRelevantChanges) {
    for (const mutation of mutations) {
      if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1 && node.tagName === 'BUTTON') {
            hasRelevantChanges = true;
            break;
          }
        }
        if (hasRelevantChanges) break;
      }
    }
  }

  if (hasRelevantChanges) {
    // Debounce: wait before checking
    if (injectTimeout) {
      clearTimeout(injectTimeout);
    }
    injectTimeout = setTimeout(() => {
      // Double-check we're still on a workspace page before injecting
      if (isWorkspacePage()) {
        checkAndInjectIfNeeded();
      }
    }, 1000); // 1 second debounce
  }
});

// Only observe when on a Bitbucket workspace page
function startObserving() {
  if (isWorkspacePage()) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: false,
      characterData: false
    });
    // Initial injection after a delay
    setTimeout(() => {
      if (isWorkspacePage()) {
        checkAndInjectIfNeeded();
      }
    }, 1000);
  } else {
    observer.disconnect();
  }
}

// Start observing on page load
startObserving();

// Re-check when URL changes (for SPA navigation)
let lastUrl = window.location.href;
setInterval(() => {
  const currentUrl = window.location.href;
  if (currentUrl !== lastUrl) {
    lastUrl = currentUrl;
    isNavigating = false;
    observer.disconnect();
    startObserving();
    const existingBtn = document.querySelector('[data-pr-automator-next="true"]');
    if (!isWorkspacePage()) {
      if (existingBtn) existingBtn.remove();
      return;
    }
    // The button persists across SPA navigations but its cached target is now
    // stale (we moved to a different PR or workspace page). Re-prefetch.
    if (existingBtn) {
      prefetchNextPR(existingBtn);
    }
  }
}, 500);
