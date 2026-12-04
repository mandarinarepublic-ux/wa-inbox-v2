// lib/social-vinculo.js — atar un chat de Instagram/Facebook a un CELULAR real (3-dic-2026).
//
// Un chat de IG/FB no trae teléfono: solo el id de Meta (sender_id). Todo lo de la
// pestaña 📦 Ventas (pedido manual, link de pago, historial, notas) se busca por
// celular, así que antes no existía en redes. Ahora la vendedora ata el chat a un
// celular UNA vez (tabla inbox.social_vinculos) y desde ahí el panel trabaja con
// ese número, igual que en WhatsApp.
//
// ☠️ Nunca mandar al CRM el `canal:sender_id` como si fuera teléfono: el CRM cruza
// por los últimos 9 dígitos y podría pegarlo con un cliente que no tiene nada que
// ver. Sin celular atado, la pestaña solo muestra el recuadro para escribirlo.
//
// Puro (sin Supabase ni React) para poder probarlo con node:test.

/**
 * Lo que escribe la vendedora o el cliente → formato del inbox (593 + 9 dígitos,
 * móvil: empieza en 9). '' si no es un celular de Ecuador.
 *   0991234567 · 991234567 · +593 99 123 4567 · 593-99-123-4567 → 593991234567
 */
export function telefonoDeCelular(texto) {
  const d = String(texto || '').replace(/\D/g, '')
  if (/^5939\d{8}$/.test(d)) return d
  if (/^09\d{8}$/.test(d)) return '593' + d.slice(1)
  if (/^9\d{8}$/.test(d)) return '593' + d
  return ''
}

/** 593991234567 → 099 123 4567 (para leerlo de un vistazo). */
export function celularLegible(telefono) {
  const t = telefonoDeCelular(telefono)
  if (!t) return String(telefono || '')
  const l = '0' + t.slice(3)
  return `${l.slice(0, 3)} ${l.slice(3, 6)} ${l.slice(6)}`
}

// Un celular dentro de un texto libre: opcional +593/593/0, luego 9 y 8 dígitos
// más, con espacios, puntos o guiones sueltos en medio. Los bordes (?<!\d) y
// (?!\d) evitan sacar un "celular" del medio de una cédula o un número de pedido.
const RE_CELULAR = /(?<![\d])(?:\+?\s*593[\s.-]*|0)?9(?:[\s.-]?\d){8}(?![\d])/g

/**
 * Celulares que el CLIENTE escribió en el chat, del más reciente al más viejo y
 * sin repetir. Solo mensajes del cliente: un número que mandamos nosotros (el de
 * la tienda, una cuenta de banco) no es el suyo.
 * `mensajes` = [{ from: 'user'|'agent'|..., text }] en orden cronológico.
 */
export function celularesEnChat(mensajes) {
  const vistos = new Set()
  const out = []
  for (const m of [...(mensajes || [])].reverse()) {
    if (m?.from !== 'user') continue
    for (const hallado of String(m.text || '').match(RE_CELULAR) || []) {
      const t = telefonoDeCelular(hallado)
      if (t && !vistos.has(t)) { vistos.add(t); out.push(t) }
    }
  }
  return out
}

/** Clave del vínculo en el navegador: el mismo hilo DM de un canal. */
export const claveVinculo = (canal, senderId) => `${String(canal || '').toUpperCase()}:${senderId}`
