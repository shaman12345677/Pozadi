/**
 * Legacy soubor — UI běží z index.html + preload.js.
 * Záměrně nepoužívá require('electron') / ipcRenderer (nodeIntegration je vypnuté).
 * Ponecháno jen kvůli historii; není v build.files.
 */
console.warn('renderer.js není aktivní. Použijte index.html a window.electronAPI.');
