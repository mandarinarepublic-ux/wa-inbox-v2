// lib/guias-pruebas.js — el CHECK de una guía sin asignar (19-dic-2026). Módulo PURO.
//
// Pedido de Rodrigo: en vez de un motivo largo, ver dato por dato qué cuadra con
// el cliente del CRM: "Nombre: 1 de 4", celular, cédula y % de la dirección.
// El texto sale de acá ya escrito para que el inbox y el CRM digan lo mismo.
//
// ☠️ Esto solo EXPLICA. Quien decide si una guía se registra sola es `emparejar`
// (lib/guias-registro.js); no usar estos porcentajes para registrar.

import {
  cedulaValida, celularEc, celularIgual90, celularCasiIgual, casiIgual, palabrasNombre, esNuestro, celularesDeDireccion, sinAcentos,
} from './guias-servientrega.js'

/** Cuántas palabras del nombre de la guía están en el del CRM: { igual, de, crm }. */
export function contarNombre(nombreCrm, nombreGuia) {
  const crm = palabrasNombre(nombreCrm), guia = palabrasNombre(nombreGuia)
  const usadas = new Set()
  for (const w of guia) {
    const j = crm.findIndex((x, k) => !usadas.has(k) && casiIgual(w, x))
    if (j >= 0) usadas.add(j)
  }
  return { igual: usadas.size, de: guia.length, crm: crm.length }
}

// Rótulos y palabras de toda dirección: no prueban nada y bajaban el porcentaje
// ("Calle principal: … Lugar de referencia: …" lo pone el CRM, no el cliente).
const RELLENO = new Set(('CALLE CALLES AVENIDA AVE PRINCIPAL SECUNDARIA LUGAR REFERENCIA REF DIRECCION PROVINCIA TEL TEL2 TELF TELEFONO ' +
  'ENTRE FRENTE DIAGONAL DIAG DGL JUNTO CERCA LADO ESQUINA ESQ PASANDO ANTES DESPUES CASA VILLA MANZANA SOLAR ' +
  'URB URBANIZACION CDLA CIUDADELA CONJUNTO CONDOMINIO EDIFICIO EDF BARRIO SECTOR CIUDAD CANTON PARROQUIA ' +
  'DEL LAS LOS POR CON UNA UNO QUE SERVIENTREGA OFICINA AGENCIA SUCURSAL RETIRA RETIRO CORREO ELECTRONICO').split(' '))

const palabrasDir = (s, fuera) => [...new Set(sinAcentos(s).toUpperCase()
  .replace(/(?:\+?593|0)\s?9(?:[\s-]?\d){8}/g, ' ')          // el "Tel 2" no es dirección
  .replace(/\S+@\S+/g, ' ')
  .replace(/[^A-Z0-9]+/g, ' ').split(' ')
  .filter(w => (w.length >= 3 || /\d/.test(w)) && !RELLENO.has(w) && !fuera.has(w)))]

/**
 * Compatibilidad de dos direcciones, 0 a 100, o null si alguna no tiene con qué
 * comparar. Cuánto de la más CORTA está en la otra: una de las dos casi siempre
 * trae referencias de más. Con menos de 3 palabras eso daría 100 % por nada
 * ("piñas centro"), así que ahí se mide contra las dos. La ciudad no cuenta: la
 * comparte cualquiera.
 */
export function porcentajeDireccion(a, b, ciudad = '') {
  const fuera = new Set(sinAcentos(ciudad).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean))
  const x = palabrasDir(a, fuera), y = palabrasDir(b, fuera)
  if (!x.length || !y.length) return null
  const [corta, larga] = x.length <= y.length ? [x, y] : [y, x]
  const libres = [...larga]
  let n = 0
  for (const w of corta) {
    const j = libres.findIndex(v => casiIgual(w, v))
    if (j >= 0) { libres.splice(j, 1); n++ }
  }
  return Math.round(100 * (corta.length >= 3 ? n / corta.length : 2 * n / (x.length + y.length)))
}

const retiraEnAgencia = (s) => /SERVIENTREGA|RETIR[AO]/.test(sinAcentos(s).toUpperCase())

