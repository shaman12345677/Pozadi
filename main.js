/**
 * Copyright (c) 2025 Tomáš Samek
 * Všechna práva vyhrazena.
 *
 * Tento software je chráněn autorským právem a je poskytován pod licencí.
 * Jakékoliv kopírování, modifikace, distribuce nebo použití bez předchozího
 * písemného souhlasu je zakázáno.
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { setupAutoUpdater, scheduleUpdateCheck, addUpdateMenu } = require('./updater');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const os = require('os');

// Získání správné cesty k Python skriptu - v produkci bude v resources adresáři
function getResourcePath(filename) {
  // V produkčním prostředí používáme Resources adresář, v dev prostředí aktuální adresář
  return app.isPackaged 
    ? path.join(process.resourcesPath, filename)
    : path.join(__dirname, filename);
}

// Cesta k pythonovému skriptu
const pythonScriptPath = getResourcePath('remove_bg.py');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');
  mainWindow.setTitle('Odstranění pozadí');
  
  // Pro vývoj otevře vývojářské nástroje
  // mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
  createWindow();
  setupAutoUpdater();
  addUpdateMenu();
  scheduleUpdateCheck();
  
  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

// Otevře dialog pro výběr obrázku
ipcMain.handle('open-file-dialog', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [
        { name: 'Obrázky', extensions: ['jpg', 'jpeg', 'png'] }
      ]
    });
    
    if (result.canceled) {
      return { success: false, message: 'Výběr souboru byl zrušen' };
    }
    
    return { success: true, filePath: result.filePaths[0] };
  } catch (error) {
    console.error('Chyba při otevírání dialogu:', error);
    return { success: false, error: error.message };
  }
});

// Zpracuje obrázek pro odstranění pozadí
ipcMain.handle('process-image', async (event, filePath, params) => {
  try {
    const result = await processImage(filePath, params);
    return result;
  } catch (error) {
    console.error('Chyba při zpracování obrázku:', error);
    return { success: false, error: error.message };
  }
});

// Otevře dialog pro uložení obrázku
ipcMain.handle('save-file-dialog', async (event, imageData) => {
  try {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Uložit obrázek bez pozadí',
      defaultPath: path.join(app.getPath('downloads'), 'obrazek_bez_pozadi.png'),
      filters: [
        { name: 'PNG obrázky', extensions: ['png'] }
      ]
    });
    
    if (result.canceled) {
      return { success: false, message: 'Ukládání bylo zrušeno' };
    }
    
    // Převedení base64 na buffer a uložení do souboru
    const base64Data = imageData.replace(/^data:image\/png;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    
    fs.writeFileSync(result.filePath, buffer);
    return { success: true, filePath: result.filePath };
  } catch (error) {
    console.error('Chyba při ukládání souboru:', error);
    return { success: false, error: error.message };
  }
});

// Funkce pro zpracování obrázku pomocí Python skriptu
async function processImage(inputPath, params = {}) {
  return new Promise((resolve, reject) => {
    // Vytvoření dočasného adresáře pro výstupní soubor
    const tempDir = path.join(os.tmpdir(), 'background-remover');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    
    // Generování názvu pro výstupní soubor
    const outputFileName = `output_${Date.now()}.png`;
    const outputPath = path.join(tempDir, outputFileName);
    
    console.log('Zpracovávám obrázek:', inputPath);
    console.log('Výstupní soubor:', outputPath);
    console.log('Python skript:', pythonScriptPath);
    
    // Kontrola existence Python skriptu
    if (!fs.existsSync(pythonScriptPath)) {
      const errorMsg = `Python skript nebyl nalezen na cestě: ${pythonScriptPath}`;
      console.error(errorMsg);
      mainWindow.webContents.send('update-status', { message: errorMsg, type: 'error' });
      return reject(new Error(errorMsg));
    }
    
    // Připrava parametrů jako JSON řetězec
    const paramsStr = JSON.stringify(params);
    
    // Spuštění Python skriptu
    mainWindow.webContents.send('update-status', { message: 'Spouštím proces odstranění pozadí...' });
    
    let pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    
    // V produkčním prostředí můžeme potřebovat cestu k Python interpretu
    if (app.isPackaged) {
      console.log('Aplikace běží v produkčním režimu, používáme Python skript z resources');
    }
    
    let pythonProcess;
    pythonProcess = spawn(pythonCmd, [pythonScriptPath, inputPath, outputPath, paramsStr]);
    
    let stdoutData = '';
    let stderrData = '';
    
    // Poslouchání na výstup z Python procesu
    pythonProcess.stdout.on('data', (data) => {
      const output = data.toString();
      console.log('Python stdout:', output);
      stdoutData += output;
      
      // Kontrola, zda výstup obsahuje informaci o průběhu
      const progressMatch = output.match(/PROGRESS: (\d+)%/);
      if (progressMatch && progressMatch[1]) {
        const progress = parseInt(progressMatch[1], 10);
        mainWindow.webContents.send('update-progress', progress);
        mainWindow.webContents.send('update-status', { message: `Zpracování obrázku: ${progress}%` });
      } 
      // Kontrola, zda výstup obsahuje další zajímavé informace
      else if (output.includes('Odstraňování pozadí')) {
        mainWindow.webContents.send('update-status', { message: 'Odstraňování pozadí...' });
      } 
      else if (output.includes('Inicializace modelu')) {
        mainWindow.webContents.send('update-status', { message: 'Inicializace modelu...' });
      }
      else if (output.includes('Aplikuji model')) {
        mainWindow.webContents.send('update-status', { message: 'Aplikuji model na obrázek...' });
      }
      else if (output.includes('Ukládám výsledek')) {
        mainWindow.webContents.send('update-status', { message: 'Ukládám výsledek...' });
      }
    });
    
    pythonProcess.stderr.on('data', (data) => {
      const errorOutput = data.toString();
      console.error('Python stderr:', errorOutput);
      stderrData += errorOutput;
      mainWindow.webContents.send('update-status', { message: `Chyba: ${errorOutput.trim()}`, type: 'error' });
    });
    
    pythonProcess.on('close', (code) => {
      console.log(`Python proces ukončen s kódem: ${code}`);
      
      if (code === 0) {
        // Úspěšné dokončení
        try {
          // Kontrola, zda byl vytvořen výstupní soubor
          if (fs.existsSync(outputPath)) {
            // Kontrola, zda máme JSON výstup s base64 daty
            try {
              // Pokusme se najít JSON v stdout
              const jsonMatch = stdoutData.match(/{.*}/s);
              if (jsonMatch) {
                const result = JSON.parse(jsonMatch[0]);
                if (result.success && result.data) {
                  // Máme base64 data přímo z Python skriptu
                  mainWindow.webContents.send('update-status', { message: 'Zpracování dokončeno' });
                  mainWindow.webContents.send('update-progress', 100);
                  resolve({
                    success: true,
                    data: result.data,
                    message: 'Pozadí úspěšně odstraněno'
                  });
                  return;
                }
              }
            } catch (jsonError) {
              console.warn('Nepodařilo se analyzovat JSON z výstupu:', jsonError);
            }
            
            // Pokud nemáme data z JSON, načteme soubor
            const outputData = fs.readFileSync(outputPath);
            const base64Data = outputData.toString('base64');
            
            mainWindow.webContents.send('update-status', { message: 'Zpracování dokončeno' });
            mainWindow.webContents.send('update-progress', 100);
            resolve({
              success: true,
              data: base64Data,
              message: 'Pozadí úspěšně odstraněno'
            });
          } else {
            throw new Error('Výstupní soubor nebyl vytvořen.');
          }
        } catch (err) {
          console.error('Chyba při čtení výstupního souboru:', err);
          mainWindow.webContents.send('update-status', { message: 'Chyba při čtení výstupního souboru', type: 'error' });
          reject(new Error(`Chyba při zpracování výstupu: ${err.message}`));
        }
      } else {
        // Chyba v Python skriptu
        mainWindow.webContents.send('update-status', { message: 'Chyba při zpracování obrázku', type: 'error' });
        mainWindow.webContents.send('update-progress', 0);
        reject(new Error(`Chyba při zpracování obrázku: ${stderrData || 'Neznámá chyba'}`));
      }
    });
    
    // Ošetření případného selhání spuštění procesu
    pythonProcess.on('error', (err) => {
      console.error('Chyba při spouštění Python procesu:', err);
      mainWindow.webContents.send('update-status', { message: `Chyba při spouštění Python procesu: ${err.message}`, type: 'error' });
      reject(new Error(`Chyba při spouštění Python procesu: ${err.message}`));
    });
  });
}