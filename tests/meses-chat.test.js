import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claveMes, nombreMes, tramosPorMes } from '../lib/meses-chat.js'

const fecha = (m) => new Date(m.t)
const ahora = new Date(2026, 9, 20)   // 20-oct-2026

test('claveMes y nombreMes', () => {
  assert.equal(claveMes(new Date(2026, 8, 3)), '2026-09')
  assert.equal(claveMes(new Date('basura')), '')
  assert.equal(nombreMes('2026-09'), 'septiembre 2026')
  assert.equal(nombreMes(''), 'sin fecha')
})

test('los últimos 30 días van juntos y abiertos; lo más viejo, por mes y plegado', () => {
  const msgs = [
    { id: 1, t: new Date(2026, 7, 5) }, { id: 2, t: new Date(2026, 7, 30) },
    { id: 3, t: new Date(2026, 8, 1) },
    { id: 4, t: new Date(2026, 8, 28) }, { id: 5, t: new Date(2026, 9, 20) },
  ]
  const t = tramosPorMes(msgs, fecha, ahora)
  assert.deepEqual(t.map(x => [x.clave, x.msgs.map(m => m.id), x.siempreAbierto]),
    [['2026-08', [1, 2], false], ['2026-09', [3], false], ['reciente', [4, 5], true]])
})

test('a inicio de mes no se esconde lo de hace días (chat del 18-nov visto el 7-dic)', () => {
  const msgs = [{ id: 1, t: new Date(2026, 10, 18, 16, 13) }, { id: 2, t: new Date(2026, 11, 7, 13, 53) }]
  const t = tramosPorMes(msgs, fecha, new Date(2026, 11, 7, 15, 50))
  assert.deepEqual(t.map(x => [x.msgs.length, x.siempreAbierto]), [[2, true]])
})

test('el corte es por día completo: el día 30 entra entero y el 31 no', () => {
  const msgs = [{ id: 1, t: new Date(2026, 8, 19, 23, 59) }, { id: 2, t: new Date(2026, 8, 20, 0, 0) }, { id: 3, t: new Date(2026, 8, 20, 18, 0) }]
  const t = tramosPorMes(msgs, fecha, new Date(2026, 9, 20, 15, 0))
  assert.deepEqual(t.map(x => [x.msgs.map(m => m.id), x.siempreAbierto]), [[[1], false], [[2, 3], true]])
})

test('sin mensajes en 30 días, el último mes con mensajes va abierto (el chat no se abre vacío)', () => {
  const msgs = [{ id: 1, t: new Date(2026, 6, 1) }, { id: 2, t: new Date(2026, 8, 9) }]
  const t = tramosPorMes(msgs, fecha, ahora)
  assert.deepEqual(t.map(x => x.siempreAbierto), [false, true])
})

test('un mensaje sin fecha no se pierde: va con el anterior', () => {
  const msgs = [{ id: 1, t: new Date(2026, 8, 1) }, { id: 2, t: 'basura' }, { id: 3, t: new Date(2026, 9, 1) }]
  const t = tramosPorMes(msgs, fecha, ahora)
  assert.deepEqual(t.map(x => x.msgs.map(m => m.id)), [[1, 2], [3]])
  assert.equal(tramosPorMes([], fecha, ahora).length, 0)
})
