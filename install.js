const fs = require('fs');
const path = require('path');
const https = require('https');
const { exec } = require('child_process');

// URL k modelům
const modelUrls = {
    'u2net': 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx',
};

// Adresář pro modely
const modelsDir = path.join(__dirname, 'models');
if (!fs.existsSync(modelsDir)) {
    fs.mkdirSync(modelsDir, { recursive: true });
}

// Funkce pro stažení souboru
function downloadFile(url, dest) {
    return new Promise((resolve, reject) => {
        const file = fs.createWriteStream(dest);
        console.log(`Stahuji model z: ${url}`);

        https.get(url, (response) => {
            if (response.statusCode !== 200) {
                reject(new Error(`Chyba při stahování: ${response.statusCode}`));
                return;
            }

            response.pipe(file);
            let downloaded = 0;
            const total = parseInt(response.headers['content-length'] || 0);

            response.on('data', (chunk) => {
                downloaded += chunk.length;
                if (total > 0) {
                    const percent = (downloaded / total * 100).toFixed(2);
                    process.stdout.write(`Staženo: ${percent}% (${(downloaded / 1024 / 1024).toFixed(2)} MB)\r`);
                }
            });

            file.on('finish', () => {
                file.close();
                console.log(`\nModel byl úspěšně stažen do: ${dest}`);
                resolve();
            });
        }).on('error', (err) => {
            fs.unlink(dest, () => {}); // Smazat neúplný soubor
            reject(err);
        });
    });
}

// Zjistíme, zda model již existuje v domovském adresáři uživatele
function checkModelInUserHome(modelName) {
    const homeDir = process.env.HOME || process.env.USERPROFILE;
    const modelPath = path.join(homeDir, '.u2net', `${modelName}.onnx`);
    
    return fs.existsSync(modelPath) ? modelPath : null;
}

// Funkce pro kontrolu instalace Pythonu
function checkPython() {
    return new Promise((resolve, reject) => {
        exec('python3 --version', (error, stdout, stderr) => {
            if (error) {
                console.error('Python není nainstalován nebo není dostupný v příkazové řádce.');
                console.error('Pro správné fungování aplikace je potřeba Python 3.7 nebo novější.');
                console.error('Nainstalujte Python z https://www.python.org/downloads/');
                reject(error);
                return;
            }
            
            const version = stdout.trim();
            console.log(`Nalezen ${version}`);
            resolve(version);
        });
    });
}

// Funkce pro kontrolu instalace potřebných Python balíčků
function checkPackages() {
    return new Promise((resolve, reject) => {
        exec('pip3 list', (error, stdout, stderr) => {
            if (error) {
                console.error('Nepodařilo se zkontrolovat nainstalované Python balíčky.');
                reject(error);
                return;
            }
            
            const packages = stdout.toLowerCase();
            const hasRembg = packages.includes('rembg');
            const hasPillow = packages.includes('pillow');
            
            if (!hasRembg || !hasPillow) {
                console.log('Instalují se potřebné Python balíčky...');
                
                exec('pip3 install rembg Pillow', (error, stdout, stderr) => {
                    if (error) {
                        console.error('Nepodařilo se nainstalovat potřebné Python balíčky.');
                        console.error('Nainstalujte je ručně pomocí příkazu:');
                        console.error('pip3 install rembg Pillow');
                        reject(error);
                        return;
                    }
                    
                    console.log('Python balíčky byly úspěšně nainstalovány.');
                    resolve();
                });
            } else {
                console.log('Potřebné Python balíčky jsou již nainstalovány.');
                resolve();
            }
        });
    });
}

// Hlavní funkce instalace
async function install() {
    try {
        console.log('Kontrola prostředí pro aplikaci Odstranění pozadí...');
        
        // Kontrola Pythonu
        await checkPython();
        
        // Kontrola balíčků
        await checkPackages();
        
        console.log('Kontrola prostředí byla dokončena. Aplikace je připravena k použití.');
        console.log('Pro spuštění aplikace použijte příkaz:');
        console.log('npm start');
    } catch (error) {
        console.error('Chyba při kontrole prostředí:', error);
        process.exit(1);
    }
}

// Spustit instalaci
install(); 