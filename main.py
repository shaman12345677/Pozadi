import tkinter as tk
from tkinter import filedialog, messagebox
from PIL import Image, ImageTk
from rembg import remove
from tkinterdnd2 import DND_FILES, TkinterDnD
import os

# Globální proměnná pro root okno
ROOT = None

class DropFrame(tk.Frame):
    def __init__(self, master, text="Přetáhněte sem obrázek nebo klikněte pro výběr", *args, **kwargs):
        kwargs['bg'] = 'white'  # Nastavení bg parametru před voláním super()
        super().__init__(master, *args, **kwargs)
        
        # Vytvoření vnějšího rámu s výrazným okrajem
        self.frame = tk.Frame(self, bd=2, relief="solid", bg='#e0e0e0')
        self.frame.pack(expand=True, fill=tk.BOTH, padx=5, pady=5)
        
        # Vnitřní bílý rámeček
        self.inner = tk.Frame(self.frame, bd=1, relief="solid", bg='white')
        self.inner.pack(expand=True, fill=tk.BOTH, padx=2, pady=2)
        
        # Ikona pro přetažení
        self.drag_icon = tk.Label(self.inner, 
                                text="⬇️",
                                font=('Arial', 48),
                                bg='white')
        self.drag_icon.pack(pady=(20,0))
        
        # Text
        self.label = tk.Label(self.inner, 
                            text=text,
                            font=('Arial', 14),
                            bg='white',
                            fg='#333333',
                            wraplength=300)
        self.label.pack(pady=20)
        
        # Canvas pro obrázek s okrajem
        self.canvas = tk.Canvas(self.inner, 
                              bg='white',
                              bd=1,
                              relief="solid",
                              width=400,
                              height=400,
                              highlightthickness=1,
                              highlightbackground='#e0e0e0')
        self.canvas.pack(expand=True, padx=10, pady=10)

