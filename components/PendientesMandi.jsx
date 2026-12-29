'use client'
import React, { useState, useEffect, useCallback } from 'react'
import { listarConsultasMandi } from '@/lib/api-client'
import { botonesDe, esCelular, hace, esperaRodrigo } from '@/lib/consultas-mandi'

// ── Pestaña 🙋 PENDIENTES DE MANDI ────────────────────────────────────────────
// Lo que Mandi necesita que Rodrigo decida. Solo INFORMA: los botones abren
// WhatsApp con el inicio de la respuesta. Apenas responde, sale de la página.

const ROSA = '#f472b6'
const CRM_PEDIDO = (id) => `https://crm.apps.mandarinaec.com/dashboard/pedido/${encodeURIComponent(id)}`
const boton = { padding: '9px 14px', borderRadius: 10, fontWeight: 800, fontSize: 13, textDecoration: 'none', fontFamily: 'Outfit,sans-serif' }

// La extensión (extension/whatsapp-mandi) deja esta marca en la página. Con ella, el
// botón además pasa a la pestaña de WhatsApp ya abierta; sin ella, solo copia.
const hayExtension = () => Boolean(document.documentElement.dataset.extensionWhatsapp)
// ⚠️ Igual a la "version" de extension/whatsapp-mandi/manifest.json (hay prueba).
const VERSION_EXTENSION = '1.2.0'
const extensionAlDia = () => document.documentElement.dataset.extensionWhatsapp === VERSION_EXTENSION

function DescargarExtension() {
  return (
    <details style={{ marginTop: 26, fontSize: 12, color: '#7c8ba1', lineHeight: 1.6 }}>
      <summary style={{ cursor: 'pointer' }}>{hayExtension() ? '🧩 Hay una versión nueva de la extensión de WhatsApp' : '🧩 ¿Quieres que el botón te lleve al chat de Mandi en el WhatsApp que ya tienes abierto?'}</summary>
      <ol style={{ margin: '8px 0 0', paddingLeft: 20 }}>
        <li><a href="/extension-whatsapp.zip" download style={{ color: '#25d366', fontWeight: 700 }}>Descarga la extensión</a> y {hayExtension() ? 'reemplaza los archivos de la carpeta que ya tenías' : 'descomprímela en una carpeta que no vayas a borrar'}.</li>
        <li>En Chrome abre <b style={{ color: '#94a3b8', userSelect: 'all' }}>chrome://extensions</b> y {hayExtension() ? 'toca la flecha circular ↻ de la extensión.' : 'prende «Modo de desarrollador».'}</li>
        {!hayExtension() && <li>Toca «Cargar descomprimida» y elige la carpeta <b style={{ color: '#94a3b8' }}>whatsapp-mandi</b>.</li>}
        <li>Refresca el inbox.</li>
      </ol>
    </details>
  )
}

// En la compu: copia la referencia y lo dice. Si el navegador no deja copiar, muestra
// el texto para hacerlo a mano (nunca un "copiado" falso).
function BotonCopiar({ b, estilo }) {
  const [estado, setEstado] = useState('')
  useEffect(() => {
    if (estado !== 'ok') return
    const t = setTimeout(() => setEstado(''), 4000)
    return () => clearTimeout(t)
  }, [estado])
  const copiar = async () => {
    try { await navigator.clipboard.writeText(b.copia); setEstado('ok') } catch { setEstado('fallo'); return }
    if (hayExtension()) document.dispatchEvent(new CustomEvent('mandi:ir-a-whatsapp', { detail: b.copia }))
  }
  if (estado === 'fallo') return <span style={{ fontSize: 13, color: '#f59e0b' }}>No se pudo copiar. Escribe: <b style={{ userSelect: 'all' }}>{b.copia.trim()}</b></span>
  return <button onClick={copiar} title={b.copia} style={{ ...estilo, cursor: 'pointer' }}>{estado === 'ok' ? (extensionAlDia() ? '✅ Listo en WhatsApp: completa y envía' : '✅ Copiado: pégalo en WhatsApp') : b.textoCompu}</button>
}

