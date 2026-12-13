/**
 * Copyright (c) 2025 Tomáš Samek
 * Všechna práva vyhrazena.
 *
 * Tento software je chráněn autorským právem a je poskytován pod licencí.
 * Jakékoliv kopírování, modifikace, distribuce nebo použití bez předchozího
 * písemného souhlasu je zakázáno.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),

  registerDroppedFile: (filePath) => ipcRenderer.invoke('register-dropped-file', filePath),

  processImage: (tokenOrPath, params) =>
    ipcRenderer.invoke('process-image', tokenOrPath, params),

  saveFileDialog: (imageData) => ipcRenderer.invoke('save-file-dialog', imageData),

  onUpdateStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  },

  onUpdateProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('update-progress', listener);
    return () => ipcRenderer.removeListener('update-progress', listener);
  },
});
