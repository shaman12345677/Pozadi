# Odstranění Pozadí

Desktopová aplikace pro odstranění pozadí z obrázků pomocí umělé inteligence. Vytvořeno s Electron a Python.

## Copyright

Copyright (c) 2025 Tomáš Samek. Všechna práva vyhrazena.

Tento software je chráněn autorským právem a je poskytován pod licencí.
Jakékoliv kopírování, modifikace, distribuce nebo použití bez předchozího
písemného souhlasu je zakázáno.

## Funkce

- Odstranění pozadí z obrázků pomocí AI modelu
- Podpora formátů JPG a PNG
- Nastavitelné parametry pro optimální výsledky
- Uložení výsledků do průhledného PNG
- Využití vícejádrového procesoru a Neural Engine na Apple Silicon (M-series)

## Požadavky

- Node.js 16+ 
- Python 3.8+
- Knihovny rembg, Pillow, onnxruntime (instalují se automaticky)

## Vývoj

```bash
# Instalace Node.js závislostí
npm install

# Instalace Python závislostí
pip install -r requirements.txt

# Spuštění aplikace v režimu vývoje
npm start
```

## Build aplikace

Pro build aplikace můžete použít následující příkazy:

```bash
# Build pro aktuální platformu
npm run build

# Build pro macOS
npm run build-mac

# Build pro Windows
npm run build-win

# Build pro Linux
npm run build-linux
```

## Postup při instalaci (pro uživatele)

1. Stáhněte a nainstalujte aplikaci
2. Při prvním spuštění se automaticky nainstalují potřebné Python závislosti
3. Poté můžete aplikaci používat pro odstranění pozadí z obrázků

## Licence

Proprietary - Všechna práva vyhrazena 