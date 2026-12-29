'use client'
import React, { useState, useEffect, useCallback } from 'react'
import { listarConsultasMandi, descartarConsulta } from '@/lib/api-client'
import { MARCA, botonesDe, esCelular, hace, esperaRespuesta } from '@/lib/consultas-mandi'

// ── Pestaña 🙋 de lo que la ronda necesita que alguien decida ─────────────────
// ⚠️ IDÉNTICO en wa-inbox-next e ind-inbox-next: los textos, números y colores de cada
// marca salen de MARCA (lib/consultas-mandi.js). Solo INFORMA: los botones abren
// WhatsApp con el inicio de la respuesta. Apenas responde, sale de la página. Lo único
// que se decide aquí es 🗑️ Descartar.

const K = MARCA.colores
const CRM_PEDIDO = (id) => `https://crm.apps.mandarinaec.com/dashboard/pedido/${encodeURIComponent(id)}`
const boton = { padding: '9px 14px', borderRadius: 10, fontWeight: 800, fontSize: 13, textDecoration: 'none', fontFamily: 'Outfit,sans-serif' }

// La extensión (extension/whatsapp-mandi) deja esta marca en la página. Con ella, el
// botón además pasa a la pestaña de WhatsApp ya abierta; sin ella, solo copia.
const hayExtension = () => Boolean(document.documentElement.dataset.extensionWhatsapp)
// ⚠️ Igual a la "version" de extension/whatsapp-mandi/manifest.json (hay prueba).
const VERSION_EXTENSION = '1.5.0'
const extensionAlDia = () => document.documentElement.dataset.extensionWhatsapp === VERSION_EXTENSION

function DescargarExtension() {
  return (
    <details style={{ marginTop: 26, fontSize: 12, color: K.tenue, lineHeight: 1.6 }}>
      <summary style={{ cursor: 'pointer' }}>{hayExtension() ? '🧩 Hay una versión nueva de la extensión de WhatsApp' : '🧩 ¿Quieres que el botón te lleve al WhatsApp que ya tienes abierto?'}</summary>
      <ol style={{ margin: '8px 0 0', paddingLeft: 20 }}>
        <li><a href="/extension-whatsapp.zip" download style={{ color: '#25d366', fontWeight: 700 }}>Descarga la extensión</a> y {hayExtension() ? 'reemplaza los archivos de la carpeta que ya tenías' : 'descomprímela en una carpeta que no vayas a borrar'}.</li>
        <li>En Chrome abre <b style={{ color: K.suave, userSelect: 'all' }}>chrome://extensions</b> y {hayExtension() ? 'toca la flecha circular ↻ de la extensión.' : 'prende «Modo de desarrollador».'}</li>
        {!hayExtension() && <li>Toca «Cargar descomprimida» y elige la carpeta <b style={{ color: K.suave }}>whatsapp-mandi</b>.</li>}
        <li>Refresca el inbox.</li>
      </ol>
    </details>
  )
}

// En la compu: copia la referencia y lo dice. Si el navegador no deja copiar, muestra
// el texto para hacerlo a mano (nunca un "copiado" falso).
function BotonCopiar({ b, estilo, contacto }) {
  const [estado, setEstado] = useState('')
  useEffect(() => {
    if (estado !== 'ok') return
    const t = setTimeout(() => setEstado(''), 4000)
    return () => clearTimeout(t)
  }, [estado])
  const copiar = async () => {
    try { await navigator.clipboard.writeText(b.copia); setEstado('ok') } catch { setEstado('fallo'); return }
    if (hayExtension()) document.dispatchEvent(new CustomEvent('mandi:ir-a-whatsapp', { detail: contacto }))
  }
  if (estado === 'fallo') return <span style={{ fontSize: 13, color: '#f59e0b' }}>No se pudo copiar. Escribe: <b style={{ userSelect: 'all' }}>{b.copia.trim()}</b></span>
  return <button onClick={copiar} title={b.copia} style={{ ...estilo, cursor: 'pointer' }}>{estado === 'ok' ? '✅ Copiado: pégalo en WhatsApp' : b.textoCompu}</button>
}

// 💬 Cómo tiene guardado el contacto en SU WhatsApp: la extensión busca ese nombre en la
// lista de chats. Se guarda en esta compu (cada persona lo tiene con otro nombre).
const CLAVE_CONTACTO = 'consultas_contacto_v1'
const AVISOS = {
  'no-encontrado': 'No encontré un único chat con ese nombre. Revisa que sea exacto y fija el chat arriba en WhatsApp.',
  'sin-lista': 'WhatsApp no terminó de cargar. Prueba otra vez.',
  'clic-sin-efecto': 'Encontré el chat, pero WhatsApp no lo abrió.',
  error: 'La extensión no pudo entrar a WhatsApp.',
}

