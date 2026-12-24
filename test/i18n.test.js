import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const localesUrl = new URL('../src/_locales/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
const expectedLocales = ['de', 'en', 'es', 'fr', 'ja', 'pt_BR', 'zh_CN'];

function readLocale(locale) {
  return JSON.parse(readFileSync(new URL(`${locale}/messages.json`, localesUrl), 'utf8'));
}

test('all expected locales are present', () => {
  const actual = readdirSync(localesUrl, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  assert.deepEqual(actual, expectedLocales);
});

test('every locale matches English keys, has valid placeholders, and meets store length limits', () => {
  const en = readLocale('en');
  const enKeys = Object.keys(en).sort();

  for (const locale of expectedLocales) {
    const msgs = readLocale(locale);
    assert.deepEqual(Object.keys(msgs).sort(), enKeys, `Key mismatch in locale ${locale}`);

    assert.ok(msgs.extName.message.length <= 45, `${locale} extName exceeds 45 chars`);
    assert.ok(msgs.extShortName.message.length <= 12, `${locale} extShortName exceeds 12 chars`);
    assert.ok(msgs.extDescription.message.length <= 132, `${locale} extDescription exceeds 132 chars`);

    for (const [key, entry] of Object.entries(msgs)) {
      assert.equal(typeof entry.message, 'string', `${locale}.${key} missing message`);
      assert.ok(entry.message.trim().length > 0, `${locale}.${key} message is empty`);

      const tokens = [...entry.message.matchAll(/\$([A-Z0-9_]+)\$/g)].map((m) => m[1].toLowerCase());
      const placeholders = Object.keys(entry.placeholders ?? {}).map((k) => k.toLowerCase());
      for (const token of tokens) {
        assert.ok(
          placeholders.includes(token),
          `${locale}.${key} uses $${token.toUpperCase()}$ without matching placeholder`,
        );
      }
    }
  }
});

test('manifest __MSG_...__ references exist in default locale', () => {
  const en = readLocale(manifest.default_locale);
  const raw = JSON.stringify(manifest);
  const refs = [...raw.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)].map((m) => m[1]);
  assert.ok(refs.length > 0, 'Expected manifest to use __MSG_...__ tokens');
  for (const key of refs) {
    assert.ok(en[key]?.message, `Manifest references missing locale key "${key}"`);
  }
});
