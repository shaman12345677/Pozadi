from flask import Flask, request, send_file, jsonify
from flask_cors import CORS
from rembg import remove
from PIL import Image
import io
import os

app = Flask(__name__)

# Pouze lokální vývoj — žádný wildcard CORS, žádný debug debugger.
CORS(app, resources={
    r"/*": {
        "origins": [
            "http://127.0.0.1:5000",
            "http://localhost:5000",
            "null",
        ]
    }
})

# Max ~15 MB upload (obrázek + režie multipart)
app.config['MAX_CONTENT_LENGTH'] = 15 * 1024 * 1024

UPLOAD_FOLDER = 'uploads'
ALLOWED_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.webp'}
ALLOWED_MIMES = {'image/png', 'image/jpeg', 'image/jpg', 'image/webp'}

if not os.path.exists(UPLOAD_FOLDER):
    os.makedirs(UPLOAD_FOLDER)


def _allowed_file(filename: str, mimetype: str) -> bool:
    ext = os.path.splitext(filename or '')[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return False
    if mimetype and mimetype.lower() not in ALLOWED_MIMES:
        return False
    return True


@app.route('/remove-background', methods=['POST'])
def remove_background():
    # Volitelný lokální token (nastav POZADI_API_TOKEN v prostředí)
    expected = os.environ.get('POZADI_API_TOKEN')
    if expected:
        provided = request.headers.get('X-Api-Token', '')
        if provided != expected:
            return jsonify({'error': 'Neautorizováno'}), 401

    if 'image' not in request.files:
        return jsonify({'error': 'Žádný soubor nebyl nahrán'}), 400

    file = request.files['image']
    if not file or file.filename == '':
        return jsonify({'error': 'Nebyl vybrán žádný soubor'}), 400

    if not _allowed_file(file.filename, file.mimetype or ''):
        return jsonify({'error': 'Nepodporovaný typ souboru'}), 400

    try:
        input_image = Image.open(file.stream)
        input_image.verify()
        file.stream.seek(0)
        input_image = Image.open(file.stream)
    except Exception:
        return jsonify({'error': 'Soubor není platný obrázek'}), 400

    output_image = remove(input_image)

    img_byte_arr = io.BytesIO()
    output_image.save(img_byte_arr, format='PNG')
    img_byte_arr.seek(0)

    return send_file(img_byte_arr, mimetype='image/png')


@app.errorhandler(413)
def too_large(_err):
    return jsonify({'error': 'Soubor je příliš velký'}), 413


if __name__ == '__main__':
    # Vázání jen na localhost, debug vypnutý (žádný Werkzeug pin debugger).
    app.run(debug=False, host='127.0.0.1', port=5000)
