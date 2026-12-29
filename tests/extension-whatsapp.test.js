import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { botonesDe, NUMERO_MANDI } from '../lib/consultas-mandi.js'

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
  assert.equal(m.permissions, undefined)   // sin `scripting`: no corre nada dentro de WhatsApp
  assert.deepEqual(m.content_scripts.flatMap(c => c.matches), ['https://inbox.apps.mandarinaec.com/*'])
})

test('la extensión acepta justo los textos que arma el botón, y el número es el de MANDI', () => {
  const fondo = leer('fondo.js')
  const permitido = new RegExp(fondo.match(/PERMITIDO = \/(.+)\/\n/)[1])
  for (const c of [{ codigo: 'P201', tipo: 'PAGO' }, { codigo: 'C701', tipo: 'CONSULTA' }]) {
    for (const b of botonesDe(c)) assert.ok(permitido.test(b.copia), b.copia)
  }
  assert.ok(!permitido.test('hola'))
  assert.ok(fondo.includes(`MANDI = '${NUMERO_MANDI}'`))
})
