import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const DIR = new URL('../extension/whatsapp-mandi/', import.meta.url)
const leer = (f) => fs.readFileSync(new URL(f, DIR), 'utf8').replace(/\r\n/g, '\n')

test('el zip que se descarga trae el código actual de la extensión', () => {
  const zip = fs.readFileSync(new URL('../public/extension-whatsapp.zip', import.meta.url))
  for (const f of fs.readdirSync(DIR)) {
    assert.ok(zip.includes(Buffer.from(leer(f))), `${f} cambió: corre python scripts/empacar-extension.py`)
  }
})

test('la extensión solo toca el inbox y WhatsApp Web, y no corre nada dentro de WhatsApp', () => {
  const m = JSON.parse(leer('manifest.json'))
  assert.deepEqual(m.host_permissions, ['https://web.whatsapp.com/*'])
  assert.equal(m.permissions, undefined)
  assert.deepEqual(m.content_scripts.flatMap(c => c.matches), ['https://inbox.apps.mandarinaec.com/*'])
})
