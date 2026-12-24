// Zips dist/<target>/ into store/out/, the files uploaded to each store.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TARGETS } from './build.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const arg = process.argv[2] ?? 'all';
const selected = arg === 'all' ? TARGETS : [arg];

for (const target of selected) {
  if (!TARGETS.includes(target)) {
    throw new Error(`Unknown package target "${target}". Expected one of: ${TARGETS.join(', ')}`);
  }
  const { version } = JSON.parse(readFileSync(`${root}dist/${target}/manifest.json`, 'utf8'));
  const zip = `${root}store/out/bitbucket-next-pull-request-${version}-${target}.zip`;

  mkdirSync(`${root}store/out`, { recursive: true });
  rmSync(zip, { force: true });
  execFileSync('zip', ['-qr', zip, '.', '-x', '.DS_Store', '-x', '*/.DS_Store'], {
    cwd: `${root}dist/${target}`,
    stdio: 'inherit',
  });
  console.log(`Packaged ${zip}`);
}