/**
 * Las cuatro comprobaciones de una guía contra UN cliente.
 * estado: 'si' cuadra · 'medio' cuadra a medias · 'no' no cuadra · 'nd' no hay con qué comparar.
 * @param cli   { nombre, celular, cedula, direccion }
 * @param leido { nombre, celulares, cedulas, direccion, destino } de la guía
 * @param direccionPedido  la del pedido propuesto; vale la que más se parezca
 */
export function checksDeGuia(cli, { nombre = '', celulares = [], cedulas = [], direccion = '', destino = '' } = {}, direccionPedido = '') {
  const checks = []
  const poner = (dato, estado, texto) => checks.push({ dato, estado, texto })

  const n = contarNombre(cli.nombre, nombre)
  if (!n.de) poner('Nombre', 'nd', 'no se pudo leer en la foto')
  else {
    const completo = n.igual === n.de || (n.igual === n.crm && n.igual >= 2)
    const corto = completo && n.igual < n.de ? ` (en el CRM solo tiene ${n.crm})` : ''
    poner('Nombre', completo || n.igual >= 3 ? 'si' : n.igual >= 2 ? 'medio' : 'no', `${n.igual} de ${n.de} cuadran${corto}`)
  }

  // El CRM suele llevar el segundo teléfono dentro de la dirección ("tel 2: 09…").
  const segundos = celularesDeDireccion(`${cli.direccion || ''} ${direccionPedido || ''}`)
  const crm = celularEc(cli.celular) || String(cli.celular || '').trim()
  const guia = celulares[0] || ''
  const par = `guía ${guia}, CRM ${crm}`
  if (!guia) poner('Celular', 'nd', 'no se pudo leer en la foto')
  else if (celulares.some(c => segundos.includes(celularEc(c)) && celularEc(c) !== crm)) poner('Celular', 'si', 'es el segundo teléfono del cliente')
  else if (!crm) poner('Celular', 'nd', 'el cliente no tiene celular en el CRM')
  else if (esNuestro(crm)) poner('Celular', 'nd', `en el CRM está un número nuestro (${crm}), no el del cliente`)
  else if (celulares.some(c => celularEc(c) === crm)) poner('Celular', 'si', 'es el mismo')
  else if (celulares.some(c => celularIgual90(c, crm))) poner('Celular', 'medio', `cambia un 9 por un 0 (${par})`)
  else if (celulares.some(c => celularCasiIgual(c, crm))) poner('Celular', 'medio', `cambia un solo número (${par})`)
  else poner('Celular', 'no', `es otro (${par})`)

  const ced = cedulaValida(cli.cedula)
  if (!cedulas.length) poner('Cédula', 'nd', 'la guía no la trae')
  else if (!ced) poner('Cédula', 'nd', 'el cliente no tiene cédula en el CRM')
  else poner('Cédula', cedulas.includes(ced) ? 'si' : 'no', cedulas.includes(ced) ? 'es la misma' : 'es otra')

  const dirs = [direccionPedido, cli.direccion].filter(Boolean)
  const pct = dirs.map(d => porcentajeDireccion(d, direccion, destino)).filter(p => p != null)
  const mejor = pct.length ? Math.max(...pct) : null
  if (!String(direccion).trim()) poner('Dirección', 'nd', 'la guía no la trae')
  else if ((mejor == null || mejor < 60) && dirs.some(retiraEnAgencia)) poner('Dirección', 'nd', 'en el CRM retira en Servientrega: no se puede comparar')
  else if (mejor == null) poner('Dirección', 'nd', 'el cliente no tiene dirección en el CRM')
  else poner('Dirección', mejor >= 60 ? 'si' : mejor >= 30 ? 'medio' : 'no', `${mejor}% compatible`)
  return checks
}

/**
 * ¿Vale la pena mostrarlo como "el más parecido"? Algo del nombre, el celular o la
 * misma dirección. Compartir media dirección con un desconocido solo confunde.
 */
export const seParece = (checks) => (checks || []).some(c =>
  c.dato === 'Nombre' ? /^[1-9]/.test(c.texto) : c.dato === 'Dirección' ? c.estado === 'si' : c.estado === 'si' || c.estado === 'medio')

const VALOR = { si: 2, medio: 1, no: 0, nd: 0 }
/** Para poner primero al cliente que más cuadra. */
export const fuerza = (checks) => (checks || []).reduce((s, c) => s + VALOR[c.estado], 0)
