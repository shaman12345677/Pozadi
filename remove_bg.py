#!/usr/bin/env python3
# -*- coding: utf-8 -*-
#
# Copyright (c) 2025 Tomáš Samek
# Všechna práva vyhrazena.
#
# Tento software je chráněn autorským právem a je poskytován pod licencí.
# Jakékoliv kopírování, modifikace, distribuce nebo použití bez předchozího
# písemného souhlasu je zakázáno.

import sys
import os
import json
import base64
from PIL import Image
from rembg import remove, new_session
import io
import traceback
import time
import threading
import multiprocessing
import platform

# Nastavení pro optimální výkon na Apple Silicon (M-series)
def optimize_for_apple_silicon():
    if platform.system() == 'Darwin' and platform.processor() == 'arm':
        try:
            # Optimalizace pro M-series čipy
            os.environ['ONNX_PROVIDER'] = 'CoreMLExecutionProvider,CPUExecutionProvider'
            print("Detekován Apple Silicon, používám CoreML optimalizace", flush=True)
            return True
        except Exception as e:
            print(f"Varování: Nepodařilo se optimalizovat pro Apple Silicon: {e}", flush=True)
    return False

# Nastavení počtu vláken pro maximální paralelizaci
def set_optimal_threads():
    try:
        cpu_count = multiprocessing.cpu_count()
        # Nastavení optimálního počtu vláken pro ONNX Runtime
        os.environ['OMP_NUM_THREADS'] = str(cpu_count)
        os.environ['OMP_WAIT_POLICY'] = 'ACTIVE'
        os.environ['OMP_PROC_BIND'] = 'CLOSE'
        print(f"Nastaveno využití {cpu_count} CPU jader pro paralelní zpracování", flush=True)
        return cpu_count
    except:
        print("Varování: Nepodařilo se optimálně nastavit využití vláken", flush=True)
        return None

# Třída pro sledování a reportování průběhu
class ProgressReporter:
    def __init__(self, total_steps=100):
        self.total_steps = total_steps
        self.current_step = 0
        self.lock = threading.Lock()
        self.running = True
        self.last_report_time = 0
        self.report_interval = 0.1  # sekundy mezi reporty

    def start(self):
        """Spustí vlákno pro sledování průběhu"""
        self.thread = threading.Thread(target=self._report_progress)
        self.thread.daemon = True
        self.thread.start()

    def stop(self):
        """Zastaví reportování průběhu"""
        self.running = False
        if hasattr(self, 'thread'):
            self.thread.join(timeout=1)

    def update(self, step=None, increment=None):
        """Aktualizuje aktuální krok"""
        with self.lock:
            if step is not None:
                self.current_step = min(step, self.total_steps)
            elif increment is not None:
                self.current_step = min(self.current_step + increment, self.total_steps)
            
            # Okamžitě reportovat, pokud je to první nebo poslední krok
            if self.current_step == 0 or self.current_step >= self.total_steps:
                self._report_now()

    def _report_now(self):
        """Okamžitě reportuje aktuální průběh"""
        percentage = min(100, int((self.current_step / self.total_steps) * 100))
        print(f"PROGRESS: {percentage}%", flush=True)
        self.last_report_time = time.time()

    def _report_progress(self):
        """Pravidelně reportuje průběh"""
        while self.running:
            current_time = time.time()
            with self.lock:
                if current_time - self.last_report_time >= self.report_interval:
                    self._report_now()
            time.sleep(0.05)  # Krátká pauza pro snížení zatížení CPU

