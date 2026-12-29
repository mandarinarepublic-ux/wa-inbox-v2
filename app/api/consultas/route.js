import { NextResponse } from 'next/server'
import { listarConsultas, abrirConsulta, cerrarConsulta, descartarConsulta, trabarConsulta, anotarEnvio } from '@/lib/consultas-registro'

// 🙋 Consultas de la ronda. Detrás del candado del middleware: la pantalla entra con
// la sesión y la ronda con su token. Ver lib/consultas-mandi.js.
//   GET                                      → las abiertas + respuestas
//   POST { accion:'abrir', tipo, pregunta… }  → { codigo }
//   POST { accion:'enviada', codigo, wamid }  → qué WhatsApp le llegó
//   POST { accion:'motivo', codigo, motivo }  → respondida, pero trabada
//   POST { accion:'cerrar', codigo, respuesta } → sale de la tabla
//   POST { accion:'descartar', codigo }       → el botón 🗑️ de la tarjeta
export const dynamic = 'force-dynamic'

const fallo = (e) => {
  console.error('[consultas]', e)
  return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 })
}

export async function GET() {
  try { return NextResponse.json({ ok: true, ...(await listarConsultas()) }) } catch (e) { return fallo(e) }
}

export async function POST(req) {
  try {
    const b = await req.json().catch(() => ({}))
    const acciones = {
      abrir: () => abrirConsulta(b),
      enviada: () => anotarEnvio(b.codigo, b.wamid),
      motivo: () => trabarConsulta(b.codigo, b.motivo),
      cerrar: () => cerrarConsulta(b.codigo, b.respuesta),
      descartar: () => descartarConsulta(b.codigo),
    }
    if (!Object.hasOwn(acciones, b.accion)) return NextResponse.json({ ok: false, error: 'Acción desconocida' }, { status: 400 })
    return NextResponse.json({ ok: true, codigo: await acciones[b.accion]() })
  } catch (e) { return fallo(e) }
}
