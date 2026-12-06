const fs = require('fs');
const path = require('path');
const { Rembg } = require('rembg-node');
const sharp = require('sharp');

async function testRemoveBackground() {
    try {
        console.log('Začínám test odstranění pozadí');
        
        // Načtení vstupního souboru
        const inputPath = path.join(__dirname, 'test-input.jpg');
        if (!fs.existsSync(inputPath)) {
            console.error('Vstupní soubor neexistuje. Vytvořte nejprve soubor test-input.jpg');
            return;
        }
        
        console.log('Načítám vstupní obrázek:', inputPath);
        const inputBuffer = fs.readFileSync(inputPath);
        const inputImage = sharp(inputBuffer);
        
        // Vytvoření instance Rembg
        console.log('Inicializuji Rembg...');
        const rembg = new Rembg({
            logging: true
        });
        
        // Odstranění pozadí
        console.log('Odstraňuji pozadí...');
        const output = await rembg.remove(inputImage);
        
        // Uložení výstupního souboru
        const outputPath = path.join(__dirname, 'test-output.png');
        console.log('Ukládám výstupní obrázek:', outputPath);
        await output.png().toFile(outputPath);
        
        console.log('Test úspěšně dokončen. Výsledek uložen do:', outputPath);
    } catch (error) {
        console.error('Test selhal s chybou:', error);
    }
}

testRemoveBackground(); 