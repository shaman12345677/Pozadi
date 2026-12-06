from flask import Flask, request, send_file
from flask_cors import CORS
from rembg import remove
from PIL import Image
import io
import os

app = Flask(__name__)
CORS(app)

UPLOAD_FOLDER = 'uploads'
if not os.path.exists(UPLOAD_FOLDER):
    os.makedirs(UPLOAD_FOLDER)

@app.route('/remove-background', methods=['POST'])
def remove_background():
    if 'image' not in request.files:
        return {'error': 'Žádný soubor nebyl nahrán'}, 400
    
    file = request.files['image']
    if file.filename == '':
        return {'error': 'Nebyl vybrán žádný soubor'}, 400

    # Načtení a zpracování obrázku
    input_image = Image.open(file.stream)
    
    # Odstranění pozadí
    output_image = remove(input_image)
    
    # Převod výsledku do bytes
    img_byte_arr = io.BytesIO()
    output_image.save(img_byte_arr, format='PNG')
    img_byte_arr.seek(0)
    
    return send_file(img_byte_arr, mimetype='image/png')

if __name__ == '__main__':
    app.run(debug=True, port=5000) 