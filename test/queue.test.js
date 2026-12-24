import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/queue.js';

const {
  getWorkspaceSlugFromPath,
  isWorkspacePath,
  isPRDetailUrl,
  canonicalPRHref,
  selectNextReviewablePR,
} = globalThis.BitbucketNextPRQueue;

const ME = '{user-me}';
const OTHER = '{user-other}';

function makePR(id, updatedOn, overrides = {}) {
  const href = overrides.href ?? `https://bitbucket.org/acme/api/pull-requests/${id}`;
  return {
    id,
    title: `PR ${id}`,
    draft: false,
    state: 'OPEN',
    updated_on: updatedOn,
    links: { html: { href } },
    participants: [{ user: { uuid: ME }, role: 'REVIEWER', approved: false, state: null }],
    ...overrides,
  };
}

test('getWorkspaceSlugFromPath and isWorkspacePath identify workspace pages', () => {
  assert.equal(getWorkspaceSlugFromPath('/acme/workspace/overview/'), 'acme');
  assert.equal(getWorkspaceSlugFromPath('/acme/api/pull-requests/42'), 'acme');
  assert.equal(getWorkspaceSlugFromPath('/acme/api/pull-requests/'), 'acme');
  assert.equal(isWorkspacePath('/acme/workspace/overview/'), true);

  assert.equal(getWorkspaceSlugFromPath('/'), null);
  assert.equal(getWorkspaceSlugFromPath('/account/settings'), null);
  assert.equal(getWorkspaceSlugFromPath('/dashboard/overview'), null);
  assert.equal(getWorkspaceSlugFromPath('/login'), null);
  assert.equal(isWorkspacePath('/account/settings'), false);
  assert.equal(isWorkspacePath('/'), false);
});

test('isPRDetailUrl and canonicalPRHref normalize PR URLs', () => {
  assert.equal(isPRDetailUrl('https://bitbucket.org/acme/api/pull-requests/42'), true);
  assert.equal(isPRDetailUrl('https://bitbucket.org/acme/api/pull-requests/42/diff'), true);
  assert.equal(isPRDetailUrl('https://bitbucket.org/acme/workspace/overview/'), false);
  assert.equal(isPRDetailUrl('https://bitbucket.org/acme/api/pull-requests/'), false);

  assert.equal(
    canonicalPRHref('https://bitbucket.org/Acme/API/pull-requests/42/diff?tab=files#chg-1'),
    'https://bitbucket.org/acme/api/pull-requests/42',
  );
  assert.equal(
    canonicalPRHref('https://bitbucket.org/acme/api/pull-requests/42/'),
    'https://bitbucket.org/acme/api/pull-requests/42',
  );
  assert.equal(canonicalPRHref('https://bitbucket.org/acme/workspace/overview/'), null);
});

test('selectNextReviewablePR picks the first PR with full count on the overview page', () => {
  const prs = [
    makePR(1, '2026-12-20T10:00:00Z'),
    makePR(4, '2026-12-24T10:00:00Z'),
    makePR(2, '2026-12-22T10:00:00Z'),
    makePR(3, '2026-12-23T10:00:00Z'),
  ];

  const result = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/workspace/overview/');
  assert.equal(result.next.id, 4);
  assert.equal(result.href, 'https://bitbucket.org/acme/api/pull-requests/4');
  assert.equal(result.count, 4);
});

test('selectNextReviewablePR advances round-robin and wraps around', () => {
  // Sorted order by updated_on desc: [4, 3, 2, 1]
  const prs = [
    makePR(1, '2026-12-20T10:00:00Z'),
    makePR(2, '2026-12-21T10:00:00Z'),
    makePR(3, '2026-12-22T10:00:00Z'),
    makePR(4, '2026-12-23T10:00:00Z'),
  ];

  const from4 = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/api/pull-requests/4');
  assert.equal(from4.next.id, 3);
  assert.equal(from4.count, 3);

  const from3 = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/api/pull-requests/3/diff?w=1#comment-9');
  assert.equal(from3.next.id, 2);
  assert.equal(from3.count, 3);

  const from2 = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/api/pull-requests/2/');
  assert.equal(from2.next.id, 1);
  assert.equal(from2.count, 3);

  const from1 = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/api/pull-requests/1');
  assert.equal(from1.next.id, 4);
  assert.equal(from1.count, 3);
});

test('selectNextReviewablePR returns empty when queue is empty or current PR is the only one', () => {
  assert.deepEqual(
    selectNextReviewablePR([], ME, 'https://bitbucket.org/acme/workspace/overview/'),
    { next: null, href: null, count: 0 },
  );

  const single = [makePR(7, '2026-12-24T10:00:00Z')];
  assert.deepEqual(
    selectNextReviewablePR(single, ME, 'https://bitbucket.org/acme/api/pull-requests/7'),
    { next: null, href: null, count: 0 },
  );
});

test('selectNextReviewablePR picks first PR when current PR is not awaiting my review', () => {
  const prs = [
    makePR(10, '2026-12-24T10:00:00Z'),
    makePR(9, '2026-12-23T10:00:00Z'),
    makePR(8, '2026-12-22T10:00:00Z', {
      participants: [{ user: { uuid: ME }, role: 'REVIEWER', approved: true, state: 'approved' }],
    }),
  ];

  const result = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/api/pull-requests/8');
  assert.equal(result.next.id, 10);
  assert.equal(result.count, 2);
});

test('selectNextReviewablePR filters drafts, closed PRs, non-reviewers, and acted-on PRs', () => {
  const prs = [
    makePR(1, '2026-12-24T12:00:00Z', { draft: true }),
    makePR(2, '2026-12-24T11:00:00Z', { state: 'MERGED' }),
    makePR(3, '2026-12-24T10:00:00Z', {
      participants: [{ user: { uuid: OTHER }, role: 'REVIEWER', approved: false, state: null }],
    }),
    makePR(4, '2026-12-24T09:00:00Z', {
      participants: [{ user: { uuid: ME }, role: 'PARTICIPANT', approved: false, state: null }],
    }),
    makePR(5, '2026-12-24T08:00:00Z', {
      participants: [{ user: { uuid: ME }, role: 'REVIEWER', approved: true, state: null }],
    }),
    makePR(6, '2026-12-24T07:00:00Z', {
      participants: [{ user: { uuid: ME }, role: 'REVIEWER', approved: false, state: 'changes_requested' }],
    }),
    makePR(7, '2026-12-24T06:00:00Z'),
  ];

  const result = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/workspace/overview/');
  assert.equal(result.next.id, 7);
  assert.equal(result.count, 1);
});

test('selectNextReviewablePR breaks updated_on ties deterministically by numeric id descending', () => {
  const ts = '2026-12-24T10:00:00Z';
  const prs = [makePR(9, ts), makePR(100, ts), makePR(25, ts)];

  const fromOverview = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/workspace/overview/');
  assert.equal(fromOverview.next.id, 100);

  const from100 = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/api/pull-requests/100');
  assert.equal(from100.next.id, 25);

  const from25 = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/api/pull-requests/25');
  assert.equal(from25.next.id, 9);

  const from9 = selectNextReviewablePR(prs, ME, 'https://bitbucket.org/acme/api/pull-requests/9');
  assert.equal(from9.next.id, 100);
});
