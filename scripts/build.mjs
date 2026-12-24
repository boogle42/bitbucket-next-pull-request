// Assembles the loadable extensions in dist/<target>/: src/ with a target manifest.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const TARGETS = ['chrome', 'firefox'];
export const GECKO_ID = 'bitbucket-next-pull-request@boogle42.github.io';

export function manifestFor(base, target) {
  const manifest = structuredClone(base);
  if (target === 'chrome') return manifest;
  if (target === 'firefox') {
    manifest.browser_specific_settings = {
      gecko: {
        id: GECKO_ID,
        strict_min_version: '142.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    };
    return manifest;
  }
  throw new Error(`Unknown build target "${target}". Expected one of: ${TARGETS.join(', ')}`);
}

export function build(target) {
  if (!TARGETS.includes(target)) {
    throw new Error(`Unknown build target "${target}". Expected one of: ${TARGETS.join(', ')}`);
  }
  const base = JSON.parse(readFileSync(`${root}src/manifest.json`, 'utf8'));
  const out = `${root}dist/${target}`;

  rmSync(out, { recursive: true, force: true });
  cpSync(`${root}src`, out, { recursive: true });
  writeFileSync(`${out}/manifest.json`, `${JSON.stringify(manifestFor(base, target), null, 2)}\n`);

  console.log(`Built ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2] ?? 'all';
  if (arg === 'all') {
    rmSync(`${root}dist`, { recursive: true, force: true });
    for (const target of TARGETS) build(target);
  } else {
    build(arg);
  }
}