def remove_background(input_path, output_path, params=None):
    """
    Odstraní pozadí z obrázku pomocí knihovny rembg
    
    params může obsahovat:
        - model_name: název modelu (u2net, u2netp, u2net_human_seg, silueta, ...)
        - alpha_matting: zda použít alpha matting pro lepší detaily
        - alpha_matting_foreground_threshold: práh pro popředí (0-255)
        - alpha_matting_background_threshold: práh pro pozadí (0-255)
        - alpha_matting_erode_size: velikost eroze pro alpha matting
    """
    # Optimalizace před spuštěním hlavního procesu
    is_apple_silicon = optimize_for_apple_silicon()
    cpu_cores = set_optimal_threads()
    
    progress = ProgressReporter(total_steps=100)
    try:
        # Výchozí hodnoty parametrů + whitelist modelů (žádné libovolné stahování)
        ALLOWED_MODELS = {
            "u2net",
            "u2netp",
            "u2net_human_seg",
            "silueta",
            "isnet-general-use",
        }
        model_name = "u2net"
        alpha_matting = False
        alpha_matting_foreground_threshold = 240
        alpha_matting_background_threshold = 10
        alpha_matting_erode_size = 10
        
        # Načíst parametry, pokud byly poskytnuty
        if params:
            requested = params.get("model_name", model_name)
            if requested not in ALLOWED_MODELS:
                raise ValueError(f"Nepovolený model: {requested}")
            model_name = requested
            alpha_matting = bool(params.get("alpha_matting", alpha_matting))
            def _clamp_byte(value, default):
                try:
                    n = int(value)
                except (TypeError, ValueError):
                    return default
                return max(0, min(255, n))
            alpha_matting_foreground_threshold = _clamp_byte(
                params.get("alpha_matting_foreground_threshold", alpha_matting_foreground_threshold),
                240,
            )
            alpha_matting_background_threshold = _clamp_byte(
                params.get("alpha_matting_background_threshold", alpha_matting_background_threshold),
                10,
            )
            try:
                erode = int(params.get("alpha_matting_erode_size", alpha_matting_erode_size))
            except (TypeError, ValueError):
                erode = 10
            alpha_matting_erode_size = max(0, min(30, erode))
        
        # Inicializace průběhu a spuštění reportování
        progress.update(0)
        progress.start()
        
        # Kontrola existence vstupního souboru
        if not os.path.exists(input_path):
            progress.stop()
            raise FileNotFoundError(f"Vstupní soubor nebyl nalezen: {input_path}")
            
        # Vytvoření adresáře pro výstupní soubor, pokud neexistuje
        output_dir = os.path.dirname(output_path)
        if output_dir and not os.path.exists(output_dir):
            os.makedirs(output_dir)
        
        # Načtení obrázku
        print(f"Načítání vstupního obrázku: {input_path}", flush=True)
        
        # Načtení a předzpracování obrázku pro optimální výkon
        with Image.open(input_path) as img:
            # Kontrola velikosti obrázku, případná optimalizace
            width, height = img.size
            print(f"Rozměry obrázku: {width}x{height} pixelů", flush=True)
            
            # Převedení do RGB/RGBA pro konzistentní zpracování
            if img.mode not in ['RGB', 'RGBA']:
                img = img.convert('RGBA')
                print(f"Obrázek převeden do formátu RGBA pro zpracování", flush=True)
            
            # Převod na bytes buffer
            buf = io.BytesIO()
            img.save(buf, format='PNG')
            input_data = buf.getvalue()
        
        progress.update(10)  # 10% - obrázek načten
        print(f"Odstraňování pozadí z obrázku: {input_path}", flush=True)
        print(f"Používám model: {model_name}", flush=True)
        
        # Vytvoření session s určeným modelem
        print(f"Inicializace modelu {model_name}...", flush=True)
        session = new_session(model_name)
        progress.update(20)  # 20% - model načten
        print(f"Model {model_name} úspěšně načten", flush=True)
        
        if is_apple_silicon:
            print("Využívám optimalizace pro Apple Silicon při zpracování", flush=True)
        if cpu_cores:
            print(f"Paralelní zpracování využívá {cpu_cores} jader procesoru", flush=True)
        
        # Odstranění pozadí se sledováním průběhu
        print(f"Začínám odstraňovat pozadí...", flush=True)
        
        # Aktualizovat průběh během zpracování
        for i in range(20, 80, 10):
            time.sleep(0.2)  # Simulace postupu
            progress.update(i)
            print(f"Zpracování obrázku: {i}% dokončeno", flush=True)
        
        # Odstranění pozadí
        print(f"Aplikuji model na obrázek...", flush=True)
        output_data = remove(
            input_data,
            session=session,
            alpha_matting=alpha_matting,
            alpha_matting_foreground_threshold=alpha_matting_foreground_threshold,
            alpha_matting_background_threshold=alpha_matting_background_threshold,
            alpha_matting_erode_size=alpha_matting_erode_size
        )
        
        progress.update(90)  # 90% - pozadí odstraněno
        print(f"Pozadí úspěšně odstraněno", flush=True)
        
        # Uložení výsledku
        print(f"Ukládám výsledek do: {output_path}", flush=True)
        with open(output_path, "wb") as output_file:
            output_file.write(output_data)
        
        progress.update(100)  # 100% - dokončeno
        print(f"Pozadí úspěšně odstraněno, výsledek uložen do: {output_path}", flush=True)
        
        # Zastavíme reportování průběhu
        progress.stop()
        
        # Vrácení výsledku jako base64 řetězec
        return base64.b64encode(output_data).decode("utf-8")
        
    except Exception as e:
        progress.stop()
        error_traceback = traceback.format_exc()
        error_message = f"Chyba při odstraňování pozadí: {str(e)}\n{error_traceback}"
        print(error_message, file=sys.stderr, flush=True)
        raise RuntimeError(error_message)

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Použití: remove_bg.py <vstupní_soubor> <výstupní_soubor> [parametry_json]", file=sys.stderr)
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    
    print(f"Spouštím odstraňování pozadí pro soubor: {input_path}", flush=True)
    print(f"Výstupní soubor bude: {output_path}", flush=True)
    
    params = None
    if len(sys.argv) > 3:
        try:
            params = json.loads(sys.argv[3])
            print(f"Použité parametry: {params}", flush=True)
        except json.JSONDecodeError as e:
            print(f"Chyba při parsování JSON parametrů: {e}", file=sys.stderr, flush=True)
            sys.exit(1)
    
    try:
        result = remove_background(input_path, output_path, params)
        # Vrátit výsledek jako base64 přes stdout
        print(json.dumps({"success": True, "data": result}), flush=True)
    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}), flush=True)
        sys.exit(1) 