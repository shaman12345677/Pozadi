/**
 * Copyright (c) 2025 Tomáš Samek
 * Všechna práva vyhrazena.
 *
 * Tento software je chráněn autorským právem a je poskytován pod licencí.
 * Jakékoliv kopírování, modifikace, distribuce nebo použití bez předchozího
 * písemného souhlasu je zakázáno.
 */

const { ipcRenderer } = require('electron');

let originalImageData = null;
let processedImageData = null;

const loadButton = document.getElementById('loadButton');
const processButton = document.getElementById('processButton');
const saveButton = document.getElementById('saveButton');
const originalPreview = document.getElementById('originalPreview');
const processedPreview = document.getElementById('processedPreview');
const status = document.getElementById('status');

function showStatus(message, type = '') {
    status.textContent = message;
    status.className = type;
}

function updatePreview(container, imageData, placeholder) {
    container.innerHTML = '';
    if (imageData) {
        const img = document.createElement('img');
        img.src = `data:image/png;base64,${imageData}`;
        container.appendChild(img);
    } else {
        const placeholderDiv = document.createElement('div');
        placeholderDiv.className = 'placeholder';
        placeholderDiv.textContent = placeholder;
        container.appendChild(placeholderDiv);
    }
}

async function loadImage() {
    try {
        const result = await ipcRenderer.invoke('open-file-dialog');
        if (!result.canceled) {
            originalImageData = result.imageData;
            updatePreview(originalPreview, originalImageData, 'Přetáhněte sem obrázek nebo klikněte na tlačítko Načíst');
            processButton.disabled = false;
            processedImageData = null;
            updatePreview(processedPreview, null, 'Zde se zobrazí výsledek');
            saveButton.disabled = true;
            showStatus('Obrázek byl úspěšně načten', 'success');
        }
    } catch (error) {
        showStatus(`Chyba při načítání obrázku: ${error.message}`, 'error');
    }
}

async function processImage() {
    try {
        showStatus('Zpracovávám obrázek...');
        processButton.disabled = true;
        
        const result = await ipcRenderer.invoke('process-image', originalImageData);
        processedImageData = result;
        updatePreview(processedPreview, processedImageData, 'Zde se zobrazí výsledek');
        saveButton.disabled = false;
        showStatus('Pozadí bylo úspěšně odstraněno', 'success');
    } catch (error) {
        showStatus(`Chyba při zpracování obrázku: ${error.message}`, 'error');
    } finally {
        processButton.disabled = false;
    }
}

async function saveImage() {
    try {
        if (!processedImageData) {
            throw new Error('Není k dispozici žádný zpracovaný obrázek');
        }
        
        const result = await ipcRenderer.invoke('save-file-dialog', processedImageData);
        if (result.success) {
            showStatus('Obrázek byl úspěšně uložen', 'success');
        }
    } catch (error) {
        showStatus(`Chyba při ukládání obrázku: ${error.message}`, 'error');
    }
}

// Event listeners pro tlačítka
loadButton.addEventListener('click', loadImage);
processButton.addEventListener('click', processImage);
saveButton.addEventListener('click', saveImage);

// Drag and drop funkcionalita
function handleDragOver(e) {
    e.preventDefault();
    e.stopPropagation();
    originalPreview.classList.add('drag-over');
}

function handleDragLeave(e) {
    e.preventDefault();
    e.stopPropagation();
    originalPreview.classList.remove('drag-over');
}

async function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    originalPreview.classList.remove('drag-over');

    const files = e.dataTransfer.files;
    if (files.length > 0) {
        try {
            const result = await ipcRenderer.invoke('handle-dropped-file', files[0].path);
            if (result.imageData) {
                originalImageData = result.imageData;
                updatePreview(originalPreview, originalImageData, 'Přetáhněte sem obrázek nebo klikněte na tlačítko Načíst');
                processButton.disabled = false;
                processedImageData = null;
                updatePreview(processedPreview, null, 'Zde se zobrazí výsledek');
                saveButton.disabled = true;
                showStatus('Obrázek byl úspěšně načten', 'success');
            }
        } catch (error) {
            showStatus(`Chyba při načítání obrázku: ${error.message}`, 'error');
        }
    }
}

// Přidání event listenerů pro drag and drop
originalPreview.addEventListener('dragover', handleDragOver);
originalPreview.addEventListener('dragleave', handleDragLeave);
originalPreview.addEventListener('drop', handleDrop); 