function CajaContacto({ contacto, guardar }) {
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState('')
  const [aviso, setAviso] = useState('')
  useEffect(() => {
    const alResultado = () => {
      let r = null
      try { r = JSON.parse(document.documentElement.dataset.extensionResultado || 'null') } catch {}
      setAviso(AVISOS[r?.resultado] || '')
    }
    document.addEventListener('mandi:resultado', alResultado)
    return () => document.removeEventListener('mandi:resultado', alResultado)
  }, [])
  const abrir = () => { setTexto(contacto); setEditando(true) }
  const enviar = (e) => {
    e.preventDefault()
    if (!texto.trim()) return
    guardar(texto.trim()); setEditando(false); setAviso('')
  }
  const caja = { marginTop: 14, padding: '10px 12px', borderRadius: 10, border: `1px solid ${aviso || !contacto ? '#f59e0b66' : K.borde}`, fontSize: 13, color: K.suave, lineHeight: 1.5 }
  if (contacto && !editando) return (
    <div style={caja}>
      💬 El botón abre el chat <b style={{ color: K.texto, overflowWrap: 'anywhere' }}>{contacto}</b>{' '}
      <button onClick={abrir} style={{ background: 'none', border: 'none', padding: '4px 6px', color: '#25d366', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>Cambiar</button>
      {aviso && <div role="status" style={{ color: '#f59e0b' }}>⚠️ {aviso}</div>}
    </div>
  )
  return (
    <form onSubmit={enviar} style={caja}>
      <label htmlFor="contacto-wa">¿Cómo tienes guardado en tu WhatsApp el <b style={{ color: K.texto }}>+{MARCA.numero}</b>? Escríbelo igual y el botón te abre ese chat.</label>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <input id="contacto-wa" value={texto} onChange={e => setTexto(e.target.value)} maxLength={80} autoComplete="off" placeholder="Nombre del contacto"
          style={{ flex: '1 1 220px', minWidth: 0, padding: '9px 12px', borderRadius: 10, border: `1px solid ${K.borde}`, background: K.fondo, color: K.texto, fontSize: 14, fontFamily: 'inherit' }} />
        <button type="submit" disabled={!texto.trim()} style={{ ...boton, border: 'none', background: '#059669', color: '#fff', cursor: 'pointer', opacity: texto.trim() ? 1 : .5 }}>Guardar</button>
        {contacto && <button type="button" onClick={() => setEditando(false)} style={{ ...boton, border: `1px solid ${K.borde}`, background: 'transparent', color: K.suave, cursor: 'pointer' }}>Cancelar</button>}
      </div>
    </form>
  )
}

// 🗑️ Ya no hace falta responderla. Pregunta antes: un toque sin querer la borraría.
function BotonDescartar({ codigo, alDescartar }) {
  const [paso, setPaso] = useState('') // '' · 'seguro' · 'enviando'
  const [error, setError] = useState('')
  const gris = { ...boton, border: `1px solid ${K.borde}`, background: 'transparent', color: K.suave, cursor: 'pointer' }
  const descartar = async () => {
    setPaso('enviando'); setError('')
    try { await descartarConsulta(codigo); alDescartar(codigo) } catch (e) { setError(e.message); setPaso('') }
  }
  if (!paso) return (
    <>
      <button onClick={() => setPaso('seguro')} style={{ ...gris, marginLeft: 'auto' }}>🗑️ Descartar</button>
      {error && <span role="alert" style={{ fontSize: 13, color: '#ef4444' }}>⚠️ {error}</span>}
    </>
  )
  return (
    <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginLeft: 'auto', fontSize: 13, color: K.suave }}>
      ¿Quitarla sin responder?
      <button onClick={descartar} disabled={paso === 'enviando'} style={{ ...gris, border: '1px solid #ef444488', color: '#f87171' }}>{paso === 'enviando' ? 'Descartando…' : 'Sí, descartar'}</button>
      <button onClick={() => setPaso('')} disabled={paso === 'enviando'} style={gris}>No</button>
    </span>
  )
}

