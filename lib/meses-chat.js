// lib/meses-chat.js — el hilo de un chat partido por MES, con los meses viejos plegados.
//
// Pedido de Rodrigo (20-oct-2026): hay chats con meses de historia (el suyo, sobre
// todo) y para llegar a lo de hoy había que atravesarlo todo. Los ÚLTIMOS 30 DÍAS
// van siempre abiertos; lo más viejo queda por mes en una línea "Mostrar septiembre
// 2026 · 34 mensajes" que se abre con un clic.
//
// ☠️ Antes se abría solo el mes CALENDARIO: el 7-dic-2026 un chat con el pedido y el
// pago del 28-nov se veía casi vacío y parecía que faltaban mensajes.
//
// ⚠️ Si el cliente no escribió en 30 días, el ÚLTIMO mes con mensajes también va
// abierto: si no, el chat se abriría vacío, todo plegado, y parecería que se
// borraron los mensajes (el mismo susto de la ventana de 3000).

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** Días que se ven siempre, sin plegar. */
export const DIAS_ABIERTOS = 30
const RECIENTE = 'reciente'

/** 'AAAA-MM' de una fecha (hora local del navegador, igual que los separadores de día). */
export function claveMes(d) {
  if (!(d instanceof Date) || isNaN(d)) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** 'septiembre 2026' a partir de 'AAAA-MM'. */
export function nombreMes(clave) {
  const [a, m] = String(clave).split('-')
  const nombre = MESES[Number(m) - 1]
  return nombre ? `${nombre} ${a}` : 'sin fecha'
}

/**
 * Parte `msgs` (ya ordenados del más viejo al más nuevo) en tramos: uno por
 * mes para lo viejo y uno solo ('reciente') con los últimos DIAS_ABIERTOS días.
 * Devuelve [{ clave, nombre, msgs, siempreAbierto }] en el mismo orden.
 *
 * Un mensaje sin fecha legible se queda en el tramo del mensaje anterior: nunca se
 * esconde en un tramo propio ni se pierde (sin dato NO significa sin fila).
 */
export function tramosPorMes(msgs, fechaDe, ahora = new Date()) {
  // Corte a medianoche: un día nunca queda partido entre plegado y abierto.
  const desde = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - DIAS_ABIERTOS)
  const claveDe = (d) => (claveMes(d) && d >= desde ? RECIENTE : claveMes(d))
  const tramos = []
  for (const m of msgs || []) {
    const clave = claveDe(fechaDe(m)) || tramos[tramos.length - 1]?.clave || ''
    const ultimo = tramos[tramos.length - 1]
    if (ultimo && ultimo.clave === clave) ultimo.msgs.push(m)
    else tramos.push({ clave, nombre: nombreMes(clave), msgs: [m], siempreAbierto: false })
  }
  tramos.forEach((t, i) => {
    t.siempreAbierto = t.clave === RECIENTE || i === tramos.length - 1 || !t.clave
  })
  return tramos
}
