// lib/guias-servientrega.js — leer una guía de Servientrega REENVIADA al inbox y
// decidir a qué pedido del CRM pertenece. Módulo PURO (sin red ni base).
//
// ☠️ Por qué REENVIADA y no directo de Servientrega: su número (593985009414) es
// de API, igual que los nuestros, y Meta no deja que dos cuentas de API se hablen.
// Todo lo que nos manda llega como `unsupported` (131051) sin texto ni foto: 107
// mensajes vacíos entre jul y oct-2026. Por eso Servientrega le escribe a un
// celular normal (Rodri VIP) y Rodri reenvía la guía a MANDI, donde sí llega
// completa: foto + el texto de Servientrega como pie.
//
// De dónde sale cada dato:
//   · el PIE (texto) → número de guía, destino y dirección.
//   · la FOTO (OCR)  → nombre y CELULAR del destinatario, que el pie no trae.
// El celular es lo que encuentra al cliente en el CRM; el nombre es el respaldo.

/** Los números que reenvían guías al inbox. Un mensaje de otro número no se lee. */
export const REMITENTES_GUIAS = ['593987498489']   // Rodri VIP

// Números nuestros que pueden aparecer impresos en la guía (remitente) y que
// NUNCA son el destinatario.
// Se comparan con 9 = 0: la foto leyó 0984150804 por 0984159804 (19-dic) y esa
// guía quedó con NUESTRO celular como si fuera el del cliente.
const sin90 = (s) => String(s || '').replace(/\D/g, '').slice(-9).replace(/9/g, '0')
const NUESTROS = new Set(['0987498489', '0983745757', '0999953326', '0984159804'].map(sin90))
export const esNuestro = (cel) => NUESTROS.has(sin90(cel))

export const sinAcentos = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')

// Clientes cuyas guías NUNCA se registran desde GUÍAS, ni solas ni a mano.
// Regla de Rodrigo (13-nov-2026): "que ninguna guía de Klever Cevallos se
// registre con la opción de GUÍAS". Es un mayorista de IND (ND STORE, Ibarra)
// con 41 pedidos: el emparejado siempre dudaba y proponía un pedido cualquiera.
// Se reconoce por el NOMBRE (todas las palabras, en cualquier orden) o por
// cualquiera de sus celulares (últimos 9 dígitos).
export const EXCLUIDOS_DE_GUIAS = [
  { nombre: 'Klever Cevallos', palabras: ['KLEVER', 'CEVALLOS'], celulares: ['958848374', '958846374'] },
]

/** ¿Esta guía/cliente está excluido de GUÍAS? → el nombre del excluido, o '' si no. */
export function excluidoDeGuias({ nombre = '', celulares = [] } = {}) {
  const palabras = sinAcentos(nombre).toUpperCase().split(/[^A-Z]+/)
  const cels = (Array.isArray(celulares) ? celulares : [celulares]).map(c => String(c || '').replace(/\D/g, '').slice(-9))
  for (const x of EXCLUIDOS_DE_GUIAS) {
    if (x.palabras.every(w => palabras.includes(w))) return x.nombre
    if (cels.some(c => c.length === 9 && x.celulares.includes(c))) return x.nombre
  }
  return ''
}
const limpiarLinea = (s) => String(s || '').replace(/[*_~]/g, '').trim()

/** ¿Este texto es el aviso de guía de Servientrega? */
export function esTextoDeGuia(texto) {
  const t = sinAcentos(texto).toLowerCase()
  return /guia\W*\d{8,}/.test(t) && (t.includes('servientrega') || t.includes('envio ha sido generado') || t.includes('destino'))
}

/** Del pie de Servientrega: { numero, destino, direccion }. numero '' si no hay. */
export function extraerDelTexto(texto) {
  const t = String(texto || '')
  const plano = sinAcentos(t)
  const numero = (plano.match(/gu[i]a\W*(\d{8,})/i) || [])[1] || ''
  const linea = (re) => {
    const m = plano.match(re)
    if (!m) return ''
    // La misma línea, pero del texto ORIGINAL (con tildes) para mostrarla.
    const ini = m.index + m[0].length
    const fin = t.indexOf('\n', ini)
    return limpiarLinea(t.slice(ini, fin < 0 ? undefined : fin)).replace(/^[:\s]+/, '')
  }
  return {
    numero,
    destino: linea(/destino\W*?:\**/i),
    direccion: linea(/direccion de entrega\W*?:\**/i),
  }
}