class OdstraneniPozadiApp:
    def __init__(self, root):
        global ROOT
        ROOT = root
        self.root = root
        self.root.title("Odstranění pozadí")
        self.root.geometry("1200x800")
        self.root.configure(bg='white')
        
        # Hlavní kontejner
        self.main_frame = tk.Frame(self.root, bg='white')
        self.main_frame.pack(expand=True, fill=tk.BOTH, padx=20, pady=20)
        
        # Horní panel s tlačítky
        self.btn_frame = tk.Frame(self.main_frame, bg='white')
        self.btn_frame.pack(fill=tk.X, pady=(0, 20))
        
        self.btn_load = tk.Button(self.btn_frame, 
                                text="Načíst obrázek",
                                command=self.load_image,
                                font=('Arial', 12, 'bold'),
                                bg='#4CAF50',
                                fg='white',
                                padx=20, 
                                pady=10,
                                cursor="hand2")
        self.btn_load.pack(side=tk.LEFT, padx=5)
        
        self.btn_process = tk.Button(self.btn_frame,
                                   text="Odstranit pozadí",
                                   command=self.process_image,
                                   state=tk.DISABLED,
                                   font=('Arial', 12, 'bold'),
                                   bg='#2196F3',
                                   fg='white',
                                   padx=20,
                                   pady=10,
                                   cursor="hand2")
        self.btn_process.pack(side=tk.LEFT, padx=5)
        
        # Frame pro obrázky
        self.image_frame = tk.Frame(self.main_frame, bg='white')
        self.image_frame.pack(expand=True, fill=tk.BOTH)
        
        # Levý panel - originál
        self.left_frame = tk.LabelFrame(self.image_frame,
                                      text="Původní obrázek",
                                      font=('Arial', 12, 'bold'),
                                      bg='white',
                                      fg='#333333',
                                      padx=10,
                                      pady=10)
        self.left_frame.pack(side=tk.LEFT, expand=True, fill=tk.BOTH, padx=10)
        
        self.drop_frame_original = DropFrame(self.left_frame,
                                           text="Přetáhněte sem obrázek\nnebo klikněte pro výběr",
                                           bg='white')
        self.drop_frame_original.pack(expand=True, fill=tk.BOTH)
        
        # Pravý panel - výsledek
        self.right_frame = tk.LabelFrame(self.image_frame,
                                       text="Bez pozadí",
                                       font=('Arial', 12, 'bold'),
                                       bg='white',
                                       fg='#333333',
                                       padx=10,
                                       pady=10)
        self.right_frame.pack(side=tk.LEFT, expand=True, fill=tk.BOTH, padx=10)
        
        self.drop_frame_result = DropFrame(self.right_frame,
                                         text="Zde se zobrazí výsledek",
                                         bg='white')
        self.drop_frame_result.pack(expand=True, fill=tk.BOTH)
        
        # Status bar
        self.status = tk.Label(self.root,
                             text="Připraveno",
                             bd=1,
                             relief=tk.SUNKEN,
                             anchor=tk.W,
                             font=('Arial', 10),
                             bg='#f5f5f5',
                             fg='#333333',
                             padx=10,
                             pady=5)
        self.status.pack(side=tk.BOTTOM, fill=tk.X)
        
        self.image_path = None
        self.photo = None
        self.processed_photo = None
        
        # Nastavení minimální velikosti okna
        self.root.minsize(1000, 700)
        
        # Nastavení drag & drop
        self.setup_drag_drop()

    def setup_drag_drop(self):
        widgets = [
            self.drop_frame_original.frame,
            self.drop_frame_original.inner,
            self.drop_frame_original.canvas,
            self.drop_frame_original.label,
            self.drop_frame_original.drag_icon
        ]
        
        for widget in widgets:
            widget.drop_target_register(DND_FILES)
            widget.dnd_bind('<<Drop>>', self.handle_drop)
            widget.bind('<Button-1>', lambda e: self.load_image())
            widget.bind('<Enter>', lambda e: self.on_enter())
            widget.bind('<Leave>', lambda e: self.on_leave())

    def on_enter(self):
        self.drop_frame_original.frame.configure(bg='#bdbdbd')

    def on_leave(self):
        self.drop_frame_original.frame.configure(bg='#e0e0e0')

    def handle_drop(self, event):
        file_path = event.data
        if file_path:
            file_path = file_path.strip('{}')
            self.load_specific_image(file_path)

    def resize_image(self, image, max_size=(400, 400)):
        ratio = min(max_size[0] / image.size[0], max_size[1] / image.size[1])
        new_size = tuple(int(dim * ratio) for dim in image.size)
        return image.resize(new_size, Image.Resampling.LANCZOS)

    def load_specific_image(self, file_path):
        try:
            if not file_path.lower().endswith(('.png', '.jpg', '.jpeg', '.bmp', '.gif')):
                raise ValueError("Nepodporovaný formát souboru")
                
            self.image_path = file_path
            self.status.config(text="Načítám obrázek...")
            self.root.update()
            
            # Načtení a příprava obrázku
            image = Image.open(file_path)
            resized_image = self.resize_image(image)
            self.photo = ImageTk.PhotoImage(resized_image, master=ROOT)
            
            # Vymazání canvasu
            self.drop_frame_original.canvas.delete("all")
            
            # Skrytí ikony a textu
            self.drop_frame_original.drag_icon.pack_forget()
            self.drop_frame_original.label.pack_forget()
            
            # Zobrazení obrázku
            self.drop_frame_original.canvas.create_image(
                200, 200,
                image=self.photo,
                anchor=tk.CENTER
            )
            
            # Aktivace tlačítka pro zpracování
            self.btn_process.config(state=tk.NORMAL)
            self.status.config(text=f"Načten obrázek: {os.path.basename(file_path)}")
            
            # Reset pravého panelu
            self.drop_frame_result.canvas.delete("all")
            self.drop_frame_result.drag_icon.pack_forget()
            self.drop_frame_result.label.config(text="Klikněte na 'Odstranit pozadí'")
            
        except Exception as e:
            messagebox.showerror("Chyba", f"Nepodařilo se načíst obrázek: {str(e)}")
            self.status.config(text="Chyba při načítání obrázku")

    def load_image(self, event=None):
        file_path = filedialog.askopenfilename(
            parent=ROOT,
            filetypes=[("Obrázky", "*.png *.jpg *.jpeg *.bmp *.gif")]
        )
        if file_path:
            self.load_specific_image(file_path)

    def process_image(self):
        if not self.image_path:
            return
            
        try:
            self.status.config(text="Zpracovávám obrázek...")
            self.btn_process.config(state=tk.DISABLED)
            self.root.update()
            
            # Načtení a zpracování
            input_image = Image.open(self.image_path)
            output_image = remove(input_image)
            
            # Příprava pro zobrazení
            resized_output = self.resize_image(output_image)
            self.processed_photo = ImageTk.PhotoImage(resized_output, master=ROOT)
            
            # Vymazání canvasu a skrytí textu
            self.drop_frame_result.canvas.delete("all")
            self.drop_frame_result.drag_icon.pack_forget()
            self.drop_frame_result.label.pack_forget()
            
            # Zobrazení výsledku
            self.drop_frame_result.canvas.create_image(
                200, 200,
                image=self.processed_photo,
                anchor=tk.CENTER
            )
            
            # Uložení
            output_path = os.path.splitext(self.image_path)[0] + "_bez_pozadi.png"
            output_image.save(output_path)
            
            self.status.config(text=f"Hotovo! Uloženo jako: {os.path.basename(output_path)}")
            self.btn_process.config(state=tk.NORMAL)
            
        except Exception as e:
            messagebox.showerror("Chyba", f"Nepodařilo se zpracovat obrázek: {str(e)}")
            self.status.config(text="Chyba při zpracování")
            self.btn_process.config(state=tk.NORMAL)

if __name__ == "__main__":
    root = TkinterDnD.Tk()
    app = OdstraneniPozadiApp(root)
    root.mainloop() 