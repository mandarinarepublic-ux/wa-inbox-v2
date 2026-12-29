import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { MARCA } from '../lib/consultas-mandi.js'

const DIR = new URL('../extension/whatsapp-mandi/', import.meta.url)
const leer = (f) => fs.readFileSync(new URL(f, DIR), 'utf8').replace(/\r\n/g, '\n')

test('el zip que se descarga trae el código actual de la extensión', () => {
  const zip = fs.readFileSync(new URL('../public/extension-whatsapp.zip', import.meta.url))
  for (const f of fs.readdirSync(DIR)) {
    assert.ok(zip.includes(Buffer.from(leer(f))), `${f} cambió: corre python scripts/empacar-extension.py`)
  }
})

test('la extensión solo toca el inbox y WhatsApp Web, y la página conoce su versión', () => {
  const m = JSON.parse(leer('manifest.json'))
  const pagina = fs.readFileSync(new URL('../components/PendientesMandi.jsx', import.meta.url), 'utf8')
  assert.ok(pagina.includes(`VERSION_EXTENSION = '${m.version}'`), 'la versión de la página y la del manifest no coinciden')
  assert.deepEqual(m.host_permissions, ['https://web.whatsapp.com/*'])
  assert.deepEqual(m.permissions, ['scripting'])   // solo para hacer clic en el chat guardado
  assert.deepEqual(m.content_scripts.flatMap(c => c.matches), ['https://inbox.apps.mandarinaec.com/*', 'https://ind-inbox.apps.mandarinaec.com/*'])
})

test('nunca recarga un WhatsApp abierto, y conoce el número de esta marca', () => {
  const fondo = leer('fondo.js')
  for (const [llamada] of fondo.matchAll(/chrome\.tabs\.update\([^)]*\)/g)) assert.ok(!/url/.test(llamada), llamada)
  assert.ok(!/tabs\.reload/.test(fondo))
  assert.ok(fondo.includes(`'${MARCA.numero}'`))
})