/** Celular ecuatoriano en forma 09XXXXXXXX, o '' si no lo es. */
export function celularEc(s) {
  let d = String(s || '').replace(/\D/g, '')
  if (d.startsWith('593')) d = '0' + d.slice(3)
  else if (d.length === 9 && d.startsWith('9')) d = '0' + d
  return /^09\d{8}$/.test(d) ? d : ''
}

/**
 * ¿Son el mismo celular si se perdona la confusión del 9 con el 0? Es EL error del
 * lector: de 350 guías ya asignadas (19-dic-2026), en 51 el celular solo fallaba en
 * eso. Y casi no confunde a nadie: de 2.039 celulares de clientes, solo 2 coinciden.
 */
export function celularIgual90(a, b) {
  const x = sin90(a), y = sin90(b)
  return x.length === 9 && x === y
}

/** Celulares escritos en un texto, en orden. "0098430864" es un 0998430864 mal leído: ningún celular empieza con 00. */
function celularesEn(texto) {
  const out = []
  for (const crudo of String(texto || '').match(/(?:\+?593[\s-]?9|0[09])(?:[\s-]?\d){8}(?!\d)/g) || []) {
    const c = celularEc(crudo.replace(/^00/, '09'))
    if (c && !esNuestro(c) && !out.includes(c)) out.push(c)
  }
  return out
}

/** Los celulares que el pie trae DENTRO de la dirección ("… TEL 2: 0995393624"). Son texto, no foto: no tienen error de lectura. */
export const celularesDeDireccion = (direccion) => celularesEn(direccion)

/**
 * El renglón del celular del destinatario entre las líneas que devuelve el lector:
 * el que está justo encima de la DIRECCIÓN, en una sola pieza (aunque se haya leído
 * "009esvOTS0"). Devuelve el índice o -1. Sirve para releer solo ese pedacito.
 */
export function renglonCelular(lineas, direccion) {
  const d = lineaDeDireccion(lineas, direccion)
  for (let k = d - 1; k >= Math.max(0, d - 2); k--) {
    const t = String(lineas[k] || '').trim().replace(/^\S{1,2}\s+/, '')
    if (/^[0-9a-z]{8,13}$/i.test(t) && /\d/.test(t)) return k
  }
  return -1
}

/** El celular en lo que se leyó de ese renglón, solo dígitos. A veces se cuela una marca delante ("80999945873"). */
export function celularDeRenglon(texto) {
  const c = celularEc(String(texto || '').replace(/\D/g, '').slice(-10))
  return c && !esNuestro(c) ? c : ''
}

/**
 * Del texto que el OCR saca de la foto: { celulares, nombre, fecha, cedulas }.
 * `celulares` sin los nuestros y sin repetidos, en el orden en que aparecen (el
 * del destinatario es el primero que no es nuestro).
 *
 * `nombre` es el del destinatario: en la guía va justo ENCIMA de su celular. Si
 * el celular salió ilegible (va en letra chica: "0988817811" se leyó
 * "osese17en"), se busca encima de la DIRECCIÓN, que viene en el pie y es fácil
 * de ubicar. El OCR mete líneas vacías o de basura en medio: se mira hasta 3
 * líneas para arriba.
 *
 * @param direccion  la "Dirección de entrega" del pie (extraerDelTexto), opcional
 */
export function extraerDeOcr(textoOcr, direccion = '') {
  const lineas = String(textoOcr || '').split(/\r?\n/)
  const celulares = []
  let nombre = ''
  for (let i = 0; i < lineas.length; i++) {
    for (const c of celularesEn(lineas[i])) {
      if (celulares.includes(c)) continue
      if (!celulares.length) nombre = nombreEncima(lineas, i)
      celulares.push(c)
    }
  }
  // La dirección es el ancla más segura: un "TLFO:09…" del remitente va ANTES del
  // nombre y, buscando encima de él, salía RODRIGO CASTILLO o nada.
  if (direccion) {
    const i = lineaDeDireccion(lineas, direccion)
    if (i >= 0) nombre = nombreEncima(lineas, i) || nombre
  }
  return { celulares, nombre, fecha: fechaDeGuia(textoOcr), cedulas: cedulasDeOcr(textoOcr) }
}

