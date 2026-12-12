#!/usr/bin/env node
/**
 * Rychlé smoke testy bezpečnostních helperů (bez Electron GUI).
 */
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');

const { isAllowedUpdateUrl } = require('../updater');
const { assertAllowedUrl, downloadFile } = require('../install');

function testUpdaterAllowlist() {
  assert.strictEqual(
    isAllowedUpdateUrl('https://github.com/shaman12345677/Pozadi/releases/latest'),
    true,
  );
  assert.strictEqual(
    isAllowedUpdateUrl('https://evil.example/Pozadi/releases/latest'),
    false,
  );
  assert.strictEqual(isAllowedUpdateUrl('http://github.com/shaman12345677/Pozadi'), false);
  assert.strictEqual(
    isAllowedUpdateUrl('https://github.com/other/Pozadi/releases/latest'),
    false,
  );
  console.log('OK updater allowlist');
}

function testDownloadAllowlist() {
  assert.throws(() => assertAllowedUrl('http://github.com/a/b'), /protokol/i);
  assert.throws(() => assertAllowedUrl('https://evil.example/x'), /hostitel/i);
  assertAllowedUrl('https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx');
  console.log('OK download allowlist');
}

function testGitignoreHasSecrets() {
  const gi = fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8');
  assert.ok(gi.includes('*.p8'));
  assert.ok(gi.includes('AuthKey*'));
  assert.ok(gi.includes('.env.build'));
  console.log('OK gitignore secrets');
}

function testEntitlementsTightened() {
  const plist = fs.readFileSync(
    path.join(__dirname, '..', 'build', 'entitlements.mac.plist'),
    'utf8',
  );
  assert.ok(!plist.includes('allow-dyld-environment-variables'));
  assert.ok(!plist.includes('disable-library-validation'));
  console.log('OK entitlements');
}

function testNoHardcodedAuthKeyId() {
  const notarize = fs.readFileSync(path.join(__dirname, '..', 'notarize.cjs'), 'utf8');
  assert.ok(!/AuthKey_[A-Z0-9]+\.p8/.test(notarize));
  console.log('OK notarize without AuthKey id');
}

function testFlaskHardening() {
  const appPy = fs.readFileSync(path.join(__dirname, '..', 'app.py'), 'utf8');
  assert.ok(appPy.includes("host='127.0.0.1'") || appPy.includes('host="127.0.0.1"'));
  assert.ok(appPy.includes('debug=False'));
  assert.ok(appPy.includes('MAX_CONTENT_LENGTH'));
  console.log('OK flask hardening');
}

function testCspPresent() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('Content-Security-Policy'));
  assert.ok(!html.includes('file://${'));
  console.log('OK CSP / no file:// preview');
}

async function main() {
  testUpdaterAllowlist();
  testDownloadAllowlist();
  testGitignoreHasSecrets();
  testEntitlementsTightened();
  testNoHardcodedAuthKeyId();
  testFlaskHardening();
  testCspPresent();
  // downloadFile export sanity (no network)
  assert.strictEqual(typeof downloadFile, 'function');
  console.log('Všechny security smoke testy prošly.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
