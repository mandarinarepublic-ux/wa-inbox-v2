// 🙋 Consultas de la ronda, lado servidor (inbox.consultas_mandi).
import { getSupabase, CUENTA } from '@/lib/supabase'
import { conRespuestas, VIP } from '@/lib/consultas-mandi'

const lanzar = (error) => { if (error) throw new Error(error.message) }
const txt = (v, max = 2000) => { const s = String(v ?? '').trim(); return s ? s.slice(0, max) : null }

/** Las abiertas, la más antigua primero, con lo que quien decide ya contestó. */
export async function listarConsultas() {
  const sb = getSupabase()
  const { data, error } = await sb.from('consultas_mandi').select('*')
    .eq('cuenta', CUENTA).eq('estado', 'ABIERTA').order('creada_en').order('codigo').limit(500)
  lanzar(error)
  // La ventana de 24 h la abre quien decide al escribir: cerrada, la consulta solo se ve acá.
  const { data: ultimo, error: e2 } = await sb.from('mensajes').select('fecha')
    .eq('cuenta', CUENTA).eq('telefono', VIP).eq('direccion', 'ENTRANTE').order('fecha', { ascending: false }).limit(1)
  lanzar(e2)
  const fecha = ultimo?.[0]?.fecha
  const whatsappAbierto = Boolean(fecha) && Date.now() - new Date(fecha).getTime() < 24 * 3600 * 1000
  // Las que quien decide descartó: la ronda no se entera de otra forma (no hay mensaje).
  const { data: descartadas, error: e4 } = await sb.from('consultas_mandi').select('codigo, cliente, celular, pregunta, cerrada_en')
    .eq('cuenta', CUENTA).eq('estado', 'DESCARTADA').gte('cerrada_en', new Date(Date.now() - 48 * 3600 * 1000).toISOString())
    .order('cerrada_en', { ascending: false }).limit(100)
  lanzar(e4)
  if (!data.length) return { consultas: [], descartadas, whatsappAbierto }

  // Los más nuevos primero: si algún día pasan de 1000, se pierde lo viejo y no lo de hoy.
  const { data: msgs, error: e3 } = await sb.from('mensajes')
    .select('id:wa_message_id, fecha, tipo, texto, media_url, cita:raw->context->>id')
    .eq('cuenta', CUENTA).eq('telefono', VIP).eq('direccion', 'ENTRANTE')
    .gte('fecha', data[0].creada_en).order('fecha', { ascending: false }).limit(1000)
  lanzar(e3)
  return { consultas: conRespuestas(data, msgs), descartadas, whatsappAbierto }
}

/** Anota una consulta y devuelve su código. `codigo` solo para traer las que ya tenían uno. */
export async function abrirConsulta(d) {
  const tipo = String(d.tipo || '').toUpperCase()
  if (!['CONSULTA', 'PAGO'].includes(tipo)) throw new Error('tipo tiene que ser CONSULTA o PAGO')
  if (!txt(d.pregunta)) throw new Error('Falta la pregunta')
  // Termina en un href: solo https, nunca `javascript:` ni otro esquema.
  if (txt(d.foto_url) && !/^https:\/\//i.test(txt(d.foto_url))) throw new Error('foto_url tiene que empezar con https://')
  const fila = {
    cuenta: CUENTA, tipo, cliente: txt(d.cliente), celular: txt(d.celular), canal: txt(d.canal),
    pedido_id: txt(d.pedido_id), detalle: txt(d.detalle), pregunta: txt(d.pregunta),
    foto_url: txt(d.foto_url), wa_message_id: txt(d.wa_message_id),
  }
  if (d.codigo) {
    const codigo = String(d.codigo).toUpperCase()
    if (!(tipo === 'PAGO' ? /^P\d+$/ : /^C\d+$/).test(codigo)) throw new Error(`Código inválido: ${codigo}`)
    fila.codigo = codigo
  }
  if (d.creada_en) fila.creada_en = d.creada_en
  const { data, error } = await getSupabase().from('consultas_mandi').insert(fila).select('codigo').single()
  lanzar(error)
  return data.codigo
}

/** Cambia una consulta ABIERTA. Si no hay ninguna con ese código, lo dice (nunca un ok vacío). */
export async function cambiarConsulta(codigo, cambios) {
  const { data, error } = await getSupabase().from('consultas_mandi').update(cambios)
    .eq('cuenta', CUENTA).eq('codigo', String(codigo || '').toUpperCase()).eq('estado', 'ABIERTA').select('codigo')
  lanzar(error)
  if (!data.length) throw new Error(`No hay una consulta abierta ${codigo}`)
  return data[0].codigo
}

export const cerrarConsulta = (codigo, respuesta) =>
  cambiarConsulta(codigo, { estado: 'RESPONDIDA', respuesta: txt(respuesta), motivo: null, cerrada_en: new Date().toISOString() })
/** 🗑️ Ya no hace falta decidirla. No es una respuesta: la ronda no ejecuta nada por esto. */
export const descartarConsulta = (codigo) => cambiarConsulta(codigo, { estado: 'DESCARTADA', motivo: null, cerrada_en: new Date().toISOString() })
export const trabarConsulta = (codigo, motivo) => cambiarConsulta(codigo, { motivo: txt(motivo), motivo_en: new Date().toISOString() })
export const anotarEnvio = (codigo, wamid) => cambiarConsulta(codigo, { wa_message_id: txt(wamid) })
