// Revisión de las 61 guías sin asignar (19-dic-2026). Cada caso es una guía REAL
// que quedó suelta o con una propuesta imposible.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  extraerDeOcr, celularIgual90, celularesDeDireccion, renglonCelular, celularDeRenglon, esNuestro,
  elegirPedido, desempatar, prendaLista, guiaCierraPedido, mismoNombre, nombreCompatible, guiaAntesDelPedido, fechaCreible, esLineaDeEnvio,
} from '../lib/guias-servientrega.js'

const CABEZA = 'e QUITO\n+ QUITO NACIONES UNIDAS\nv\nE RODRIGO CASTILLO 1\n$ AV SHYRIS N40-69 Y AV GASPAR DE VILLAROEL\n'

test('"00…" es un 09 mal leído: antes se perdían el celular Y el nombre', () => {
  const o = extraerDeOcr(CABEZA + 'e\nE CEPEDA CAMPOS MIGUEL OSWALDO\n0088864106\n+ RETIRA EN CS - GUAYAQUIL LEONIDAS PLAZA / LEONIDAS', 'GUAYAQUIL LEONIDAS PLAZA / LEONIDAS PLAZA 609')
  assert.deepEqual(o.celulares, ['0988864106'])
  assert.equal(o.nombre, 'CEPEDA CAMPOS MIGUEL OSWALDO')
})

test('el TLFO del remitente no le quita el nombre al destinatario', () => {
  const o = extraerDeOcr(CABEZA + 'o TLFO:0959928968\nE SUAREZ MENDOZA ANA CRISTINA\n0985340053\n“+ ERNESTO BRIONES Y RICARDO ASTUDILLOA LADO DE', 'ERNESTO BRIONES Y RICARDO ASTUDILLOA LADO DE LABORATORIO')
  assert.equal(o.nombre, 'SUAREZ MENDOZA ANA CRISTINA')
})

test('9 y 0 son el mismo celular; otro número distinto no', () => {
  assert.ok(celularIgual90('0991704964', '0991794964'))
  assert.ok(celularIgual90('0090795563', '593999795563'))
  assert.ok(!celularIgual90('0987535141', '0987533141'))
  assert.ok(!celularIgual90('', ''))
})

test('nuestro celular mal leído sigue siendo nuestro', () => {
  assert.ok(esNuestro('0984150804'))
  assert.deepEqual(extraerDeOcr('JOSE CASTRO\n0984150804').celulares, [])
})

test('el segundo teléfono escrito en la dirección también sirve', () => {
  assert.deepEqual(celularesDeDireccion('CONJUNTO SEVILLANA 2 CASA 2 REF FRENTEA TECNICENTRO TEL 2: 0995393624'), ['0995393624'])
  assert.deepEqual(celularesDeDireccion('AV 25 DE JULIO MZ 1354 SOLAR 17'), [])
})

test('ubica el renglón del celular aunque se haya leído cualquier cosa', () => {
  const l = (CABEZA + 'E TORRES TAPIA SEBASTIAN PAUL\n1 009esvOTS0\n“+ GUAPULO, AV DE LOS CONQUISTADORES Y LA TOLITA REF.').split('\n')
  assert.equal(l[renglonCelular(l, 'GUAPULO, AV DE LOS CONQUISTADORES Y LA TOLITA')], '1 009esvOTS0')
  const corta = (CABEZA + 'E VICTOR MANUEL BASTIDAS MARTINEZ\n5 00s0n7e51\n“+ ALBORADA 10OMAETAPA MZ 401VILLAS').split('\n')
  assert.equal(corta[renglonCelular(corta, 'ALBORADA 10MA ETAPA MZ 401 VILLA 5')], '5 00s0n7e51')
  assert.equal(renglonCelular(['HOLA', 'MUNDO'], 'ALBORADA'), -1)
  assert.equal(celularDeRenglon('80999945873\n'), '0999945873')
  assert.equal(celularDeRenglon('12345'), '')
})

