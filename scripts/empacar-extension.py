# Arma public/extension-whatsapp.zip desde extension/whatsapp-mandi.
# ⚠️ La extensión es UNA para los dos inbox: copiar la carpeta al otro repo y empacar allá también.
# Correr después de tocar la extensión: python scripts/empacar-extension.py
# Va SIN comprimir y con fecha fija: mismo código = mismo zip, y la prueba
# tests/extension-whatsapp.test.js puede ver que no quedó viejo.
import pathlib, zipfile
raiz = pathlib.Path(__file__).resolve().parent.parent
origen = raiz / 'extension' / 'whatsapp-mandi'
with zipfile.ZipFile(raiz / 'public' / 'extension-whatsapp.zip', 'w', zipfile.ZIP_STORED) as z:
    for f in sorted(origen.iterdir()):
        z.writestr(zipfile.ZipInfo(f'whatsapp-mandi/{f.name}', (2026, 1, 1, 0, 0, 0)), f.read_bytes().replace(b'\r\n', b'\n'))
print('ok')