function nombreEncima(lineas, i) {
  for (let k = i - 1, vistas = 0; k >= 0 && vistas < 3; k--) {
    if (!String(lineas[k] || '').trim()) continue   // los renglones vacíos no cuentan
    const n = nombreDeLinea(lineas[k])
    if (n) return n
    vistas++
  }
  return ''
}

// La línea del OCR donde empieza la dirección: la que comparte más palabras
// (de 4+ letras) con el comienzo de la dirección del pie. Mínimo 2 en común.
function lineaDeDireccion(lineas, direccion) {
  const pal = (s) => sinAcentos(s).toUpperCase().replace(/[^A-Z0-9Ñ\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4)
  const meta = new Set(pal(direccion).slice(0, 6))
  let mejor = -1, puntos = 1
  const conUna = []
  lineas.forEach((l, i) => {
    const comunes = pal(l).filter(w => meta.has(w))
    if (comunes.length > puntos) { puntos = comunes.length; mejor = i }
    const pegada = sinAcentos(l).toUpperCase()   // "AVPAJONAL PLAZA NOAHLOCAL7"
    if ([...meta].some(w => w.length >= 6 && pegada.includes(w))) conUna.push(i)
  })
  // Dirección corta ("ALBORADA 10MA ETAPA MZ 401"): vale una palabra larga, si sale en UNA sola línea.
  return mejor < 0 && conUna.length === 1 ? conUna[0] : mejor
}

// El OCR deja basura de 1-2 letras al borde (el rótulo "Destinatario" girado):
// "E DANNY FABIAN RODRIGUEZ RIVERA" → "DANNY FABIAN RODRIGUEZ RIVERA". Una línea
// con muchos dígitos o con palabras sueltas no es un nombre.
function nombreDeLinea(linea) {
  const s = String(linea || '')
  const letras = (s.match(/\p{L}/gu) || []).length
  if (letras < 6 || (s.match(/\d/g) || []).length > 2) return ''
  const palabras = sinAcentos(s).toUpperCase().replace(/[^A-ZÑ\s]/g, ' ').split(/\s+/).filter(Boolean)
  while (palabras.length && palabras[0].length <= 2) palabras.shift()
  while (palabras.length && palabras[palabras.length - 1].length <= 1) palabras.pop()
  if (palabras.length < 2 || palabras.some(w => w.length < 2)) return ''
  return palabras.join(' ')
}

// Distancia de edición (Levenshtein) acotada: alcanza con saber si es 0, 1 o más.
export function casiIgual(a, b) {
  if (a === b) return true
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]; prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length] <= 1
}

// "María DE LOS ÁNGELES Portugal" y "Cristina DE LOS ÁNGELES Chamorro" compartían 3
// palabras y salían como la misma persona (9037448911): las partículas no cuentan.
const PARTICULAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LO', 'LOS'])
export const palabrasNombre = (s) => sinAcentos(s).toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !PARTICULAS.has(w))

/**
 * ¿El nombre del CRM y el de la guía son la misma persona? Se aceptan diferencias
 * de UNA letra por palabra ("Nahin"/"NAHIM", "Ordeñana"/"ORDENANA") y que a uno
 * de los dos le falte un nombre o apellido ("Marilyn Alexandra Valencia Delgado"
 * vs "MARILYN VALENCIA DELGADO"). Hacen falta 3 palabras en común, o TODAS si el
 * más corto tiene solo 2.
 */
export function mismoNombre(nombreCrm, nombreGuia) {
  const a = palabrasNombre(nombreCrm), b = palabrasNombre(nombreGuia)
  if (a.length < 2 || b.length < 2) return false
  const usadas = new Set()
  let comunes = 0
  for (const w of a) {
    const j = b.findIndex((x, k) => !usadas.has(k) && casiIgual(w, x))
    if (j >= 0) { usadas.add(j); comunes++ }
  }
  const corto = Math.min(a.length, b.length)
  return corto === 2 ? comunes === 2 : comunes >= 3
}

/** Las palabras del nombre de la guía que sirven para buscar en el CRM (las de 4+ letras). */
export const palabrasParaBuscar = (nombre) => palabrasNombre(nombre).filter(w => w.length >= 4)

