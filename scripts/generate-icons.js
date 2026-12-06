const icongen = require('icon-gen');
const path = require('path');
const fs = require('fs');

// Zajistit existenci vstupního adresáře
const buildDir = path.join(__dirname, '..', 'build');
if (!fs.existsSync(buildDir)) {
  fs.mkdirSync(buildDir, { recursive: true });
}

const svgPath = path.join(buildDir, 'icon.svg');

// Kontrola existence SVG souboru
if (!fs.existsSync(svgPath)) {
  console.error(`SVG ikona nebyla nalezena: ${svgPath}`);
  process.exit(1);
}

// Možnosti pro macOS (.icns)
const macOptions = {
  modes: ['icns'],
  names: {
    icns: 'icon'
  },
  report: true
};

// Možnosti pro Windows (.ico)
const winOptions = {
  modes: ['ico'],
  names: {
    ico: 'icon'
  },
  report: true
};

// Možnosti pro Linux (.png sady)
const linuxOptions = {
  modes: ['png'],
  names: {
    png: 'icon'
  },
  report: true,
  sizes: [16, 24, 32, 48, 64, 128, 256, 512, 1024]  // Velikosti pro Linux
};

// Generovat ikony pro všechny platformy
async function generateIcons() {
  try {
    console.log('Generuji ikony pro macOS (.icns)...');
    await icongen(svgPath, buildDir, macOptions);
    
    console.log('Generuji ikony pro Windows (.ico)...');
    await icongen(svgPath, buildDir, winOptions);
    
    console.log('Generuji ikony pro Linux (.png)...');
    await icongen(svgPath, buildDir, linuxOptions);
    
    console.log('Ikony byly úspěšně vygenerovány!');
  } catch (error) {
    console.error('Chyba při generování ikon:', error);
    process.exit(1);
  }
}

// Spustit generování
generateIcons(); 