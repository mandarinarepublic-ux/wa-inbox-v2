import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contarNombre, porcentajeDireccion, checksDeGuia, fuerza, seParece } from '../lib/guias-pruebas.js'

const de = (checks, dato) => checks.find(c => c.dato === dato)

test('el nombre se cuenta: 1 de 4 cuando solo comparte un apellido', () => {
  assert.deepEqual(contarNombre('Carlos Medina Ruiz', 'INES MARIELA MEDINA DEFAZ'), { igual: 1, de: 4, crm: 3 })
  const c = checksDeGuia({ nombre: 'Carlos Medina Ruiz' }, { nombre: 'INES MARIELA MEDINA DEFAZ' })
  assert.deepEqual(de(c, 'Nombre'), { dato: 'Nombre', estado: 'no', texto: '1 de 4 cuadran' })
  assert.equal(de(checksDeGuia({ nombre: 'René Salazar' }, { nombre: 'WILLIAMS RENE SALAZAR PAZOS' }), 'Nombre').texto, '2 de 4 cuadran (en el CRM solo tiene 2)')
  assert.equal(de(checksDeGuia({ nombre: 'Ana' }, { nombre: '' }), 'Nombre').estado, 'nd')
})

test('celular: igual, 9 por 0, un número, otro, sin leer', () => {
  const cel = (crm, guia) => de(checksDeGuia({ celular: crm }, { celulares: guia ? [guia] : [] }), 'Celular')
  assert.equal(cel('+593 998904545', '0998904545').estado, 'si')
  assert.match(cel('0992799799', '0992790709').texto, /9 por un 0/)
  assert.match(cel('0981111111', '0981111112').texto, /un solo número/)
  assert.deepEqual(cel('0986585465', '0979144188'), { dato: 'Celular', estado: 'no', texto: 'es otro (guía 0979144188, CRM 0986585465)' })
  assert.equal(cel('0986585465', '').estado, 'nd')
})

test('un número nuestro en el CRM no es el celular del cliente', () => {
  assert.equal(de(checksDeGuia({ celular: '0984159804' }, { celulares: ['0987071333'] }), 'Celular').estado, 'nd')
})

test('solo se muestra como parecido a quien comparte algo de verdad', () => {
  const guia = { nombre: 'ESTRELLA MAYA VICTOR ANDRES', celulares: ['0998226854'], direccion: 'AV AMAZONAS N24 Y COLON EDIFICIO ROJO' }
  assert.ok(seParece(checksDeGuia({ nombre: 'Stefanie Estrella', celular: '0998038583' }, guia)))
  assert.ok(!seParece(checksDeGuia({ nombre: 'Carolina Santos', celular: '0992504478', direccion: 'Amazonas y Naciones Unidas, torre azul' }, guia)))
})

test('cédula: la guía de hoy no la trae, y eso no es un "no cuadra"', () => {
  const ced = (cedulas, cedula) => de(checksDeGuia({ cedula }, { cedulas }), 'Cédula')
  assert.equal(ced([], '1710034065').estado, 'nd')
  assert.equal(ced(['1710034065'], '1710034065001 ').estado, 'si')
  assert.equal(ced(['1710034065'], '0926687856').estado === 'si', false)
})

test('dirección: la misma da alto, otra da bajo, y la ciudad o los rótulos no suman', () => {
  const igual = porcentajeDireccion('Calle principal: Samanes 7 Mz 224 Villa 16\nCalle secundaria: -\nLugar de referencia: Casa de ladrillos café con puertas blancas', 'SAMANES 7 MANZANA 224 VILLA 16 - CASA DE LADRILLOS CAFE CON PUERTAS BLANCAS', 'GUAYAQUIL')
  assert.ok(igual >= 85, String(igual))
  assert.ok(porcentajeDireccion('Calle principal: Alborada, Guayaquil, Casa 4', 'SAMANES 7 MANZANA 224 VILLA 16 GUAYAQUIL', 'GUAYAQUIL') < 30)
  assert.ok(porcentajeDireccion('piñas centro', 'PINAS AV SUCRE Y BOLIVAR CENTRO COMERCIAL', 'PINAS') < 60)
  assert.equal(porcentajeDireccion('Guayaquil', 'GUAYAQUIL SAMANES', 'GUAYAQUIL'), null)
  const c = checksDeGuia({ direccion: 'RETIRA EN AGENCIA SERVIENTREGA SALCEDO' }, { direccion: 'SALCEDO PRINCIPAL / VICENTE LEON 184 Y ANA PAREDES', destino: 'SALCEDO' })
  assert.match(de(c, 'Dirección').texto, /retira en Servientrega/)
  assert.ok(fuerza([{ estado: 'si' }, { estado: 'medio' }, { estado: 'nd' }]) === 3)
})

test('el segundo teléfono guardado en la dirección también vale', () => {
  const c = checksDeGuia({ celular: '0969785871', direccion: 'Fertisa mz 1354 solar 17, tel2 0982897694' }, { celulares: ['0982897694'] })
  assert.deepEqual(de(c, 'Celular'), { dato: 'Celular', estado: 'si', texto: 'es el segundo teléfono del cliente' })
})