// Estados en los que un pedido puede recibir su guía. COMPLETADO entra porque
// en la práctica las guías llegan también a pedidos ya marcados así (prueba del
// 9-oct: 2 de 5), pero solo si es RECIENTE: uno viejo ya se entregó.
export const ESTADOS_ABIERTOS = ['DESPACHO', 'EN_FABRICA', 'COMPLETADO']
export const DIAS_COMPLETADO = 45
// Solo si no hay ninguno de los de arriba, y SIEMPRE para confirmar a mano.
const ESTADOS_RAROS = ['ENTREGADO', 'PENDIENTE_FABRICA']
// Lo listo se despacha antes que lo que sigue en el taller.
const TURNO = { DESPACHO: 0, COMPLETADO: 1, EN_FABRICA: 2 }
const DIA = 864e5
const estadoDe = (p) => String(p?.estado_pedido || '').toUpperCase()

export const ESTADO_EN_PALABRAS = {
  DESPACHO: 'listo para despacho', EN_FABRICA: 'en fábrica', COMPLETADO: 'ya completado',
  ENTREGADO: 'ya entregado', PENDIENTE_FABRICA: 'todavía no entra a fábrica',
}
const conEstado = (p) => `${p.pedido_id} (${ESTADO_EN_PALABRAS[estadoDe(p)] || estadoDe(p)})`

const diaEc = (ms) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10)
/**
 * ☠️ Regla de Rodrigo (19-dic-2026): una guía NO puede ser de un pedido que se creó
 * después. Se compara por DÍA de Ecuador: el mismo día vale, porque a veces el
 * pedido se carga horas después de despacharlo. Sin alguna de las fechas, no opina.
 */
export function guiaAntesDelPedido(guiaMs, fechaPedido) {
  const p = Date.parse(fechaPedido)
  return Number.isFinite(guiaMs) && Number.isFinite(p) && diaEc(guiaMs) < diaEc(p)
}

/**
 * ¿Es creíble la fecha leída de la foto? Los números de guía van en orden, así que
 * una guía no puede ser más vieja que la del número anterior ni más nueva que el
 * mensaje que la trajo. El lector leyó "01-Nov" donde decía "11-Nov" en 6 guías
 * (19-dic-2026). Si al día solo le falta el 1 o el 2 de adelante se corrige; si no,
 * '' (y vale la fecha del mensaje).
 */
export function fechaCreible(fecha, fechaAnterior, fechaMensaje) {
  const t = Date.parse(fecha)
  if (!Number.isFinite(t)) return ''
  const min = Date.parse(fechaAnterior) - DIA, max = Date.parse(fechaMensaje) + 36e5
  const cabe = (x) => !(x < min) && !(x > max)
  if (cabe(t)) return fecha
  const arreglos = /-0\dT/.test(fecha) && Number.isFinite(min)
    ? ['1', '2'].map(d => fecha.replace(/-0(\dT)/, `-${d}$1`)).filter(f => cabe(Date.parse(f))) : []
  return arreglos.length === 1 ? arreglos[0] : ''
}

/**
 * El pedido al que va la guía. Reglas (19-dic-2026):
 *   · el pedido tiene que existir ANTES de la guía (guiaAntesDelPedido): se
 *     proponían pedidos creados semanas después;
 *   · los 45 días se cuentan desde la GUÍA, no desde hoy (las viejas caducaban);
 *   · primero el que está listo (DESPACHO), luego el completado, al final el que
 *     sigue en fábrica; entre iguales, el más nuevo.
 *
 * @param pedidos  [{ pedido_id, estado_pedido, fecha_pedido }] del cliente
 * @param conGuia  los pedido_id que ya tienen guía (Set, o Map pedido → números)
 * @param guiaMs   el instante de la guía
 * @returns {{ pedido, posibles, confirmar, motivo }}  `confirmar`: nunca registrar solo
 */
