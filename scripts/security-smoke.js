#!/usr/bin/env node
/**
 * Rychlé smoke testy bezpečnostních helperů a autoupdate allowlistu (bez Electron GUI).
 */
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const {
  assertAllowedUrl,
  isAllowedUpdateUrl: _maybe,
  isRateLimitResponse,
  formatRateLimitMessage,
  parseSHA256Sums,
  pickMacAsset,
  compareVersions,
  stripVersion,
  tagFromReleasesUrl,
  releaseDownloadUrl,
  EXPECTED_TEAM_ID,
  EXPECTED_BUNDLE_ID,
  UPDATE_REPO_FULL,
  APP_BUNDLE_NAME,
  LEGACY_APP_BUNDLE_NAME,
  legacyInstalledAppPaths,
  preferredInstallAppPaths,
} = require('../update-allowlist');

// isAllowedUpdateUrl není v allowlist — emulace přes assertAllowedUrl
function isAllowedUpdateUrl(raw) {
  try {
    assertAllowedUrl(raw, 'test');
    const u = new URL(raw);
    if (u.hostname === 'github.com' || u.hostname === 'api.github.com') {
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        return (
          parts[0].toLowerCase() === 'shaman12345677' &&
          parts[1].replace(/\.git$/, '').toLowerCase() === 'pozadi'
        );
      }
    }
    return true;
  } catch {
    return false;
  }
}

function testUpdaterAllowlist() {
  assert.strictEqual(
    isAllowedUpdateUrl('https://github.com/shaman12345677/Pozadi/releases/latest'),
    true,
  );
  assert.strictEqual(isAllowedUpdateUrl('https://evil.example/Pozadi/releases/latest'), false);
  assert.strictEqual(isAllowedUpdateUrl('http://github.com/shaman12345677/Pozadi'), false);
  assert.strictEqual(
    isAllowedUpdateUrl('https://github.com/other/Pozadi/releases/latest'),
    false,
  );
  assert.strictEqual(UPDATE_REPO_FULL, 'shaman12345677/Pozadi');
  assert.strictEqual(EXPECTED_TEAM_ID, '5VL45NGMHA');
  assert.strictEqual(EXPECTED_BUNDLE_ID, 'cz.samekt.pozadi');
  console.log('OK updater allowlist');
}

function testRateLimitDetection() {
  assert.strictEqual(isRateLimitResponse(429, {}), true);
  assert.strictEqual(isRateLimitResponse(403, { 'x-ratelimit-remaining': '0' }), true);
  assert.strictEqual(isRateLimitResponse(403, { 'x-ratelimit-remaining': '12' }, ''), false);
  assert.strictEqual(
    isRateLimitResponse(403, {}, 'API rate limit exceeded for xxx'),
    true,
  );
  const msg = formatRateLimitMessage(403, {
    'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600),
  });
  assert.ok(msg.includes('rate limit'));
  assert.ok(msg.includes('Europe/Prague'));
  console.log('OK rate limit detection');
}

function testSha256SumsAndAssets() {
  const parsed = parseSHA256Sums(
    'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789  Pozadi-1.0.2-macos-arm64-notarized.zip\n',
  );
  assert.ok(parsed['Pozadi-1.0.2-macos-arm64-notarized.zip']);
  const asset = pickMacAsset(
    [
      { name: 'latest-mac.yml' },
      { name: 'Pozadi-1.0.2-macos-arm64-notarized.dmg' },
      { name: 'Pozadi-1.0.2-macos-arm64-notarized.zip' },
      { name: 'SHA256SUMS' },
    ],
    'arm64',
  );
  assert.ok(asset);
  assert.ok(String(asset.name).endsWith('.dmg') || String(asset.name).endsWith('.zip'));
  assert.strictEqual(compareVersions('1.0.1', '1.0.2'), -1);
  assert.strictEqual(stripVersion('v1.0.2'), '1.0.2');
  assert.strictEqual(
    tagFromReleasesUrl('https://github.com/shaman12345677/Pozadi/releases/tag/v1.0.1'),
    'v1.0.1',
  );
  assert.ok(
    releaseDownloadUrl('v1.0.2', 'SHA256SUMS').endsWith(
      '/Pozadi/releases/download/v1.0.2/SHA256SUMS',
    ),
  );
  console.log('OK SHA256SUMS / assets / versions');
}

function testDownloadAllowlist() {
  const { assertAllowedUrl: a } = require('../install');
  assert.throws(() => a('http://github.com/a/b'), /protokol/i);
  assert.throws(() => a('https://evil.example/x'), /hostitel/i);
  a('https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx');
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
  // DYLD env ne — library validation disable ano (Electron helpers / Hardened Runtime).
  assert.ok(!plist.includes('allow-dyld-environment-variables'));
  assert.ok(plist.includes('disable-library-validation'));
  assert.ok(plist.includes('allow-jit'));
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

function testAsciiBundleNaming() {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(/^\d+\.\d+\.\d+$/.test(pkg.version), `unexpected version ${pkg.version}`);
  assert.strictEqual(pkg.build.productName, 'Pozadi');
  assert.strictEqual(pkg.build.mac.executableName, 'Pozadi');
  assert.strictEqual(pkg.build.mac.extendInfo.CFBundleDisplayName, 'Odstranění Pozadí');
  assert.strictEqual(APP_BUNDLE_NAME, 'Pozadi.app');
  assert.strictEqual(LEGACY_APP_BUNDLE_NAME, 'Odstranění Pozadí.app');
  assert.ok(legacyInstalledAppPaths('/Users/test').some((p) => p.includes(LEGACY_APP_BUNDLE_NAME)));
  assert.ok(preferredInstallAppPaths('/Users/test').some((p) => p.endsWith(APP_BUNDLE_NAME)));
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'user-data.js')));
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(main.includes('configureUserDataPath'));
  console.log('OK ASCII bundle / userData / updater paths');
}

function testNoElectronUpdater() {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(!pkg.dependencies || !pkg.dependencies['electron-updater']);
  const updater = fs.readFileSync(path.join(__dirname, '..', 'updater.js'), 'utf8');
  assert.ok(!updater.includes('electron-updater'));
  assert.ok(updater.includes('SHA256SUMS') || updater.includes('sha256'));
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'scripts', 'mac-release-upload.sh')));
  console.log('OK custom updater (no electron-updater)');
}

function testZipSymlinkPolicyPresent() {
  const updater = fs.readFileSync(path.join(__dirname, '..', 'updater.js'), 'utf8');
  assert.ok(updater.includes('safeExtractZip'));
  assert.ok(updater.includes('symlink escape') || updater.includes('0o120000'));
  // zip-slip blocked, in-dest symlinks allowed
  assert.ok(updater.includes("os.symlink"));
  assert.ok(updater.includes('unsafe path') || updater.includes('escape:'));
  console.log('OK zip extract policy (symlink in-dest + zip-slip block)');
}

async function main() {
  testUpdaterAllowlist();
  testRateLimitDetection();
  testSha256SumsAndAssets();
  testDownloadAllowlist();
  testGitignoreHasSecrets();
  testEntitlementsTightened();
  testNoHardcodedAuthKeyId();
  testFlaskHardening();
  testCspPresent();
  testAsciiBundleNaming();
  testNoElectronUpdater();
  testZipSymlinkPolicyPresent();
  console.log('Všechny security smoke testy prošly.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
