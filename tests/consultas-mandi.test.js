import test from 'node:test'
import assert from 'node:assert/strict'
import { MARCA, botonesDe, esCelular, leerRespuesta, conRespuestas, esperaRespuesta, hace } from '../lib/consultas-mandi.js'

const textoDe = (url) => new URL(url).searchParams.get('text')
const c = (codigo, extra = {}) => ({ codigo, tipo: codigo[0] === 'P' ? 'PAGO' : 'CONSULTA', creada_en: '2026-12-28T10:00:00Z', wa_message_id: 'wa-' + codigo, ...extra })
const m = (texto, extra = {}) => ({ id: 'r1', fecha: '2026-12-28T11:00:00Z', tipo: 'texto', texto, ...extra })

test('los botones dejan la respuesta empezada, con el espacio para seguir', () => {
  assert.deepEqual(botonesDe(c('C701')).map(b => textoDe(b.url)), ['RESPUESTA C701: '])
  assert.deepEqual(botonesDe(c('P201')).map(b => textoDe(b.url)), ['PAGO P201: confirmado', 'PAGO P201: '])
})

test('el celular abre el chat del número de esta marca', () => {
  for (const b of botonesDe(c('P201'))) assert.equal(new URL(b.url).pathname, '/' + MARCA.numero)
  assert.notEqual(MARCA.numero, MARCA.vip)
})

test('en la compu copia exactamente lo mismo que abre el celular', () => {
  for (const b of [...botonesDe(c('P201')), ...botonesDe(c('C701'))]) assert.equal(b.copia, textoDe(b.url))
  assert.equal(esCelular('Mozilla/5.0 (Linux; Android 16; SM-S938B) Chrome/143 Mobile'), true)
  assert.equal(esCelular('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143'), false)
})

test('lo que arma el botón lo entiende el lector', () => {
  const [b] = botonesDe(c('P201'))
  assert.deepEqual(leerRespuesta(textoDe(b.url)), { codigo: 'P201', texto: 'confirmado' })
  assert.deepEqual(leerRespuesta('respuesta c701: sí\nmañana'), { codigo: 'C701', texto: 'sí\nmañana' })
  assert.deepEqual(leerRespuesta('C701 dale'), { codigo: 'C701', texto: 'dale' })
  assert.equal(leerRespuesta('7335 está pagado?'), null)
  assert.equal(leerRespuesta('Confirmado'), null)
})

test('empareja por código y por cita; el código manda', () => {
  const [a, b] = conRespuestas([c('C701'), c('C702')], [m('RESPUESTA C702: sí', { cita: 'wa-C701' })])
  assert.equal(a.respuestas.length, 0)
  assert.equal(b.respuestas[0].texto, 'sí')
  const [d] = conRespuestas([c('C701')], [m('Confirmado', { cita: 'wa-C701' })])
  assert.equal(d.respuestas[0].texto, 'Confirmado')
})

test('no cuenta como respuesta: reacción, código sin completar, mensaje anterior o suelto', () => {
  const [a] = conRespuestas([c('C701')], [
    m('❤️', { tipo: 'reaction', cita: 'wa-C701' }), m('RESPUESTA C701: '),
    m('RESPUESTA C701: viejo', { fecha: '2026-12-28T09:00:00Z' }), m('dale'),
  ])
  assert.equal(a.respuestas.length, 0)
})

test('una foto citando sí es respuesta, y van en orden', () => {
  const [a] = conRespuestas([c('C701')], [
    m('RESPUESTA C701: dos', { fecha: '2026-12-28T12:00:00Z' }), m('', { tipo: 'imagen', media_url: 'x.jpg', cita: 'wa-C701' })])
  assert.deepEqual(a.respuestas.map(r => r.media_url || r.texto), ['x.jpg', 'dos'])
})

test('respondida sale de la página; vuelve solo si la ronda se trabó después', () => {
  const r = { respuestas: [{ fecha: '2026-12-28T11:00:00Z' }] }
  assert.equal(esperaRespuesta({ respuestas: [] }), true)
  assert.equal(esperaRespuesta(r), false)
  assert.equal(esperaRespuesta({ ...r, motivo: 'falta talla', motivo_en: '2026-12-28T11:05:00Z' }), true)
  assert.equal(esperaRespuesta({ ...r, motivo: 'falta talla', motivo_en: '2026-12-28T10:55:00Z' }), false)
})

test('hace', () => {
  const t = Date.parse('2026-12-28T12:00:00Z')
  assert.equal(hace('2026-12-28T11:55:00Z', t), 'hace 5 min')
  assert.equal(hace('2026-12-28T07:00:00Z', t), 'hace 5 h')
  assert.equal(hace('2026-12-26T12:00:00Z', t), 'hace 2 d')
})