export function elegirPedido(pedidos, conGuia = new Set(), guiaMs = Date.now()) {
  const lista = Array.isArray(pedidos) ? pedidos : []
  if (!lista.length) return { pedido: null, motivo: 'es cliente, pero no tiene pedidos en el CRM' }
  const t = (p) => Date.parse(p.fecha_pedido)
  const aTiempo = lista.filter(p => !guiaAntesDelPedido(guiaMs, p.fecha_pedido))
  const reciente = (p) => t(p) >= guiaMs - DIAS_COMPLETADO * DIA
  const libres = aTiempo.filter(p => !conGuia.has(p.pedido_id))
  const ordenar = (xs) => xs.sort((a, b) =>
    (TURNO[estadoDe(a)] ?? 9) - (TURNO[estadoDe(b)] ?? 9) ||
    String(b.fecha_pedido || '').localeCompare(String(a.fecha_pedido || '')))
  const abiertos = ordenar(libres.filter(p => ESTADOS_ABIERTOS.includes(estadoDe(p)) && (estadoDe(p) !== 'COMPLETADO' || reciente(p))))
  if (abiertos.length > 1) {
    return { pedido: abiertos[0], posibles: abiertos.length, motivo: `tiene ${abiertos.length} pedidos donde podría ir: ${abiertos.slice(0, 4).map(conEstado).join(', ')}` }
  }
  if (abiertos.length) return { pedido: abiertos[0], posibles: 1, motivo: '' }

  const conSuGuia = aTiempo.filter(p => conGuia.has(p.pedido_id) && reciente(p))
    .sort((a, b) => String(b.fecha_pedido || '').localeCompare(String(a.fecha_pedido || '')))[0]
  if (conSuGuia) {
    const nums = conGuia.get?.(conSuGuia.pedido_id) || []
    return { pedido: null, motivo: `su pedido ${conSuGuia.pedido_id} ya tiene guía${nums.length ? ` (${nums.join(', ')})` : ''}: puede ser un reenvío, un cambio o un segundo paquete` }
  }
  const raro = ordenar(libres.filter(p => ESTADOS_RAROS.includes(estadoDe(p)) && reciente(p)))[0]
  if (raro) return { pedido: raro, posibles: 1, confirmar: true, motivo: `su pedido ${conEstado(raro)} no está en despacho` }
  if (!aTiempo.length) return { pedido: null, motivo: 'todos sus pedidos son posteriores a esta guía' }
  return { pedido: null, motivo: `es cliente, pero no tiene un pedido sin guía de los ${DIAS_COMPLETADO} días antes de esta` }
}

/**
 * ¿Esta línea del pedido es el ENVÍO y no una prenda? El taller nunca la marca
 * LISTO, así que hacía creer que a un pedido terminado le faltaba una prenda.
 * Solo si EMPIEZA así: "HOODIE … ENVÍO GRATIS" sí es una prenda.
 */
export const esLineaDeEnvio = (producto) => /^\s*envio\b/i.test(sinAcentos(producto))

/** ¿Esta prenda ya salió del taller? Misma regla que `todosItemsListos` del CRM (subestado 'LISTO' o 'A:LISTO|B:LISTO'). */
export function prendaLista(subestado) {
  const s = String(subestado || '').trim()
  if (s === 'ELIMINADO' || s === 'ENTREGADO_TIENDA') return true
  return s.includes(':') ? s.split('|').every(x => x.split(':')[1]?.trim() === 'LISTO') : s === 'LISTO'
}

/**
 * MANDARINA siempre despacha TODAS las prendas con la guía (Rodrigo, 22-dic-2026):
 * la guía cierra el pedido aunque el taller no haya marcado LISTO. Al pasar a
 * COMPLETADO, el trigger `pedidos_marcar_cortado` deja las prendas en LISTO.
 * Las demás tiendas siguen con la regla del envío parcial (19-dic-2026).
 */
export const guiaCierraPedido = (pedidoId) => /^MAN-/i.test(String(pedidoId || '').trim())

// ─── Fecha impresa en la guía y texto de la bitácora ────────────────────────

// Servientrega imprime el mes en inglés ("06-Oct-2026 | 19:20"); se aceptan
// también las abreviaturas en español por si cambia.
const MESES = { JAN: 0, ENE: 0, FEB: 1, MAR: 2, APR: 3, ABR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, AGO: 7, SEP: 8, SET: 8, OCT: 9, NOV: 10, DEC: 11, DIC: 11 }

/**
 * La fecha y hora impresas en la guía, como ISO con la zona de Ecuador
 * ("2026-10-06T19:20:00-05:00"), o '' si el OCR no la trae. Es la fecha REAL
 * del despacho: la del mensaje es la del reenvío y la del clic es la del clic.
 */
