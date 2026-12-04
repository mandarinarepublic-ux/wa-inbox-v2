'use client'
// 📱 Celular atado a un chat de Instagram/Facebook (3-dic-2026).
// Va arriba de la pestaña 📦 Ventas en REDES SOCIALES. Sin celular, es lo único que
// se ve en esa pestaña: pedido, link de pago, historial y notas trabajan por
// teléfono (ver lib/social-vinculo.js).
import { useState, useEffect } from 'react'
import { telefonoDeCelular, celularLegible } from '@/lib/social-vinculo'

const caja = { margin: '12px 12px 4px', padding: '10px 12px', background: '#0a1019', border: '1px solid #1e2d3d', borderRadius: 8 }
const titulo = { fontSize: 11, color: '#38bdf8', fontWeight: 800, letterSpacing: '.08em', margin: '0 0 6px' }
const boton = { padding: '7px 10px', borderRadius: 6, fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }

export default function CelularSocial({ vinculo, sugeridos = [], onGuardar, onQuitar }) {
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  // Cambió el chat (o se ató/soltó): empezar limpio.
  const tel = vinculo?.telefono || ''
  useEffect(() => { setEditando(false); setValor(''); setError('') }, [tel])

  const guardar = async (texto) => {
    const t = telefonoDeCelular(texto)
    if (!t) { setError('Ese no es un celular de Ecuador (ej: 0991234567)'); return }
    setGuardando(true); setError('')
    try { await onGuardar(t); setEditando(false); setValor('') }
    catch (e) { setError(e.message || 'No se pudo guardar') }
    finally { setGuardando(false) }
  }

  if (tel && !editando) {
    const pedidos = vinculo?.pedidos || []
    return (
      <div style={caja}>
        <p style={titulo}>📱 CELULAR DEL CLIENTE</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: '#e2e8f0', fontFamily: 'monospace' }}>{celularLegible(tel)}</span>
          <button onClick={() => { setValor('0' + tel.slice(3)); setEditando(true) }}
            style={{ ...boton, marginLeft: 'auto', background: 'transparent', border: '1px solid #1e2d3d', color: '#94a3b8' }}>
            ✏️ Cambiar
          </button>
        </div>
        {pedidos.length > 0 && (
          <div style={{ fontSize: 12, color: '#10b981', marginTop: 6, fontWeight: 700 }}>
            📦 Pedidos creados desde este chat: {pedidos.join(' · ')}
          </div>
        )}
      </div>
    )
  }

  // Los sugeridos que no son el que ya está atado.
  const otros = sugeridos.filter(s => s !== tel).slice(0, 3)
  return (
    <div style={caja}>
      <p style={titulo}>📱 CELULAR DEL CLIENTE</p>
      {!tel && (
        <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 8, lineHeight: 1.4 }}>
          Para crear el pedido o el link de pago, ata este chat al celular del cliente.
          Se guarda una sola vez.
        </div>
      )}
      {otros.map(s => (
        <button key={s} onClick={() => guardar(s)} disabled={guardando}
          style={{ ...boton, display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, background: 'rgba(56,189,248,.1)', border: '1px solid rgba(56,189,248,.4)', color: '#38bdf8' }}>
          💡 Lo escribió en el chat: <b style={{ fontFamily: 'monospace' }}>{celularLegible(s)}</b> → Usar
        </button>
      ))}
      <div style={{ display: 'flex', gap: 6 }}>
        <input value={valor} onChange={e => { setValor(e.target.value); setError('') }}
          onKeyDown={e => { if (e.key === 'Enter') guardar(valor) }}
          inputMode="tel" placeholder="0991234567" aria-label="Celular del cliente"
          style={{ flex: 1, minWidth: 0, padding: '7px 9px', background: '#07111d', border: '1px solid #1e2d3d', borderRadius: 6, color: '#e2e8f0', fontSize: 14, fontFamily: 'monospace' }} />
        <button onClick={() => guardar(valor)} disabled={guardando || !valor.trim()}
          style={{ ...boton, background: 'linear-gradient(135deg,#10b981,#059669)', border: '1px solid rgba(16,185,129,.4)', color: '#fff', opacity: (guardando || !valor.trim()) ? .5 : 1 }}>
          {guardando ? '…' : 'Guardar'}
        </button>
      </div>
      {error && <div style={{ fontSize: 12, color: '#f87171', marginTop: 6 }}>{error}</div>}
      {tel && (
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <button onClick={() => setEditando(false)} style={{ ...boton, background: 'transparent', border: '1px solid #1e2d3d', color: '#94a3b8' }}>Cancelar</button>
          <button onClick={() => { if (window.confirm('¿Soltar el celular de este chat? Los pedidos ya creados no se tocan.')) onQuitar?.() }}
            style={{ ...boton, marginLeft: 'auto', background: 'transparent', border: '1px solid rgba(248,113,113,.4)', color: '#f87171' }}>Soltar celular</button>
        </div>
      )}
    </div>
  )
}