test('las partículas no hacen a dos personas la misma', () => {
  assert.ok(!mismoNombre('Cristina De Los Angeles Chamorro Guerrero', 'PORTUGAL GUAMAN MARIA DE LOS ANGELES'))
  assert.ok(!nombreCompatible('Juan De La Cruz', 'PEDRO DE LA TORRE'))
  assert.ok(mismoNombre('María de los Ángeles Pincay', 'PINCAY VERA MARIA DE LOS ANGELES'))
})

test('renglones vacíos en medio y dirección pegada no esconden el nombre', () => {
  const a = extraerDeOcr('E MARIA LISETH MOYA PUENTE\n\n5 098940071\n\n+ KM 15 1/2 VIA DAULE CALLE COBRE ROSAVIN', 'KM 15 1/2 VIA DAULE CALLE COBRE ROSAVIN BATERIAS')
  assert.equal(a.nombre, 'MARIA LISETH MOYA PUENTE')
  const b = extraerDeOcr(CABEZA + 'e\nE MARIA GABRIELA QUEZADA CORDOVA\n5 00s0sd1021\n+ AVPAJONAL PLAZA NOAHLOCAL7', 'AV PAJONAL PLAZA NOAH LOCAL 7')
  assert.equal(b.nombre, 'MARIA GABRIELA QUEZADA CORDOVA')
})

const P = (pedido_id, estado_pedido, fecha_pedido) => ({ pedido_id, estado_pedido, fecha_pedido })

test('nunca propone un pedido creado después de la guía', () => {
  const guia = Date.parse('2026-11-28T19:59:00Z')
  const r = elegirPedido([P('IND-AND-7396', 'EN_FABRICA', '2026-12-13'), P('IND-XAV-6821', 'EN_FABRICA', '2026-11-19')], new Map(), guia)
  assert.equal(r.pedido.pedido_id, 'IND-XAV-6821')
  assert.equal(r.posibles, 1)
  const solo = elegirPedido([P('IND-XAV-7181', 'DESPACHO', '2026-12-06')], new Map(), Date.parse('2026-11-19T00:38:00Z'))
  assert.equal(solo.pedido, null)
  assert.match(solo.motivo, /posteriores/)
})

test('propone primero el que está listo, no el más nuevo', () => {
  const r = elegirPedido([P('NUEVO', 'EN_FABRICA', '2026-12-05'), P('LISTO', 'DESPACHO', '2026-11-30')], new Map(), Date.parse('2026-12-15'))
  assert.equal(r.pedido.pedido_id, 'LISTO')
  assert.match(r.motivo, /LISTO \(listo para despacho\), NUEVO \(en fábrica\)/)
})

test('los 45 días se cuentan desde la guía: una guía de noviembre no caduca', () => {
  assert.equal(elegirPedido([P('A', 'COMPLETADO', '2026-10-28')], new Map(), Date.parse('2026-11-01')).pedido.pedido_id, 'A')
})

test('dice cuál es el pedido y la guía que ya tiene', () => {
  const r = elegirPedido([P('IND-XAV-7117', 'COMPLETADO', '2026-12-04')], new Map([['IND-XAV-7117', ['9038507000']]]), Date.parse('2026-12-16'))
  assert.match(r.motivo, /IND-XAV-7117 ya tiene guía \(9038507000\)/)
})

test('un ENTREGADO o uno que no entra a fábrica solo se propone, nunca se registra solo', () => {
  for (const e of ['ENTREGADO', 'PENDIENTE_FABRICA']) {
    const r = elegirPedido([P('X', e, '2026-11-08')], new Map(), Date.parse('2026-11-14'))
    assert.equal(r.pedido.pedido_id, 'X'); assert.equal(r.confirmar, true)
  }
})