export function fechaDeGuia(textoOcr) {
  const m = String(textoOcr || '').match(/(\d{1,2})\s*-\s*([A-Za-z]{3})\s*-\s*(\d{4})\s*\|?\s*(\d{1,2})\s*:\s*(\d{2})/)
  if (!m) return ''
  const mes = MESES[m[2].toUpperCase()]
  const dia = Number(m[1]), anio = Number(m[3]), hora = Number(m[4]), min = Number(m[5])
  if (mes == null || dia < 1 || dia > 31 || hora > 23 || min > 59) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${anio}-${p(mes + 1)}-${p(dia)}T${p(hora)}:${p(min)}:00-05:00`
}

const MESES_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** "06-oct 19:20" en hora de Ecuador. */
export function fechaCortaEc(iso) {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const d = new Date(t - 5 * 3600e3)   // Ecuador no tiene horario de verano
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getUTCDate())}-${MESES_ES[d.getUTCMonth()]} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

/**
 * La línea de la bitácora del pedido con los datos del despacho:
 * "SERVIENTREGA #9036647895 📷 · despachada 06-oct 19:20 · PORTOVIEJO ·
 *  para MARILYN VALENCIA DELGADO (0988817811) · CDLA LA PAZ…"
 */
export function textoBitacora({ numero, foto, fechaGuia, destino, destinatario, celular, direccion, metodo }) {
  const partes = [`SERVIENTREGA #${numero}${foto ? ' 📷' : ''}`]
  const f = fechaCortaEc(fechaGuia)
  if (f) partes.push(`despachada ${f}`)
  if (destino) partes.push(destino)
  if (destinatario || celular) partes.push(`para ${[destinatario, celular && `(${celular})`].filter(Boolean).join(' ')}`)
  if (direccion) partes.push(direccion)
  if (metodo) partes.push({ celular: 'auto por celular', cedula: 'auto por cédula', nombre: 'auto por nombre', manual: 'asignada a mano' }[metodo] || metodo)
  return partes.join(' · ')
}

// ─── Pruebas de identidad: cédula, celular casi igual, dirección parecida ───

/**
 * ¿Es una cédula ecuatoriana válida? 10 dígitos, provincia 01-24 (o 30), tercer
 * dígito < 6 y dígito verificador módulo 10. Un RUC de persona natural es la
 * cédula + "001": se valida su cédula.
 *
 * ☠️ La cédula es LA llave con el CRM, pero hoy la guía de Servientrega NO la
 * imprime (9-oct-2026: el único número largo es el celular). Queda lista para el
 * día en que aparezca: si la guía trae una cédula que está en el CRM, gana sobre
 * el celular y el nombre.
 */
export function cedulaValida(s) {
  let d = String(s || '').replace(/\D/g, '')
  if (d.length === 13 && d.endsWith('001')) d = d.slice(0, 10)
  if (!/^\d{10}$/.test(d)) return ''
  const prov = Number(d.slice(0, 2))
  if (!((prov >= 1 && prov <= 24) || prov === 30) || Number(d[2]) >= 6) return ''
  let suma = 0
  for (let i = 0; i < 9; i++) {
    let v = Number(d[i]) * (i % 2 === 0 ? 2 : 1)
    if (v > 9) v -= 9
    suma += v
  }
  const verif = (10 - (suma % 10)) % 10
  return verif === Number(d[9]) ? d : ''
}

/** Las cédulas válidas que aparecen en el OCR (sin repetir). */
export function cedulasDeOcr(textoOcr) {
  const out = []
  // Por LÍNEA: con \s el patrón cruzaba el salto y pegaba la cédula con el
  // celular de abajo. Se prueba el número con separadores y cada tira de dígitos.
  for (const linea of String(textoOcr || '').split(/\r?\n/)) {
    const intentos = [...(linea.match(/\d[\d -]{8,15}\d/g) || []), ...(linea.match(/\d{10,13}/g) || [])]
    for (const crudo of intentos) {
      const c = cedulaValida(crudo)
      if (c && !out.includes(c)) out.push(c)
    }
  }
  return out
}

/** ¿Dos celulares iguales salvo UN dígito? (tipeo en el CRM o un dígito chico mal leído) */
export function celularCasiIgual(a, b) {
  const x = celularEc(a), y = celularEc(b)
  if (!x || !y) return false
  let dif = 0
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) dif++
  return dif <= 1
}

// Palabras que están en casi toda dirección y no prueban nada.
const COMUNES = new Set(['CALLE', 'CALLES', 'AVENIDA', 'ENTRE', 'FRENTE', 'DIAGONAL', 'CIUDAD', 'REFERENCIA', 'SERVIENTREGA', 'OFICINA', 'PRINCIPAL', 'SECTOR', 'LUGAR', 'CERCA', 'JUNTO', 'LADO', 'CASA', 'COLOR'])

/**
 * ¿La dirección del CRM y la de la guía son la misma? 3 palabras de 4+ letras en
 * común, sin contar las que sale en cualquier dirección (CALLE, ENTRE, …).
 * "piñas centro" vs "PINAS AV SUCRE…" NO alcanza: solo comparte la ciudad.
 */
