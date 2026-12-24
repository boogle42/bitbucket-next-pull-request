import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GECKO_ID, manifestFor } from '../scripts/build.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const base = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));

test('manifest version matches package.json and declares default_locale', () => {
  assert.equal(base.version, pkg.version);
  assert.equal(base.default_locale, 'en');
  assert.deepEqual(base.permissions, ['activeTab']);
});

test('chrome manifest omits gecko settings', () => {
  const m = manifestFor(base, 'chrome');
  assert.equal(m.browser_specific_settings, undefined);
});

test('firefox manifest sets gecko id, min version 142.0, and no data collection', () => {
  const m = manifestFor(base, 'firefox');
  assert.equal(m.browser_specific_settings.gecko.id, GECKO_ID);
  assert.equal(m.browser_specific_settings.gecko.strict_min_version, '142.0');
  assert.deepEqual(m.browser_specific_settings.gecko.data_collection_permissions.required, ['none']);
});

test('manifestFor rejects unknown targets', () => {
  assert.throws(() => manifestFor(base, 'unknown'));
});
