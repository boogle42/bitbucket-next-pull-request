(() => {
  const NON_WORKSPACE_SEGMENTS = new Set([
    'account',
    'product',
    'site',
    'socialauth',
    'login',
    'logout',
    'plans',
    'features',
    'enterprise',
    'blog',
    'support',
    'dashboard',
    'repo',
    'snippet',
    '!api',
  ]);

  function getWorkspaceSlugFromPath(pathname) {
    const match = String(pathname || '').match(/^\/([^\/]+)/);
    if (!match) return null;
    const slug = match[1];
    if (NON_WORKSPACE_SEGMENTS.has(slug.toLowerCase())) return null;
    return slug;
  }

  function isWorkspacePath(pathname) {
    return Boolean(getWorkspaceSlugFromPath(pathname));
  }

  function isPRDetailUrl(url) {
    return Boolean(String(url || '').match(/bitbucket\.org\/[^\/]+\/[^\/]+\/pull-requests\/\d+/i));
  }

  function canonicalPRHref(url) {
    const match = String(url || '').match(
      /^(https:\/\/bitbucket\.org\/[^\/]+\/[^\/]+\/pull-requests\/\d+)/i,
    );
    return match ? match[1].toLowerCase() : null;
  }

  function isReviewablePR(pr, myUuid) {
    if (!pr || pr.draft) return false;
    if (pr.state && pr.state !== 'OPEN') return false;
    const href = pr.links && pr.links.html && pr.links.html.href;
    if (!canonicalPRHref(href)) return false;
    const me = (pr.participants || []).find((p) => p.user && p.user.uuid === myUuid);
    if (!me) return false;
    if (me.role !== 'REVIEWER') return false;
    if (me.approved) return false;
    if (me.state === 'approved' || me.state === 'changes_requested') return false;
    return true;
  }

  function comparePRs(a, b) {
    const byUpdated = String(b.updated_on || '').localeCompare(String(a.updated_on || ''));
    if (byUpdated !== 0) return byUpdated;
    const byId = (Number(b.id) || 0) - (Number(a.id) || 0);
    if (byId !== 0) return byId;
    return canonicalPRHref(a.links.html.href).localeCompare(canonicalPRHref(b.links.html.href));
  }

  function selectNextReviewablePR(reviewing, myUuid, currentUrl) {
    const list = Array.isArray(reviewing) ? reviewing : [];
    const reviewable = list.filter((pr) => isReviewablePR(pr, myUuid)).sort(comparePRs);

    if (!reviewable.length) {
      return { next: null, href: null, count: 0 };
    }

    const currentCanonical = canonicalPRHref(currentUrl);
    const currentIndex = currentCanonical
      ? reviewable.findIndex((pr) => canonicalPRHref(pr.links.html.href) === currentCanonical)
      : -1;

    if (currentIndex === -1) {
      const next = reviewable[0];
      return { next, href: next.links.html.href, count: reviewable.length };
    }

    if (reviewable.length === 1) {
      return { next: null, href: null, count: 0 };
    }

    const next = reviewable[(currentIndex + 1) % reviewable.length];
    return { next, href: next.links.html.href, count: reviewable.length - 1 };
  }

  globalThis.BitbucketNextPRQueue = {
    NON_WORKSPACE_SEGMENTS,
    getWorkspaceSlugFromPath,
    isWorkspacePath,
    isPRDetailUrl,
    canonicalPRHref,
    selectNextReviewablePR,
  };
})();