export function direccionParecida(a, b) {
  const pal = (s) => new Set(sinAcentos(s).toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !COMUNES.has(w)))
  const x = pal(a), y = pal(b)
  let comunes = 0
  for (const w of x) if (y.has(w)) comunes++
  return comunes >= 3
}

/**
 * Varios clientes se llaman igual: ¿cuál es? El que además tenga el mismo celular
 * (perdonando 9/0 o un dígito) o la misma dirección. Si varios tienen la MISMA
 * dirección de la guía, son la misma persona cargada dos veces en el CRM: van todos.
 * @returns los clientes que quedan; [] si nada dice cuál es
 */
export function desempatar(clientes, { celulares = [], direccion = '' } = {}) {
  const porCel = clientes.filter(c => celulares.some(x => celularIgual90(x, c.celular) || celularCasiIgual(x, c.celular)))
  if (porCel.length === 1) return porCel
  return (porCel.length ? porCel : clientes).filter(c => direccionParecida(c.direccion, direccion))
}

/**
 * ¿El nombre de la guía NO contradice al del CRM? Basta UNA palabra en común
 * (con una letra de tolerancia). Sirve para el emparejado por celular: si el
 * celular cuadra pero el nombre es de otra persona (un familiar, un número
 * compartido), es una duda y no se registra solo.
 */
export function nombreCompatible(nombreCrm, nombreGuia) {
  const a = palabrasNombre(nombreCrm).filter(w => w.length >= 3)
  const b = palabrasNombre(nombreGuia).filter(w => w.length >= 3)
  if (!a.length || !b.length) return true   // sin nombre que comparar: no hay contradicción
  return a.some(w => b.some(x => casiIgual(w, x)))
}

// ─── Búsqueda para asignar a mano (26-oct-2026) ─────────────────────────────
//
// La búsqueda vieja fallaba justo en los casos que llegan a ⚠️: buscaba con
// TODAS las palabras a la vez (ilike encadenado) y sin quitar tildes, así que
// "ROSADO ESPINOZA AMBAR ELIZABETH" no encontraba a "Ámbar Rosado Espinoza"
// (la Á, y ELIZABETH no está en el CRM), y el celular con un dígito cambiado
// (0986970499 vs 0986979499) tampoco. Ahora se traen candidatos por CADA dato
// por separado y se ordenan por cuántas pruebas reúnen.

/**
 * Expresión regular (POSIX, para `imatch` de PostgREST) que no distingue tildes
 * ni la ñ: "ambar" → "[aáàäâ]mb[aáàäâ]r" encuentra "Ámbar"; "munoz" y "muñoz"
 * encuentran "Muñoz". La base no tiene `unaccent`.
 *
 * ☠️ Antes era un `ilike` con cada vocal cambiada por `_`: "Ana" → `%_n_%`
 * coincidía con 1.179 de 1.577 clientes y el `.limit(200)` dejaba fuera a la
 * Ana real; y la ñ (sinAcentos la vuelve n) no coincidía con la ñ guardada.
 * `palabraEntera` acota a palabras completas ("Ana" no trae a "Mariana").
 */
const VARIANTES = { a: '[aáàäâ]', e: '[eéèëê]', i: '[iíìïî]', o: '[oóòöô]', u: '[uúùüû]', n: '[nñ]' }
export function patronSinTildes(palabra, { palabraEntera = false } = {}) {
  const r = sinAcentos(palabra).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/[aeioun]/g, (c) => VARIANTES[c])
  return palabraEntera ? `\\m${r}\\M` : r
}

const palabrasDireccion = (s) => [...new Set(sinAcentos(s).toUpperCase().replace(/[^A-Z0-9\s]/g, ' ')
  .split(/\s+/).filter(w => w.length >= 4 && !COMUNES.has(w) && !/^\d+$/.test(w)))]

/** Las palabras de una dirección que vale la pena buscar: las 2 más largas y raras. */
export const palabrasDireccionParaBuscar = (s) =>
  palabrasDireccion(s).sort((a, b) => b.length - a.length).slice(0, 2)

/**
 * ¿Cuánto se parece un cliente del CRM a lo que dice la guía (o lo que se
 * escribió en el buscador)? Devuelve puntos para ordenar y las RAZONES, que se
 * muestran: quien asigna tiene que ver por qué aparece cada uno.
 */
