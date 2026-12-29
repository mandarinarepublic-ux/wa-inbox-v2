// 🙋 PENDIENTES DE MANDI: lo que la ronda le preguntó a Rodrigo y sigue abierto.
// Solo decisiones puras (sin red); la base está en lib/consultas-registro.js.
//
// La tabla INFORMA. Se responde siempre por WhatsApp: el botón abre el chat de
// MANDI con el inicio de la respuesta ya escrito. WhatsApp no tiene enlace a un
// mensaje puntual, por eso el código viaja en el texto.

// ⚠️ Archivo gemelo en ind-inbox-next: lo ÚNICO distinto entre los dos es MARCA.
export const MARCA = {
  vip: '593987498489',            // Rodri VIP: a quien se le pregunta
  numero: '593983745757',         // el número de MANDI, a donde responde
  loop: 'Mandi',
  titulo: 'Pendientes de Mandi',
  // Cómo tiene guardado ese número en su WhatsApp. Cada quien lo cambia en la cajita.
  contacto: 'Mandarina republic ecuador',
  colores: { fondo: '#080d14', tarjeta: '#0d1828', borde: '#1e2d3d', texto: '#e2e8f0', suave: '#94a3b8', tenue: '#7c8ba1', acento: '#f472b6' },
}
export const VIP = MARCA.vip

const wa = (texto) => `https://wa.me/${MARCA.numero}?text=${encodeURIComponent(texto)}`

/**
 * En el celular el enlace abre la app en la misma conversación. En la compu abría una
 * pestaña NUEVA de WhatsApp Web por clic, y no se puede evitar: WhatsApp corta el
 * vínculo con quien lo abre (cross-origin-opener-policy) y una página no ve las demás
 * pestañas. Por eso en la compu el botón COPIA y Rodrigo pega (29-dic-2026).
 */
export const esCelular = (ua) => /Android|iPhone|iPad|iPod/i.test(String(ua || ''))

const boton = (id, enCelular, enCompu, copia) => ({ id, texto: enCelular, textoCompu: enCompu, copia, url: wa(copia) })

/** Botones de una tarjeta. Los pagos llevan además "Confirmar", ya completo. */
export function botonesDe({ codigo, tipo }) {
  if (tipo === 'PAGO') {
    return [
      boton('confirmar', '✅ Confirmar', '📋 Copiar "confirmado"', `PAGO ${codigo}: confirmado`),
      boton('responder', '💬 Responder', '📋 Copiar referencia', `PAGO ${codigo}: `),
    ]
  }
  return [boton('responder', '💬 Responder', '📋 Copiar referencia', `RESPUESTA ${codigo}: `)]
}

/** "RESPUESTA C701: sí" → { codigo:'C701', texto:'sí' }. Sin código al inicio → null. */
export function leerRespuesta(texto) {
  const m = String(texto || '').match(/^\s*(?:(?:RESPUESTA|PAGO|CONSULTA)\s+)?([CP]\d+)\b[\s:.-]*([\s\S]*)$/i)
  return m ? { codigo: m[1].toUpperCase(), texto: m[2].trim() } : null
}

/**
 * Pega a cada consulta abierta lo que Rodrigo ya contestó. Manda el código escrito
 * sobre la cita (es más explícito). Una reacción no es una respuesta, y el código
 * solo ("RESPUESTA C701:" enviado sin completar) tampoco.
 * `mensajes`: [{ id, fecha, tipo, texto, media_url, cita }]
 */
export function conRespuestas(consultas, mensajes) {
  const porCodigo = new Map(consultas.map(c => [c.codigo, c]))
  const porMensaje = new Map(consultas.filter(c => c.wa_message_id).map(c => [c.wa_message_id, c]))
  const respuestas = new Map()
  for (const m of [...mensajes].sort((a, b) => new Date(a.fecha) - new Date(b.fecha))) {
    if (m.tipo === 'reaction') continue
    const leida = leerRespuesta(m.texto)
    const conCodigo = leida && porCodigo.get(leida.codigo)
    const c = conCodigo || porMensaje.get(m.cita)
    if (!c || new Date(m.fecha) < new Date(c.creada_en)) continue
    const texto = conCodigo ? leida.texto : String(m.texto || '').trim()
    if (!texto && !m.media_url) continue
    if (!respuestas.has(c.codigo)) respuestas.set(c.codigo, [])
    respuestas.get(c.codigo).push({ id: m.id, fecha: m.fecha, texto, media_url: m.media_url || null })
  }
  return consultas.map(c => ({ ...c, respuestas: respuestas.get(c.codigo) || [] }))
}

/**
 * ¿Le toca responder? Apenas responde, la tarjeta sale de la página (Rodrigo,
 * 29-dic-2026), aunque la ronda todavía no lo ejecute: la ronda la sigue viendo en su
 * `lista`. Vuelve solo si la ronda se trabó DESPUÉS de su última respuesta.
 */
export function esperaRespuesta(c) {
  const ultima = c.respuestas[c.respuestas.length - 1]
  if (!ultima) return true
  return Boolean(c.motivo) && new Date(c.motivo_en || 0) >= new Date(ultima.fecha)
}

/** "hace 5 min" · "hace 3 h" · "hace 2 d" */
export function hace(iso, ahora = Date.now()) {
  const min = Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60000))
  if (min < 60) return `hace ${min} min`
  if (min < 1440) return `hace ${Math.floor(min / 60)} h`
  return `hace ${Math.floor(min / 1440)} d`
}
