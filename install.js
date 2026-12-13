const fs = require('fs');
const path = require('path');
const https = require('https');
const { URL } = require('url');
const { execFile } = require('child_process');
const crypto = require('crypto');

// URL k modelům (pouze GitHub Releases allowlist)
const modelUrls = {
  u2net: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx',
};

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

const MAX_REDIRECTS = 5;
const MAX_DOWNLOAD_BYTES = 250 * 1024 * 1024; // 250 MB

const modelsDir = path.join(__dirname, 'models');
if (!fs.existsSync(modelsDir)) {
  fs.mkdirSync(modelsDir, { recursive: true });
}

function assertAllowedUrl(rawUrl) {
  const u = new URL(rawUrl);
  if (u.protocol !== 'https:') {
    throw new Error(`Nepovolený protokol: ${u.protocol}`);
  }
  if (!ALLOWED_DOWNLOAD_HOSTS.has(u.hostname)) {
    throw new Error(`Nepovolený hostitel stahování: ${u.hostname}`);
  }
  return u;
}

/**
 * Bezpečné stažení přes HTTPS s allowlist hostitelů, limitem velikosti a volitelným SHA-256.
 * Redirecty se followují jen na allowlist hostitele.
 */
function downloadFile(url, dest, { expectedSha256 = null } = {}) {
  return new Promise((resolve, reject) => {
    let redirects = 0;

    const requestOnce = (currentUrl) => {
      let parsed;
      try {
        parsed = assertAllowedUrl(currentUrl);
      } catch (err) {
        reject(err);
        return;
      }

      console.log(`Stahuji model z: ${parsed.origin}${parsed.pathname}`);
      const file = fs.createWriteStream(dest);
      const hash = crypto.createHash('sha256');
      let downloaded = 0;

      const cleanup = () => {
        try {
          file.close();
        } catch {
          /* ignore */
        }
        fs.unlink(dest, () => {});
      };

      const req = https.get(parsed, (response) => {
        const status = response.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status)) {
          response.resume();
          file.close();
          fs.unlink(dest, () => {});
          const loc = response.headers.location;
          if (!loc || redirects >= MAX_REDIRECTS) {
            reject(new Error('Příliš mnoho nebo chybějící redirect'));
            return;
          }
          redirects += 1;
          const next = new URL(loc, parsed).toString();
          requestOnce(next);
          return;
        }

        if (status !== 200) {
          cleanup();
          reject(new Error(`Chyba při stahování: ${status}`));
          return;
        }

        response.on('data', (chunk) => {
          downloaded += chunk.length;
          if (downloaded > MAX_DOWNLOAD_BYTES) {
            response.destroy();
            cleanup();
            reject(new Error('Stažený soubor překročil maximální velikost'));
            return;
          }
          hash.update(chunk);
          const total = parseInt(response.headers['content-length'] || '0', 10);
          if (total > 0) {
            const percent = ((downloaded / total) * 100).toFixed(2);
            process.stdout.write(
              `Staženo: ${percent}% (${(downloaded / 1024 / 1024).toFixed(2)} MB)\r`,
            );
          }
        });

        response.pipe(file);

        file.on('finish', () => {
          file.close(() => {
            const digest = hash.digest('hex');
            if (expectedSha256 && digest.toLowerCase() !== expectedSha256.toLowerCase()) {
              fs.unlink(dest, () => {});
              reject(new Error('SHA-256 modelu neodpovídá očekávané hodnotě'));
              return;
            }
            console.log(`\nModel byl úspěšně stažen do: ${dest}`);
            if (expectedSha256) console.log(`SHA-256 OK: ${digest}`);
            resolve({ sha256: digest });
          });
        });
      });

      req.on('error', (err) => {
        cleanup();
        reject(err);
      });
    };

    requestOnce(url);
  });
}

function checkModelInUserHome(modelName) {
  const homeDir = process.env.HOME || process.env.USERPROFILE;
  const modelPath = path.join(homeDir, '.u2net', `${modelName}.onnx`);
  return fs.existsSync(modelPath) ? modelPath : null;
}

function runExecFile(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

async function checkPython() {
  try {
    const { stdout } = await runExecFile('python3', ['--version']);
    console.log(`Nalezen ${stdout.trim()}`);
    return stdout.trim();
  } catch (error) {
    console.error('Python není nainstalován nebo není dostupný v příkazové řádce.');
    console.error('Pro správné fungování aplikace je potřeba Python 3.7 nebo novější.');
    console.error('Nainstalujte Python z https://www.python.org/downloads/');
    throw error;
  }
}

async function checkPackages() {
  const requirements = path.join(__dirname, 'requirements.txt');
  if (!fs.existsSync(requirements)) {
    throw new Error('Chybí requirements.txt');
  }
  console.log('Instalují se Python balíčky z requirements.txt (přesné verze)...');
  try {
    await runExecFile('pip3', ['install', '--disable-pip-version-check', '-r', requirements]);
    console.log('Python balíčky byly úspěšně nainstalovány / ověřeny.');
  } catch (error) {
    console.error('Nepodařilo se nainstalovat potřebné Python balíčky.');
    console.error('Nainstalujte je ručně: pip3 install -r requirements.txt');
    throw error;
  }
}

async function install() {
  try {
    console.log('Kontrola prostředí pro aplikaci Odstranění pozadí...');
    await checkPython();
    await checkPackages();
    console.log('Kontrola prostředí byla dokončena. Aplikace je připravena k použití.');
    console.log('Pro spuštění aplikace použijte příkaz:');
    console.log('npm start');
  } catch (error) {
    console.error('Chyba při kontrole prostředí:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  install();
}

module.exports = { downloadFile, assertAllowedUrl, modelUrls, checkModelInUserHome };