export function puntuarCliente(cli, { celulares = [], cedula = '', nombre = '', direccion = '' } = {}) {
  let puntos = 0
  const razones = []
  if (cedula && String(cli.cedula || '').replace(/\D/g, '').startsWith(cedula)) {
    puntos += 100; razones.push('🪪 cédula')
  }
  const t9 = (s) => String(s || '').replace(/\D/g, '').slice(-9)
  if (celulares.some(c => t9(c).length === 9 && t9(c) === t9(cli.celular))) {
    puntos += 60; razones.push('📱 celular igual')
  } else if (celulares.some(c => celularIgual90(c, cli.celular))) {
    puntos += 50; razones.push('📱 celular igual (9 por 0)')
  } else if (celulares.some(c => celularCasiIgual(c, cli.celular))) {
    puntos += 35; razones.push('📱 celular a 1 dígito')
  }
  const buscadas = palabrasNombre(nombre).filter(w => w.length >= 3)
  if (buscadas.length) {
    const delCrm = palabrasNombre(cli.nombre).filter(w => w.length >= 3)
    const usadas = new Set()
    let n = 0
    for (const w of buscadas) {
      const j = delCrm.findIndex((x, k) => !usadas.has(k) && (x === w || casiIgual(x, w)))
      if (j >= 0) { usadas.add(j); n++ }
    }
    if (n) { puntos += 12 * n; razones.push(`👤 nombre ${n}/${buscadas.length}`) }
  }
  const dirBuscada = palabrasDireccion(direccion)
  if (dirBuscada.length) {
    const delCrm = new Set(palabrasDireccion(cli.direccion))
    const n = dirBuscada.filter(w => delCrm.has(w)).length
    if (n >= Math.min(2, dirBuscada.length)) { puntos += 8 * n; razones.push('📍 dirección') }
  }
  return { puntos, razones }
}

/** ¿Este pedido puede recibir una guía? (misma regla que `elegirPedido`). */
export function puedeRecibirGuia(p, conGuia = new Set(), ahoraMs = Date.now()) {
  const e = String(p?.estado_pedido || '').toUpperCase()
  if (!ESTADOS_ABIERTOS.includes(e) || conGuia.has(p.pedido_id)) return false
  return e !== 'COMPLETADO' || Date.parse(p.fecha_pedido) >= ahoraMs - DIAS_COMPLETADO * 864e5
}

/** Orden de los resultados: más pruebas primero; a igualdad, los que pueden recibir guía y los más nuevos. */
export function ordenarResultados(lista) {
  return [...(lista || [])].sort((a, b) =>
    (b.puntos - a.puntos) ||
    (Number(b.puede) - Number(a.puede)) ||
    String(b.fecha_pedido || '').localeCompare(String(a.fecha_pedido || '')))
}

/** Qué escribió en el buscador: número de pedido, cédula/celular o texto (nombre o dirección). */
export function tipoDeBusqueda(q) {
  const t = String(q || '').trim()
  // Solo el formato real de pedido (MAN-AND-6314, IND-XAV-12, o sin la marca:
  // AND-6314). ☠️ Antes bastaba "letras-": "Milagro-Guayas…" se buscaba como pedido.
  if (/^(MAN|IND)-/i.test(t) || /^[a-z]{3}-\d+$/i.test(t)) return { tipo: 'pedido', valor: t }
  const digitos = t.replace(/\D/g, '')
  if (digitos.length >= 7 && digitos.length === t.replace(/[\s+-]/g, '').length) return { tipo: 'numero', valor: digitos }
  return { tipo: 'texto', valor: t }
}

/**
 * ¿Lo escrito en el buscador del panel parece un NÚMERO DE GUÍA? Solo entonces se
 * ofrece buscarla en todo el CRM. Las guías de Servientrega son 10 dígitos que
 * empiezan con 90 (medido 20-nov-2026); se acepta un pedazo de 4+ dígitos.
 * No: un pedido (MAN-AND-6314), un celular (09[5-9]…, 9[5-9]…, 593…) ni texto.
 */
export function pareceNumeroDeGuia(q) {
  const t = String(q || '').trim()
  if (!/^[\d\s-]+$/.test(t)) return false
  const d = t.replace(/\D/g, '')
  if (d.length < 4) return false
  if (/^593/.test(d) || /^0?9[5-9]\d{7}$/.test(d)) return false
  return true
}
