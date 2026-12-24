// Manages Chrome Web Store API v2 status, uploads and publishing using a
// Google Cloud service account key at ~/.sidehustle/google-chrome-web-store.json
// (override with CWS_CREDENTIALS_FILE or GOOGLE_APPLICATION_CREDENTIALS).
import { createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const PUBLISHER_ID = process.env.CWS_PUBLISHER_ID ?? '736cd4c2-c828-420f-8c3a-6ab5bfbf9797';
const EXTENSION_ID = process.env.CWS_EXTENSION_ID ?? 'mbkgoeikbphhncggamjlgklgjnekgalj';
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const API_BASE = 'https://chromewebstore.googleapis.com';

function requireExtensionId() {
  if (!EXTENSION_ID) {
    throw new Error(
      'Missing CWS_EXTENSION_ID. Chrome Web Store API v2 cannot create a brand-new item from scratch: ' +
      'create the initial draft once in the CWS Developer Console by uploading store/out/bitbucket-next-pull-request-<version>-chrome.zip, ' +
      'then set CWS_EXTENSION_ID or update EXTENSION_ID in scripts/cws.mjs.'
    );
  }
  return `publishers/${encodeURIComponent(PUBLISHER_ID)}/items/${encodeURIComponent(EXTENSION_ID)}`;
}

function loadServiceAccount() {
  const credsPath =
    process.env.CWS_CREDENTIALS_FILE ??
    process.env.GOOGLE_APPLICATION_CREDENTIALS ??
    join(homedir(), '.sidehustle', 'google-chrome-web-store.json');
  if (!existsSync(credsPath)) {
    throw new Error(`Service account key not found at ${credsPath}.`);
  }
  const creds = JSON.parse(readFileSync(credsPath, 'utf8'));
  if (!creds.client_email || !creds.private_key) {
    throw new Error(`Invalid service account key at ${credsPath}: missing client_email or private_key.`);
  }
  return creds;
}

async function getAccessToken(creds) {
  const tokenUri = creds.token_uri ?? 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const payload = encode({
    iss: creds.client_email,
    scope: SCOPE,
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  });
  const signature = createSign('RSA-SHA256')
    .update(`${header}.${payload}`)
    .end()
    .sign(creds.private_key, 'base64url');
  const assertion = `${header}.${payload}.${signature}`;

  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (!res.ok || !data?.access_token) {
    const detail = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    throw new Error(`OAuth token exchange failed (HTTP ${res.status}):\n${detail}`);
  }
  return data.access_token;
}

async function cwsRequest(token, method, url, { body, contentType } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (contentType) headers['Content-Type'] = contentType;
  const res = await fetch(url, { method, headers, body });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const detail = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    throw new Error(`CWS ${method} ${url} failed (HTTP ${res.status}):\n${detail}`);
  }
  return data;
}

async function fetchStatus(token, itemPath) {
  return cwsRequest(token, 'GET', `${API_BASE}/v2/${itemPath}:fetchStatus`);
}

function getZipPath() {
  const manifestPath = existsSync(`${root}dist/chrome/manifest.json`)
    ? `${root}dist/chrome/manifest.json`
    : `${root}src/manifest.json`;
  const { version } = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const zipPath = `${root}store/out/bitbucket-next-pull-request-${version}-chrome.zip`;
  if (!existsSync(zipPath)) {
    throw new Error(`Package not found at ${zipPath}. Run "npm run package:chrome" first.`);
  }
  return zipPath;
}

async function uploadPackage(token, itemPath) {
  const zipPath = getZipPath();
  console.log(`Uploading ${zipPath}...`);
  const zipBytes = readFileSync(zipPath);
  const result = await cwsRequest(
    token,
    'POST',
    `${API_BASE}/upload/v2/${itemPath}:upload`,
    { body: zipBytes, contentType: 'application/zip' },
  );
  console.log(JSON.stringify(result, null, 2));

  if (result?.uploadState === 'IN_PROGRESS') {
    for (let attempt = 1; attempt <= 10; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const status = await fetchStatus(token, itemPath);
      console.log(`Poll ${attempt}: lastAsyncUploadState=${status?.lastAsyncUploadState ?? 'unknown'}`);
      if (status?.lastAsyncUploadState !== 'IN_PROGRESS') {
        console.log(JSON.stringify(status, null, 2));
        return status;
      }
    }
    throw new Error('Timed out waiting for async upload to finish.');
  }
  return result;
}

async function publishItem(token, itemPath) {
  console.log('Submitting item for review...');
  const result = await cwsRequest(
    token,
    'POST',
    `${API_BASE}/v2/${itemPath}:publish`,
    { body: JSON.stringify({}), contentType: 'application/json' },
  );
  console.log(JSON.stringify(result, null, 2));
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const command = args.find((a) => !a.startsWith('--')) ?? 'status';
  const skipUpload = args.includes('--skip-upload');

  if (!['status', 'upload', 'publish'].includes(command)) {
    throw new Error(`Unknown command "${command}". Usage: node scripts/cws.mjs [status|upload|publish] [--skip-upload]`);
  }

  const itemPath = requireExtensionId();
  const creds = loadServiceAccount();
  const token = await getAccessToken(creds);

  if (command === 'status') {
    const status = await fetchStatus(token, itemPath);
    console.log(JSON.stringify(status, null, 2));
    return;
  }
  if (command === 'upload') {
    await uploadPackage(token, itemPath);
    return;
  }
  if (command === 'publish') {
    if (!skipUpload) await uploadPackage(token, itemPath);
    await publishItem(token, itemPath);
  }
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
