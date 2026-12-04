import { NextResponse } from 'next/server'
import {
  getSocialVinculosSupabase, guardarSocialVinculoSupabase,
  agregarPedidoSocialVinculoSupabase, borrarSocialVinculoSupabase,
} from '@/lib/social-supabase'
import { telefonoDeCelular } from '@/lib/social-vinculo'

// 📦 Vínculo de un chat de Instagram/Facebook con un CELULAR real (3-dic-2026).
//   GET                                   → [{ canal, sender_id, telefono, pedidos }]
//   POST { canal, sender_id, telefono }   → ata / cambia el celular
//   POST { canal, sender_id, pedidoId }   → suma un pedido creado desde ese chat
//   DELETE ?canal=&sender_id=             → suelta el celular
export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET() {
  try {
    return NextResponse.json(await getSocialVinculosSupabase())
  } catch (err) {
    console.error('[/api/social/vinculo GET]', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(req) {
  try {
    const { canal, sender_id, telefono, pedidoId } = await req.json()
    if (!canal || !sender_id) return NextResponse.json({ error: 'faltan canal y sender_id' }, { status: 400 })
    if (pedidoId) {
      return NextResponse.json(await agregarPedidoSocialVinculoSupabase(canal, sender_id, pedidoId))
    }
    const tel = telefonoDeCelular(telefono)
    if (!tel) return NextResponse.json({ error: 'Ese no es un celular de Ecuador (ej: 0991234567)' }, { status: 400 })
    return NextResponse.json(await guardarSocialVinculoSupabase(canal, sender_id, tel))
  } catch (err) {
    console.error('[/api/social/vinculo POST]', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function DELETE(req) {
  try {
    const sp = new URL(req.url).searchParams
    const canal = sp.get('canal'), sender_id = sp.get('sender_id')
    if (!canal || !sender_id) return NextResponse.json({ error: 'faltan canal y sender_id' }, { status: 400 })
    return NextResponse.json(await borrarSocialVinculoSupabase(canal, sender_id))
  } catch (err) {
    console.error('[/api/social/vinculo DELETE]', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