function Tarjeta({ c, contacto, alDescartar }) {
  const celular = esCelular(navigator.userAgent)
  const pago = c.tipo === 'PAGO'
  const horas = (Date.now() - new Date(c.creada_en).getTime()) / 3600000
  return (
    <div style={{ background: K.tarjeta, border: `1px solid ${c.motivo ? '#f59e0b88' : K.borde}`, borderRadius: 12, padding: '12px 14px' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline', fontSize: 12, color: K.suave }}>
        <b style={{ color: pago ? '#38bdf8' : '#f59e0b' }}>{pago ? '💳 PAGO' : '🟠 CONSULTA'} {c.codigo}</b>
        <span style={{ color: horas >= 3 ? '#f87171' : K.suave, fontWeight: 700 }}>{hace(c.creada_en)}</span>
        {c.canal && <span>{c.canal}</span>}
      </div>
      <div style={{ marginTop: 5, fontSize: 14, color: K.texto, fontWeight: 800, overflowWrap: 'anywhere' }}>
        {c.cliente || 'Sin nombre'}{c.celular && <span style={{ color: K.suave, fontWeight: 600 }}> · 📱 {c.celular}</span>}
      </div>
      {c.detalle && <div style={{ marginTop: 5, fontSize: 13, color: K.suave, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.45 }}>{c.detalle}</div>}
      <div style={{ marginTop: 7, fontSize: 15, color: K.texto, fontWeight: 700, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.4 }}>{c.pregunta}</div>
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
            : <BotonCopiar key={b.id} b={b} estilo={estilo} contacto={contacto} />
        })}
        {c.foto_url && <a href={c.foto_url} target="_blank" rel="noreferrer" style={{ ...boton, border: `1px solid ${K.borde}`, color: K.suave }}>📷 Ver foto</a>}
        {c.pedido_id && <a href={CRM_PEDIDO(c.pedido_id)} target="_blank" rel="noreferrer" style={{ ...boton, border: `1px solid ${K.borde}`, color: K.suave }}>🔗 {c.pedido_id}</a>}
        <BotonDescartar codigo={c.codigo} alDescartar={alDescartar} />
      </div>
    </div>
  )
}

export default function PendientesMandi({ active, onCuantas }) {
  const [datos, setDatos] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [contacto, setContacto] = useState(MARCA.contacto)
  useEffect(() => { try { setContacto(localStorage.getItem(CLAVE_CONTACTO) || MARCA.contacto) } catch {} }, [])
  const guardarContacto = (n) => { setContacto(n); try { localStorage.setItem(CLAVE_CONTACTO, n) } catch {} }

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const d = await listarConsultasMandi()
      setDatos(d); setError(''); onCuantas?.(d.consultas.filter(esperaRespuesta).length)
    } catch (e) { setError(e.message) } finally { setCargando(false) }
  }, [onCuantas])

  // Sale al instante, sin esperar a la recarga.
  const alDescartar = (codigo) => { setDatos(d => ({ ...d, consultas: d.consultas.filter(c => c.codigo !== codigo) })); cargar() }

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
  const consultas = (datos?.consultas || []).filter(esperaRespuesta)
  return (
    <div style={{ flex: 1, overflowY: 'auto', height: '100%', background: K.fondo }}>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '22px 16px 60px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ fontSize: 20, fontWeight: 900, color: K.texto, flex: 1 }}>🙋 {MARCA.titulo} {datos && <span style={{ color: K.acento }}>({consultas.length})</span>}</div>
          <button onClick={cargar} disabled={cargando} aria-label="Recargar" title="Recargar" style={{ padding: '10px 12px', borderRadius: 10, border: `1px solid ${K.borde}`, background: 'transparent', color: K.suave, cursor: 'pointer', fontFamily: 'inherit' }}>{cargando ? '…' : '🔄'}</button>
        </div>
        <div style={{ fontSize: 12, color: K.tenue, marginTop: 4, lineHeight: 1.5 }}>
          Lo que {MARCA.loop} necesita que decidas. Toca el botón, completa la respuesta en WhatsApp y envíala: la tarjeta se borra de aquí. Si ya no hace falta, descártala.
        </div>
        {error && <div style={{ marginTop: 10, color: '#ef4444', fontSize: 13 }}>⚠️ {error}{datos && '. Lo de abajo puede estar desactualizado.'}</div>}
        {!esCelular(navigator.userAgent) && hayExtension() && <CajaContacto contacto={contacto} guardar={guardarContacto} />}
        {datos && !datos.whatsappAbierto && (
          <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, border: '1px solid #f59e0b66', color: '#f59e0b', fontSize: 13 }}>
            📵 Pasaron 24 horas desde tu último WhatsApp al +{MARCA.numero}: las consultas nuevas solo te aparecen aquí. Responde una y se reactiva.
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
          {!datos && cargando && <div style={{ color: K.tenue, fontSize: 13 }}>Cargando…</div>}
          {datos && !consultas.length && <div style={{ color: '#4ade80', fontSize: 14, padding: '20px 0' }}>✅ No hay nada pendiente de tu respuesta.</div>}
          {consultas.map(c => <Tarjeta key={c.codigo} c={c} contacto={contacto} alDescartar={alDescartar} />)}
        </div>
        {!esCelular(navigator.userAgent) && !extensionAlDia() && <DescargarExtension />}
      </div>
    </div>
  )
}