function Tarjeta({ c }) {
  const celular = esCelular(navigator.userAgent)
  const pago = c.tipo === 'PAGO'
  const horas = (Date.now() - new Date(c.creada_en).getTime()) / 3600000
  return (
    <div style={{ background: '#0d1828', border: `1px solid ${c.motivo ? '#f59e0b88' : '#1e2d3d'}`, borderRadius: 12, padding: '12px 14px' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline', fontSize: 12, color: '#94a3b8' }}>
        <b style={{ color: pago ? '#38bdf8' : '#f59e0b' }}>{pago ? '💳 PAGO' : '🟠 CONSULTA'} {c.codigo}</b>
        <span style={{ color: horas >= 3 ? '#f87171' : '#94a3b8', fontWeight: 700 }}>{hace(c.creada_en)}</span>
        {c.canal && <span>{c.canal}</span>}
      </div>
      <div style={{ marginTop: 5, fontSize: 14, color: '#e2e8f0', fontWeight: 800, overflowWrap: 'anywhere' }}>
        {c.cliente || 'Sin nombre'}{c.celular && <span style={{ color: '#94a3b8', fontWeight: 600 }}> · 📱 {c.celular}</span>}
      </div>
      {c.detalle && <div style={{ marginTop: 5, fontSize: 13, color: '#94a3b8', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.45 }}>{c.detalle}</div>}
      <div style={{ marginTop: 7, fontSize: 15, color: '#e2e8f0', fontWeight: 700, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.4 }}>{c.pregunta}</div>
      {c.motivo && <div style={{ marginTop: 8, fontSize: 13, color: '#f59e0b', overflowWrap: 'anywhere' }}>⚠️ Falta algo más: {c.motivo}</div>}
      {!c.wa_message_id && <div style={{ marginTop: 8, fontSize: 12, color: '#f59e0b' }}>📵 Esta no te llegó por WhatsApp.</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 11, flexWrap: 'wrap', alignItems: 'center' }}>
        {botonesDe(c).map(b => {
          const estilo = {
            ...boton, background: b.id === 'confirmar' ? '#059669' : 'rgba(37,211,102,.14)',
            border: '1px solid rgba(37,211,102,.45)', color: b.id === 'confirmar' ? '#fff' : '#25d366',
          }
          return celular
            ? <a key={b.id} href={b.url} target="_blank" rel="noreferrer" style={estilo}>{b.texto}</a>
            : <BotonCopiar key={b.id} b={b} estilo={estilo} />
        })}
        {c.foto_url && <a href={c.foto_url} target="_blank" rel="noreferrer" style={{ ...boton, border: '1px solid #1e2d3d', color: '#94a3b8' }}>📷 Ver foto</a>}
        {c.pedido_id && <a href={CRM_PEDIDO(c.pedido_id)} target="_blank" rel="noreferrer" style={{ ...boton, border: '1px solid #1e2d3d', color: '#94a3b8' }}>🔗 {c.pedido_id}</a>}
      </div>
    </div>
  )
}

export default function PendientesMandi({ active, onCuantas }) {
  const [datos, setDatos] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const d = await listarConsultasMandi()
      setDatos(d); setError(''); onCuantas?.(d.consultas.filter(esperaRodrigo).length)
    } catch (e) { setError(e.message) } finally { setCargando(false) }
  }, [onCuantas])

  // Abierta: cada minuto. Cerrada: cada 5, solo para el contador de la pestaña.
  // Con la ventana del navegador oculta no pide nada; al volver, se pone al día.
  useEffect(() => {
    const siVisible = () => { if (document.visibilityState === 'visible') cargar() }
    siVisible()
    const t = setInterval(siVisible, active ? 60000 : 300000)
    if (active) document.addEventListener('visibilitychange', siVisible)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', siVisible) }
  }, [active, cargar])

  if (!active) return null
  const consultas = (datos?.consultas || []).filter(esperaRodrigo)
  return (
    <div style={{ flex: 1, overflowY: 'auto', height: '100%', background: '#080d14' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '22px 16px 60px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#e2e8f0', flex: 1 }}>🙋 Pendientes de Mandi {datos && <span style={{ color: ROSA }}>({consultas.length})</span>}</div>
          <button onClick={cargar} disabled={cargando} aria-label="Recargar" title="Recargar" style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #1e2d3d', background: 'transparent', color: '#94a3b8', cursor: 'pointer', fontFamily: 'inherit' }}>{cargando ? '…' : '🔄'}</button>
        </div>
        <div style={{ fontSize: 12, color: '#7c8ba1', marginTop: 4, lineHeight: 1.5 }}>
          Lo que Mandi necesita que decidas. Toca el botón, completa la respuesta en el WhatsApp de Mandi y envíala: la tarjeta se borra de aquí.
        </div>
        {error && <div style={{ marginTop: 10, color: '#ef4444', fontSize: 13 }}>⚠️ {error}{datos && '. Lo de abajo puede estar desactualizado.'}</div>}
        {datos && !datos.whatsappAbierto && (
          <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, border: '1px solid #f59e0b66', color: '#f59e0b', fontSize: 13 }}>
            📵 Pasaron 24 horas desde tu último WhatsApp a Mandi: las consultas nuevas solo te aparecen aquí. Responde una y se reactiva.
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
          {!datos && cargando && <div style={{ color: '#7c8ba1', fontSize: 13 }}>Cargando…</div>}
          {datos && !consultas.length && <div style={{ color: '#4ade80', fontSize: 14, padding: '20px 0' }}>✅ Mandi no necesita nada de ti.</div>}
          {consultas.map(c => <Tarjeta key={c.codigo} c={c} />)}
        </div>
        {!esCelular(navigator.userAgent) && !extensionAlDia() && <DescargarExtension />}
      </div>
    </div>
  )
}
