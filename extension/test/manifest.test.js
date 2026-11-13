import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { HOST_NAME } from '../lib/host.js';

const root = new URL('../../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('extension/manifest.json', root), 'utf8'));
const installRs = readFileSync(new URL('native-host/src/install/mod.rs', root), 'utf8');

// Chromium derives an unpacked extension's ID from the SHA-256 of its public key, as letters a-p.
function extensionId(base64Key) {
  const hex = createHash('sha256').update(Buffer.from(base64Key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((digit) => 'abcdefghijklmnop'[parseInt(digit, 16)]).join('');
}

test('the host allows the ID that the manifest key produces', () => {
  const match = installRs.match(/DEFAULT_EXTENSION_ID: &str = "([a-p]{32})"/);
  assert.ok(match, 'DEFAULT_EXTENSION_ID not found in install/mod.rs');
  assert.equal(extensionId(manifest.key), match[1]);
});

test('extension and host agree on the native host name', () => {
  const match = installRs.match(/HOST_NAME: &str = "([^"]+)"/);
  assert.equal(match?.[1], HOST_NAME);
});

test('the manifest asks only for what the design needs', () => {
  assert.deepEqual([...manifest.permissions].sort(), ['nativeMessaging', 'storage', 'webRequest', 'webRequestAuthProvider']);
  assert.deepEqual(manifest.optional_host_permissions, ['https://*/*']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
});