test('dos clientes con el mismo nombre: desempatan el celular o la dirección', () => {
  const a = { cliente_id: 1, celular: '0999795563', direccion: 'Calle Alejandro de Valdez y Nuñez de Bonilla Conjunto Torres del Parque Italia' }
  const b = { cliente_id: 2, celular: '0992925349', direccion: 'El Tablón y Enrique Garcés' }
  assert.deepEqual(desempatar([a, b], { direccion: 'DIR: ALEJANDRO DE VALDEZ NUNEZ DE BONILLA REF: CONJUNTO TORRES' }), [a])
  assert.deepEqual(desempatar([a, b], { celulares: ['0992025340'] }), [b])
  assert.deepEqual(desempatar([a, b], {}), [])
  const repetido = { ...a, cliente_id: 3, celular: '0900000000' }   // la misma persona cargada dos veces
  assert.deepEqual(desempatar([a, b, repetido], { direccion: a.direccion }), [a, repetido])
})

test('prenda lista: misma regla que el CRM', () => {
  for (const s of ['LISTO', 'ESTAMPADO:LISTO|BORDADO:LISTO', 'ENTREGADO_TIENDA']) assert.ok(prendaLista(s), s)
  for (const s of ['', null, 'EN_PROCESO', 'ESTAMPADO:LISTO|BORDADO:EN_PROCESO']) assert.ok(!prendaLista(s), String(s))
})

test('MANDARINA: la guía cierra el pedido aunque falten prendas; las demás tiendas no', () => {
  for (const id of ['MAN-AND-7422', 'MAN-WEB-7264', ' man-jac-1 ']) assert.ok(guiaCierraPedido(id), id)
  for (const id of ['IND-XAV-7177', 'IND-YAW-7539', '', null]) assert.ok(!guiaCierraPedido(id), String(id))
  const src = fs.readFileSync(new URL('../lib/guias-registro.js', import.meta.url), 'utf8')
  assert.match(src, /async function prendasPendientes\(crm, pedidoId\) \{\s+if \(guiaCierraPedido\(pedidoId\)\) return 0/)
})

// Guardia: un envío parcial (fuera de MANDARINA) no puede volver a cerrar el pedido.
test('completarPedido mira las prendas ANTES de pasar a COMPLETADO', () => {
  const src = fs.readFileSync(new URL('../lib/guias-registro.js', import.meta.url), 'utf8')
  const f = src.slice(src.indexOf('async function completarPedido'))
  assert.ok(f.indexOf('prendasPendientes(crm') > 0 && f.indexOf('prendasPendientes(crm') < f.indexOf("estado_pedido: 'COMPLETADO'"))
})

test('una guía no puede ser de un pedido creado después (por día de Ecuador)', () => {
  const guia = Date.parse('2026-11-12T19:26:00-05:00')
  assert.equal(guiaAntesDelPedido(guia, '2026-11-13T09:00:00-05:00'), true)
  assert.equal(guiaAntesDelPedido(guia, '2026-11-12T23:30:00-05:00'), false)   // mismo día: se cargó más tarde
  assert.equal(guiaAntesDelPedido(guia, '2026-11-06T10:00:00-05:00'), false)
  assert.equal(guiaAntesDelPedido(guia, null), false)
})

test('la fecha mal leída se corrige con la guía anterior, o no se usa', () => {
  const ant = '2026-11-11T00:15:00+00:00', msj = '2026-11-12T11:06:00-05:00'
  assert.equal(fechaCreible('2026-11-01T19:30:00-05:00', ant, msj), '2026-11-11T19:30:00-05:00')
  assert.equal(fechaCreible('2026-11-11T09:13:00-05:00', ant, msj), '2026-11-11T09:13:00-05:00')
  assert.equal(fechaCreible('2026-12-11T09:13:00-05:00', ant, msj), '')
  assert.equal(fechaCreible('2026-11-01T19:30:00-05:00', '', msj), '2026-11-01T19:30:00-05:00')
})

test('la línea del envío no es una prenda', () => {
  for (const x of ['ENVIO', 'ENVÍO QUITO', ' envío servientrega provincia']) assert.ok(esLineaDeEnvio(x), x)
  for (const x of ['HOODIE GAMER - ENVÍO GRATIS', 'BUZO', null]) assert.ok(!esLineaDeEnvio(x), String(x))
})
