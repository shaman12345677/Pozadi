/**
 * Copyright (c) 2025 Tomáš Samek
 * Všechna práva vyhrazena.
 *
 * Tento software je chráněn autorským právem a je poskytován pod licencí.
 * Jakékoliv kopírování, modifikace, distribuce nebo použití bez předchozího
 * písemného souhlasu je zakázáno.
 */

const { contextBridge, ipcRenderer } = require('electron');

// Vystavení API pro renderer proces
contextBridge.exposeInMainWorld('electronAPI', {
  // Otevření dialogu pro výběr souboru
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  
  // Zpracování obrázku
  processImage: (filePath, params) => ipcRenderer.invoke('process-image', filePath, params),
  
  // Uložení obrázku
  saveFileDialog: (imageData) => ipcRenderer.invoke('save-file-dialog', imageData),
  
  // Události pro aktualizaci stavu
  onUpdateStatus: (callback) => {
    ipcRenderer.on('update-status', (_, status) => callback(status));
    return () => ipcRenderer.removeListener('update-status', callback);
  },
  
  // Události pro aktualizaci průběhu
  onUpdateProgress: (callback) => {
    ipcRenderer.on('update-progress', (_, progress) => callback(progress));
    return () => ipcRenderer.removeListener('update-progress', callback);
  }
}); 