// Tento skript se spustí po zabalení aplikace, ale před vytvořením instalačního balíčku
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

/**
 * Funkce volaná electron-builderem po zabalení aplikace
 */
exports.default = async function(context) {
  console.log('Spouštím after-pack script...');
  try {
    // Bez shellu — žádná interpolace do sh -c
    execFileSync('xattr', ['-cr', context.appOutDir], { stdio: 'ignore' });
  } catch {
    // xattr na čistém výstupu nemusí co mazat
  }
  
  // Zjistíme cílový adresář, kde je zabalená aplikace
  const appOutDir = context.appOutDir;
  console.log(`Aplikace zabalena do: ${appOutDir}`);
  
  // Cesty k resources adresáři, kde jsou umístěny naše extraResources
  let resourcesDir;
  
  if (process.platform === 'darwin') {
    // macOS
    resourcesDir = path.join(appOutDir, 'Odstranění Pozadí.app', 'Contents', 'Resources');
  } else {
    // Windows, Linux
    resourcesDir = path.join(appOutDir, 'resources');
  }
  
  if (!fs.existsSync(resourcesDir)) {
    console.error(`Resources adresář nebyl nalezen: ${resourcesDir}`);
    return;
  }
  
  // Kontrolujeme, že je tam náš Python skript a requirements.txt
  const pythonScript = path.join(resourcesDir, 'remove_bg.py');
  const requirementsFile = path.join(resourcesDir, 'requirements.txt');
  
  if (!fs.existsSync(pythonScript)) {
    console.error(`Python skript nebyl nalezen: ${pythonScript}`);
    return;
  }
  
  if (!fs.existsSync(requirementsFile)) {
    console.error(`Requirements soubor nebyl nalezen: ${requirementsFile}`);
    return;
  }
  
  console.log('Všechny potřebné soubory byly nalezeny.');
  console.log('After-pack skript dokončen.');
};
