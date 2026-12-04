'use client'
import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import { fmtTime } from '@/lib/utils'
import { estadoVentana } from '@/lib/social-ventana'
import { adjuntosDeRespuesta } from '@/lib/adjuntos-respuesta'
import { ETAPAS, esEtapa, necesitaConfirmarAtendido } from '@/lib/gestion'
import { temperaturaDe } from '@/lib/temperatura'
import { adjuntoParaMeta, enlaceBusinessSuite } from '@/lib/social-envio'
import RightPanel from '@/components/RightPanel'
import CelularSocial from '@/components/CelularSocial'
import { celularesEnChat, claveVinculo } from '@/lib/social-vinculo'
import { anchoPanelPedido, bytesDeDataUrl, MAX_HOJA_BYTES, AVISO_DESCARTAR_PEDIDO } from '@/lib/pedido-manual'

// Ancho del panel derecho con el PEDIDO MANUAL o VER PEDIDO abierto: el mismo que
// WhatsApp (App.jsx ANCHO_PEDIDO). En 340 px el formulario del CRM no cabe.
const ANCHO_PEDIDO = anchoPanelPedido()

// La hoja del pedido llega del CRM como data URL → archivo para subir al bucket.
function archivoDeDataUrl(dataUrl, nombre) {
  const [cab, b64] = String(dataUrl).split(',')
  const tipo = (cab.match(/data:([^;]+)/) || [])[1] || 'image/jpeg'
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new File([bytes], nombre, { type: tipo })
}

// La caja de texto del compositor arranca en UNA línea y crece sola — MISMO patrón
// que el compositor de WhatsApp en components/App.jsx (líneas ~26-34), pero con sus
// propios números: acá el textarea usa fontSize 16 (no 14, para que el celular no
// haga zoom automático al enfocar el campo, cosa que ya traía este archivo antes de
// este cambio). 16 × lineHeight 1.5 = 24px por línea, más 10px de aire arriba y abajo
// (24 + 10×2 = 44, la misma zona táctil mínima de siempre). Tope: 6 líneas.
const CAJA_LINEA     = 24
const CAJA_AIRE      = 10
const CAJA_ALTO_MIN  = 44                                      // zona táctil, no se negocia
const CAJA_ALTO_MAX  = CAJA_LINEA * 6 + CAJA_AIRE * 2          // 164px ≈ 6 líneas

// ── CONFIG ──────────────────────────────────────────────────────────────────
// Los datos ya NO se leen de la hoja SOCIAL de Google Sheets: vienen de Supabase
// vía /api/social/lista (entrantes los ingesta Make → /api/social/ingest).

// ── HELPERS ──────────────────────────────────────────────────────────────────
const CHANNEL_META = {
  FB: { label: 'Facebook', color: '#1877F2', bg: 'rgba(24,119,242,.12)', icon: '📘' },
  IG: { label: 'Instagram', color: '#E1306C', bg: 'rgba(225,48,108,.12)', icon: '📸' },
}

// Vocabulario de bandeja (Eje 1) — el mismo de WhatsApp, en minúsculas, con los
// mismos iconos y colores de components/App.jsx (leídos de ahí, sin tocar ese
// archivo). Mensajes y Comentarios usan los cinco (ver FILTROS_COMENTARIOS).
const STATUS_META = {
  pendiente: { icon:'🔴', label:'Pendiente', filterLabel:'🔴 Pendientes', color:'#f87171' },
  atendido:  { icon:'🟢', label:'Atendido',  filterLabel:'🟢 Atendidos',  color:'#4ade80' },
  venta:     { icon:'💰', label:'Venta',     filterLabel:'💰 Ventas',     color:'#10b981' },
  soporte:   { icon:'🎧', label:'Soporte',   filterLabel:'🎧 Soporte',    color:'#a78bfa' },
  archivado: { icon:'⚫', label:'Archivado', filterLabel:'⚫ Archivados', color:'#7c8ba1' },
}
// Las MISMAS tres bandejas que WhatsApp (App.jsx BANDEJAS). Venta y Soporte ya no
// son bandejas allá: lo que quedó guardado así se lee como 🔴 (ver derivar()).
const FILTROS_MENSAJES    = ['pendiente', 'atendido', 'archivado']
// Comentarios tiene LOS MISMOS filtros que Mensajes (pedido de Rodrigo, 18-oct): la
// bandeja de Pendientes se limpia igual en los dos lados, y la temperatura se va a
// usar para configurar opciones que tienen que funcionar en ambos.
const FILTROS_COMENTARIOS = FILTROS_MENSAJES

// Eje 2 (temperatura): AUTOMÁTICA, igual que WhatsApp (lib/temperatura.js): cuánto
// hace que escribió el cliente. 🔥 <1 h · 🌤️ 1–6 h · ❄️ 6–24 h · 💤 ≥24 h. No se guarda.
const TEMPERATURAS = [
  { key:'caliente', icon:'🔥', label:'Caliente', color:'#f97316' },
  { key:'tibio',    icon:'🌤️', label:'Tibio',    color:'#fbbf24' },
  { key:'frio',     icon:'❄️', label:'Frío',     color:'#38bdf8' },
  { key:'dormido',  icon:'💤', label:'Dormido',  color:'#7c8ba1' },
]
// Botón de la cabecera del chat: el MISMO que App.jsx (BotonEje), con icono + nombre
// (en el celular solo el icono). Antes eran iconos sueltos casi del color del fondo
// y Rodrigo no los encontraba (18-oct).
function BotonEje({ on, color, onClick, title, icon, label }) {
  return (
    <button onClick={onClick} title={title} style={{
      padding:'4px 6px', fontWeight: on ? 800 : 600, flexShrink:0,
      background: on ? `${color}22` : 'transparent',
      border: `${on ? 2 : 1}px solid ${on ? color : '#7c8ba1'}`,
      color: on ? color : '#7c8ba1',
      borderRadius:7, cursor:'pointer', fontFamily:'inherit', transition:'all .15s',
      boxShadow: on ? `0 0 8px ${color}44` : 'none',
    }}>
      <span className="hide-mobile" style={{ fontSize:11 }}>{icon} {label}</span>
      <span className="show-mobile" style={{ fontSize:14 }}>{icon}</span>
    </button>
  )
}
// Lo que viene de la base → cómo se pinta: bandeja de WhatsApp + temperatura calculada.
const derivar = (c) => ({
  ...c,
  status: ['atendido', 'archivado'].includes(c.status) ? c.status : 'pendiente',
  temperatura: temperaturaDe(c.ultimoEntranteAt),
})
const TEMP_META = Object.fromEntries(TEMPERATURAS.map(t => [t.key, t]))

// Las dos bandejas: DÓNDE ESTÁS PARADO, no una etiqueta que hay que leer en cada
// fila. Un DM es privado y un comentario es público — confundirlos ya le costó al
// dueño escribir datos de entrega a la vista de cualquiera.
const BANDEJAS = [
  { key:'mensajes',    icon:'✉️', label:'Mensajes',    sub:'Privado — DM',  color:'#25d366' },
  { key:'comentarios', icon:'💬', label:'Comentarios', sub:'Público',       color:'#f59e0b' },
]

// Canal — selector ORTOGONAL a la bandeja y al filtro de estado (ver canalFiltro).
const CANALES = [
  { key:'todos', icon:'🌐', label:'Ambos' },
  { key:'FB',    icon:'📘', label:'FB' },
  { key:'IG',    icon:'📸', label:'IG' },
]

// Devuelve la info de pauta lista para mostrar, o null si la conversación no vino
// de un anuncio/publicación.
function pautaInfo(conv) {
  const title = conv.pautaTitle, adId = conv.pautaAdId, ref = conv.pautaRef
  if (!title && !adId && !ref) return null
  if (conv.canal === 'IG') {
    // IG son comentarios: ref = tipo de media (AD/REELS/FEED/STORY), adId = media.id
    const tipo = (ref || '').toUpperCase()
    const tipoLabel = { AD: 'un anuncio', REELS: 'un Reel', FEED: 'una publicación', STORY: 'una historia' }[tipo] || 'una publicación'
    return { esAnuncio: tipo === 'AD', titulo: `Comentó en ${tipoLabel}`, detalle: adId }
  }
  // FB: referral de anuncio Click-to-Messenger
  return { esAnuncio: true, titulo: title || (ref ? `ref: ${ref}` : 'Anuncio (Click-to-Messenger)'), detalle: adId || ref }
}

function PautaBadge({ conv }) {
  const info = pautaInfo(conv)
  if (!info) return null
  return (
    <div style={{ display:'inline-flex', alignItems:'center', gap:6, marginTop:5, padding:'4px 9px', borderRadius:8, background:'rgba(245,158,11,.1)', border:'1px solid rgba(245,158,11,.28)', maxWidth:'100%' }}>
      <span style={{ fontSize:12, flexShrink:0 }}>📢</span>
      <div style={{ minWidth:0 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'#f59e0b', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{info.titulo}</div>
        {info.detalle && <div style={{ fontSize:11, color:'#7c8ba1', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>ID: {info.detalle}</div>}
      </div>
    </div>
  )
}

// ── EMOJI PICKER (COPIA DELIBERADA de components/App.jsx, líneas ~52-100) ────
// Es una COPIA, no algo compartido con App.jsx. Decisión del dueño: "al final
// es algo que no va a cambiar y es poco usado" — una lista de emojis estática
// tiene una deriva ~0, y compartirla obligaría a sacarla de App.jsx (que corre
// el WhatsApp de producción) para ganar nada. Si agregas o cambias un emoji,
// hazlo TAMBIÉN en App.jsx: quedan dos listas a propósito, no una por olvido.
const EMOJI_CATS = [
  { label:'😊', title:'Expresiones', emojis:['😊','😄','😂','🤣','😍','🥰','😘','😎','🤩','😜','😅','😭','😢','😡','🤔','🙏','👍','👎','❤️','🔥','💯','✅','⭐','🎉','🎊','💪','👏','🙌','💰','💸','🤝','😏','🫶','😋','🤑'] },
  { label:'👕', title:'Ropa', emojis:['👕','👔','🧥','🧣','🧤','👗','👖','👟','👠','👜','🛍️','📦','🚚','💳','🏷️','📸','✂️','🎨','🖼️','📐','🧵','🪡','👒','🎒','💎','🪄','🎭','🎪'] },
  { label:'✍️', title:'Negocio', emojis:['✍️','📝','📋','📌','📍','🔍','🔎','💡','⚡','🌟','💫','✨','🎯','📊','📈','📉','🗓️','⏰','🔔','📣','📲','💬','🗣️','📞','📧','🤖','🏆','🥇','💼','🔐'] },
  { label:'🌎', title:'Lugares', emojis:['🌎','🇪🇨','🏠','🏪','📍','🗺️','✈️','🚗','🛵','🚴','🌤️','☀️','🌙','🌈','🌊','🌺','🌸','🍀','🎋','🏔️','🌴','🏖️','🌆','🏡','🛒'] },
]

function EmojiPicker({ onSelect, onClose }) {
  const [cat,    setCat]    = useState(0)
  const [search, setSearch] = useState('')
  const allEmojis = EMOJI_CATS.flatMap(c => c.emojis)
  const displayed = search.trim() ? allEmojis.filter(e => e.includes(search)) : EMOJI_CATS[cat].emojis
  return (
    <div style={{ position:'absolute', bottom:'100%', left:0, right:0, marginBottom:8, background:'#0d1828', border:'1px solid rgba(245,158,11,.25)', borderRadius:14, zIndex:60, overflow:'hidden', boxShadow:'0 8px 32px rgba(0,0,0,.6)' }}>
      {/* Búsqueda */}
      <div style={{ padding:'8px 10px 6px', borderBottom:'1px solid #111c2a', display:'flex', gap:6, alignItems:'center' }}>
        <span style={{ fontSize:13, color:'#7c8ba1' }}>🔍</span>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar emoji…"
          autoFocus
          style={{ flex:1, background:'transparent', border:'none', outline:'none', color:'#e2e8f0', fontSize:12, fontFamily:'Outfit,sans-serif' }} />
        <button onClick={onClose} style={{ background:'transparent', border:'none', color:'#7c8ba1', cursor:'pointer', fontSize:15, padding:0, lineHeight:1 }}>✕</button>
      </div>
      {/* Tabs */}
      {!search.trim() && (
        <div style={{ display:'flex', borderBottom:'1px solid #111c2a' }}>
          {EMOJI_CATS.map((c,i) => (
            <button key={i} onClick={() => setCat(i)} title={c.title}
              style={{ flex:1, padding:'7px 0', background: cat===i ? 'rgba(245,158,11,.1)' : 'transparent', border:'none', borderBottom: cat===i ? '2px solid #f59e0b' : '2px solid transparent', cursor:'pointer', fontSize:18, transition:'all .15s' }}>
              {c.label}
            </button>
          ))}
        </div>
      )}
      {/* Grid */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(9,1fr)', gap:1, padding:'8px', maxHeight:190, overflowY:'auto' }}>
        {displayed.map((emoji, i) => (
          <button key={i} onClick={() => onSelect(emoji)}
            style={{ background:'transparent', border:'none', borderRadius:7, cursor:'pointer', fontSize:22, padding:'5px 2px', lineHeight:1, transition:'background .1s' }}
            onMouseEnter={e => e.currentTarget.style.background='rgba(255,255,255,.08)'}
            onMouseLeave={e => e.currentTarget.style.background='transparent'}
          >{emoji}</button>
        ))}
        {displayed.length === 0 && (
          <div style={{ gridColumn:'1/-1', textAlign:'center', padding:'20px 0', color:'#7c8ba1', fontSize:12 }}>Sin resultados</div>
        )}
      </div>
    </div>
  )
}

// ── COMPONENTES ──────────────────────────────────────────────────────────────

function ChannelBadge({ channel }) {
  const meta = CHANNEL_META[channel] || CHANNEL_META.FB
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:3, padding:'1px 6px', borderRadius:5, fontSize:11, fontWeight:700, background: meta.bg, color: meta.color }}>
      {meta.icon} {channel}
    </span>
  )
}

// PÚBLICO/PRIVADO ya NO es un badge por fila: ahora es la bandeja en la que estás
// parado (ver BANDEJAS más abajo). Leer un badge en cada fila era exactamente el
// punto de error que el dueño reportó.

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.pendiente
  return (
    <span style={{ padding:'1px 6px', borderRadius:5, fontSize:11, fontWeight:700, background: `${meta.color}26`, color: meta.color }}>
      {meta.icon} {meta.label}
    </span>
  )
}

// "Hace 3 s" en vez de "Sync 18:42:07": un reloj absoluto no le dice al vendedor si
// lo que tiene en pantalla es de recién o de hace rato.
function haceCuanto(desde, ahora = Date.now()) {
  const s = Math.max(0, Math.round((ahora - desde) / 1000))
  if (s < 60) return `Hace ${s} s`
  const m = Math.round(s / 60)
  if (m < 60) return `Hace ${m} min`
  return `Hace ${Math.round(m / 60)} h`
}

// Vive aparte a propósito: así el tic de cada segundo repinta SOLO esta línea. Si el
// reloj fuera estado de SocialInbox, se repintarían también el hilo y el panel de la
// derecha —y volverían a correr sus efectos— una vez por segundo.
function SyncLabel({ lastSync, refrescando }) {
  const [, repintar] = useState(0)
  useEffect(() => {
    if (refrescando || !lastSync) return
    const t = setInterval(() => repintar(n => n + 1), 1000)
    return () => clearInterval(t)
  }, [lastSync, refrescando])
  // #334155 sobre este fondo casi no se lee: era la única señal de que el botón había
  // hecho algo, y por eso el dueño lo daba por muerto.
  return (
    <span style={{ fontSize:11, fontWeight:600, color: refrescando ? '#25d366' : '#94a3b8' }}>
      {refrescando ? 'Actualizando…' : lastSync ? haceCuanto(lastSync.getTime()) : '—'}
    </span>
  )
}

function SocialAvatar({ name, channel }) {
  const initials = (name || '?').split(/[\s._@]/).slice(0, 2).map(w => (w[0] || '').toUpperCase()).join('')
  const meta = CHANNEL_META[channel] || CHANNEL_META.FB
  return (
    <div style={{ position:'relative', flexShrink:0 }}>
      <div style={{ width:40, height:40, borderRadius:'50%', background: meta.color, display:'flex', alignItems:'center', justifyContent:'center', color:'#fff', fontSize:14, fontWeight:700 }}>
        {initials || '?'}
      </div>
      <div style={{ position:'absolute', bottom:-1, right:-1, width:16, height:16, borderRadius:'50%', background: meta.color, border:'2px solid #0d1520', display:'flex', alignItems:'center', justifyContent:'center', fontSize:11 }}>
        {meta.icon}
      </div>
    </div>
  )
}

// `filtroActivo` oculta el chip que solo repite el filtro activo: si estás
// mirando 🔴 Pendientes, las 20 filas dicen "Pendiente" — es ruido, y es EXACTO
// el patrón "hay que leer una etiqueta para saber algo" que el dueño reportó.
// Cada fila termina mostrando solo el eje que el filtro NO está fijando.
function ConvRow({ conv, isActive, onClick, filtroActivo, vinculo }) {
  return (
    <button onClick={onClick} style={{
      width:'100%', textAlign:'left', padding:'10px 14px',
      background: isActive ? 'rgba(37,211,102,.06)' : 'transparent',
      borderLeft: isActive ? '2px solid #25d366' : '2px solid transparent',
      border:'none', borderBottom:'1px solid #111c2a',
      cursor:'pointer', display:'flex', gap:10, alignItems:'flex-start',
      transition:'all .15s', fontFamily:'Outfit,sans-serif',
    }}>
      <SocialAvatar name={conv.nombre} channel={conv.canal} />
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ display:'flex', justifyContent:'space-between', marginBottom:2 }}>
          <span style={{ fontSize:13, fontWeight:700, color:'#e2e8f0', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:130 }}>{conv.nombre}</span>
          <span style={{ fontSize:11, color:'#7c8ba1', flexShrink:0 }}>{fmtTime(conv.last_time)}</span>
        </div>
        <div style={{ display:'flex', gap:4, marginBottom:3, alignItems:'center', flexWrap:'wrap' }}>
          <ChannelBadge channel={conv.canal} />
          {conv.status !== filtroActivo && <StatusBadge status={conv.status} />}
          {conv.temperatura && TEMP_META[conv.temperatura] && conv.temperatura !== filtroActivo && (
            <span title={`Lead ${TEMP_META[conv.temperatura].label}`} style={{ fontSize:12 }}>{TEMP_META[conv.temperatura].icon}</span>
          )}
          {conv.etapa && ETAPAS[conv.etapa] && conv.etapa !== filtroActivo && (
            <span title={ETAPAS[conv.etapa].label} style={{ fontSize:11, fontWeight:700, color: ETAPAS[conv.etapa].color }}>
              {ETAPAS[conv.etapa].icon} {ETAPAS[conv.etapa].label}
            </span>
          )}
          {pautaInfo(conv) && (
            <span title="Vino de un anuncio/publicación" style={{ fontSize:11, color:'#f59e0b' }}>📢</span>
          )}
          {vinculo?.pedidos?.length > 0 && (
            <span title={`Pedido${vinculo.pedidos.length > 1 ? 's' : ''} creado${vinculo.pedidos.length > 1 ? 's' : ''} desde este chat: ${vinculo.pedidos.join(', ')}`}
              style={{ fontSize:11, fontWeight:700, color:'#10b981' }}>📦{vinculo.pedidos.length > 1 ? ` ${vinculo.pedidos.length}` : ''}</span>
          )}
        </div>
        <div style={{ fontSize:12, color:'#7c8ba1', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
          {conv.messages[conv.messages.length - 1]?.text || '—'}
        </div>
      </div>
      {conv.unread > 0 && (
        <span style={{ flexShrink:0, width:18, height:18, borderRadius:'50%', background:'#f59e0b', color:'#000', fontSize:11, fontWeight:800, display:'flex', alignItems:'center', justifyContent:'center' }}>{conv.unread}</span>
      )}
    </button>
  )
}

// Solo http(s): la URL viene del payload de Meta, y un esquema raro (javascript:)
// en un enlace que el vendedor va a clickear no tiene por qué llegar a la pantalla.
const urlSegura = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '')

function MsgBubble({ msg, channel }) {
  const isUser = msg.from === 'user'
  const isMandi = msg.from === 'mandi'
  const meta = CHANNEL_META[channel] || CHANNEL_META.FB
  const imagen = urlSegura(msg.image)
  return (
    <div style={{ display:'flex', marginBottom:10, justifyContent: isUser ? 'flex-start' : 'flex-end' }}>
      <div style={{
        maxWidth:'72%', padding:'9px 13px', borderRadius: isUser ? '14px 14px 14px 4px' : '14px 14px 4px 14px',
        background: isUser ? '#111c2a' : isMandi ? meta.color : '#1e3a5f',
        color: isUser ? '#e2e8f0' : '#fff',
        fontSize:13, lineHeight:1.5,
        border: isUser ? '1px solid #1e2d3d' : 'none',
      }}>
        {isMandi && <div style={{ fontSize:11, fontWeight:700, opacity:.75, marginBottom:3 }}>🍊 MANDI</div>}
        {imagen && (
          <a href={imagen} target="_blank" rel="noreferrer">
            {/* Mismo tope que la burbuja de WhatsApp (Components.jsx): una guía de
                tallas a tamaño real ocupaba la pantalla entera. Tocarla la abre en grande. */}
            <img src={imagen} alt="" title="Toca para ver en grande" style={{ maxWidth:'100%', maxHeight:260, borderRadius:8, marginBottom: msg.text ? 6 : 0, display:'block', cursor:'zoom-in' }} />
          </a>
        )}
        {msg.text && <div>{msg.text}</div>}
        {msg.time && (
          <div style={{ fontSize:11, opacity:.5, marginTop:4, textAlign:'right' }}
               title={new Date(msg.time).toLocaleString('es-EC', { timeZone:'America/Guayaquil', dateStyle:'full', timeStyle:'short' })}>
            {fmtTime(msg.time)}
          </div>
        )}
      </div>
    </div>
  )
}

// ── COMPONENTE PRINCIPAL ──────────────────────────────────────────────────────
export default function SocialInbox({ active: isVisible, onPendientes }) {
  const [convs, setConvs]       = useState([])
  const [selected, setSelected] = useState(null) // clave compuesta: `${canal}__${sender_id}`
  // Bandeja = DÓNDE ESTÁS PARADO (mensajes privados o comentarios públicos), no una
  // etiqueta por fila. filter = el estado/temperatura dentro de esa bandeja, igual
  // que en App.jsx (un solo filtro activo, sin opción "Todas").
  const [bandeja, setBandeja]   = useState('mensajes')
  const [filter, setFilter]     = useState('pendiente')
  const [busqueda, setBusqueda] = useState('')
  // Canal (FB/IG/Ambos) — ORTOGONAL al filtro de estado, no un chip más que
  // compita con él: así se puede ver "solo Instagram Y solo pendientes" a la
  // vez, algo que el viejo chip 💬/✉️ mezclado con el resto no permitía.
  const [canalFiltro, setCanalFiltro] = useState('todos') // 'todos' | 'FB' | 'IG'
  const [loading, setLoading]   = useState(true)
  const [input, setInput]       = useState('')
  const [sending, setSending]   = useState(false)
  const [lastSync, setLastSync] = useState(null)
  const [refrescando, setRefrescando] = useState(false)
  const [modoRespuesta, setModoRespuesta] = useState('privado') // comentarios: 'privado' | 'publico'
  const [isMobile, setIsMobile] = useState(false)
  const [mediaInfo, setMediaInfo] = useState(null) // publicación/anuncio que comentó el cliente
  // Meta rechazó el envío y hay a dónde ir a contestarlo (Business Suite o la
  // publicación). Se pinta sobre el compositor SOLO en el chat donde pasó.
  const [bloqueo, setBloqueo] = useState(null) // { conv, texto, enlace }
  // Id de la página para el link fijo "Abrir en Meta ↗" de la cabecera: así se
  // puede ir a Business Suite SIN tener que fallar un envío primero.
  const [pageId, setPageId] = useState('')
  useEffect(() => {
    fetch('/api/social/pagina').then(r => r.json()).then(d => setPageId(d?.pageId || '')).catch(() => {})
  }, [])
  const [subiendo, setSubiendo] = useState(false)

  // 📦 Chat IG/FB ↔ celular (inbox.social_vinculos). { 'IG:123': { telefono, pedidos } }
  // Tabla chica: se lee al entrar y cada vez que se abre un chat (no en el poll de 8 s).
  const [vinculos, setVinculos] = useState({})
  const cargarVinculos = useCallback(async () => {
    try {
      const r = await fetch('/api/social/vinculo', { cache: 'no-store' })
      const d = await r.json()
      if (!Array.isArray(d)) return
      const m = {}
      for (const v of d) m[claveVinculo(v.canal, v.sender_id)] = v
      setVinculos(m)
    } catch (e) { console.error('SocialInbox vínculos:', e) }
  }, [])
  // Panel ancho mientras el PEDIDO MANUAL o VER PEDIDO están abiertos.
  const [pedidoAbierto, setPedidoAbierto] = useState(false)
  const [verAbierto, setVerAbierto] = useState(false)
  // 📱 Celular: el panel va en un CAJÓN que se abre con «🧾 Pedido» (igual que
  // WhatsApp, App.jsx `.right-col`). Cerrado por defecto: el chat y el input
  // tienen que verse enteros.
  const [panelMovil, setPanelMovil] = useState(false)
  useEffect(() => { setPanelMovil(false) }, [selected])
  // Cerrar el cajón con el PEDIDO MANUAL abierto bota lo escrito: preguntar antes.
  const cerrarPanelMovil = () => {
    if (pedidoAbierto && !window.confirm(AVISO_DESCARTAR_PEDIDO)) return
    setPanelMovil(false)
  }
  const [showEmoji, setShowEmoji] = useState(false)
  const fileRef = useRef(null)
  const textareaRef = useRef(null)
  const bottomRef = useRef(null)

  // La caja crece con lo que se escribe (ver CAJA_LINEA arriba). Vacía SIEMPRE mide
  // una línea: se fuerza en vez de medir porque Chrome suma el placeholder al
  // scrollHeight, y si algún día se alarga (el texto es dinámico: "Facebook" vs
  // "Instagram") no queremos que la caja vacía dependa de cuál de los dos es más largo.
  const ajustarAlto = useCallback((ta) => {
    if (!ta) return
    ta.style.height = 'auto'   // sin esto solo crecería, nunca volvería a achicarse
    ta.style.height = ta.value
      ? Math.min(ta.scrollHeight, CAJA_ALTO_MAX) + 'px'
      : CAJA_ALTO_MIN + 'px'
  }, [])

  // Ref de función, no useRef+efecto: el compositor entero se DESMONTA al cerrar el
  // chat (mostrarChat / selectedConv nulo, ver el JSX de abajo) y se vuelve a montar
  // al abrir otro — o el mismo, si el vendedor entra y sale del mismo hilo en el
  // celular. Un efecto por dependencias no vuelve a dispararse si `input` (el
  // borrador) no cambió, así que la caja aparecería en su alto mínimo con el
  // borrador largo adentro y scroll interno hasta tocar una tecla. Midiendo en
  // cuanto el <textarea> entra al DOM se cubren los dos casos.
  const setTaRef = useCallback((node) => { textareaRef.current = node; ajustarAlto(node) }, [ajustarAlto])

  // Recalcular cuando cambia el texto —incluido el que entra por código: emojis,
  // "copiar al input" del panel derecho, y el setInput('') al enviar, que devuelve
  // la caja a una línea— y al cambiar de conversación (`selected`), porque el
  // borrador de la conversación nueva puede ser de otro largo que el de la anterior.
  useLayoutEffect(() => { ajustarAlto(textareaRef.current) }, [input, selected, ajustarAlto])

  // Recalcular también al cambiar el ANCHO disponible: el mismo texto se re-parte en
  // más o menos líneas al rotar el celular. Mismo arreglo que en App.jsx.
  useEffect(() => {
    const alRedimensionar = () => ajustarAlto(textareaRef.current)
    window.addEventListener('resize', alRedimensionar)
    return () => window.removeEventListener('resize', alRedimensionar)
  }, [ajustarAlto])
  const pollRef   = useRef(null)
  const mediaCacheRef = useRef({}) // cache por media id → info de la publicación
  const backGuardRef = useRef(false) // móvil: entrada de historial empujada al abrir un chat
  // El poll de 8 s no puede pisar un cambio de estado/temperatura recién hecho —
  // mismo problema y mismo arreglo que `localStatusRef`/`localTempRef` en
  // components/App.jsx: un override local con vencimiento por conversación.
  const localEstadoRef = useRef({}) // { [convKey]: { estado, expiresAt } }
  const localEtapaRef  = useRef({}) // { [convKey]: { etapa, expiresAt } }

  // El tipo entra en la llave: un comentario y un DM del mismo cliente son DOS
  // hilos (uno público, uno privado) y no pueden colapsar en una sola fila.
  const convKey = (c) => `${c.canal}__${c.tipo || 'DM'}__${c.sender_id}`

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/social/lista')
      const data = await res.json()
      if (Array.isArray(data)) {
        // Reaplicar los overrides locales vigentes ANTES de pintar: si el vendedor
        // acaba de marcar 🔥 Caliente o cambió de bandeja, la base puede no haber
        // terminado de guardar cuando este poll llega, y sin esto el valor viejo
        // "vuelve" a los 8 s.
        const now = Date.now()
        const conData = data.map(c => {
          const key = convKey(c)
          let fila = c
          const eo = localEstadoRef.current[key]
          if (eo && eo.expiresAt > now) fila = { ...fila, status: eo.estado }
          const et = localEtapaRef.current[key]
          if (et && et.expiresAt > now) fila = { ...fila, etapa: et.etapa }
          return derivar(fila)
        })
        setConvs(conData)
        setLastSync(new Date())
      }
    } catch (e) {
      console.error('SocialInbox load error:', e)
    } finally {
      setLoading(false)
    }
  }, [])

  // El poll de 8 s ya trae todo solo; este botón sirve para cuando el vendedor acaba
  // de mandar algo y quiere confirmar YA que entró, sin esperar. Antes era imposible
  // notar que hiciera algo (misma carga silenciosa, y de señal un reloj gris casi
  // ilegible), así que el dueño lo daba por muerto. Ahora se ve trabajando y no se
  // puede disparar dos veces a la vez.
  const refrescar = useCallback(async () => {
    if (refrescando) return
    setRefrescando(true)
    // Mínimo visible: la carga puede tardar 200 ms y el "Actualizando…" pasaría como
    // un parpadeo — otra vez sin señal de que algo ocurrió.
    try { await Promise.all([load(), new Promise(r => setTimeout(r, 450))]) }
    finally { setRefrescando(false) }
  }, [load, refrescando])

  // ¿Pantalla de celular? (mismo umbral que el inbox de WhatsApp: 767px)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 767px)')
    const apply = () => setIsMobile(mq.matches)
    apply()
    mq.addEventListener?.('change', apply)
    return () => mq.removeEventListener?.('change', apply)
  }, [])

  // Abierta: cada 8 s. Escondida: cada 60 s, para que el contador de la pestaña
  // 🌐 SOCIAL siga al día sin entrar (antes no se cargaba nada y no había contador).
  useEffect(() => {
    load()
    pollRef.current = setInterval(load, isVisible ? 8000 : 60000)
    return () => clearInterval(pollRef.current)
  }, [isVisible, load])

  // 🔴 por bandeja (Mensajes / Comentarios) → los globos rojos, igual que WhatsApp.
  const pendientesPorBandeja = {
    mensajes:    convs.filter(c => c.tipo !== 'COMENTARIO' && c.status === 'pendiente').length,
    comentarios: convs.filter(c => c.tipo === 'COMENTARIO' && c.status === 'pendiente').length,
  }
  const totalPendientes = pendientesPorBandeja.mensajes + pendientesPorBandeja.comentarios
  useEffect(() => { onPendientes?.(totalPendientes) }, [totalPendientes, onPendientes])

  const selectedConv = convs.find(c => convKey(c) === selected) || null
  const esDM = !!selectedConv && (selectedConv.tipo || 'DM') !== 'COMENTARIO'
  const vinculo = esDM ? (vinculos[claveVinculo(selectedConv.canal, selectedConv.sender_id)] || null) : null
  useEffect(() => { cargarVinculos() }, [selected, cargarVinculos])

  // Chat sin nombre (se ve el PSID): se le pide a Meta al abrirlo y queda guardado.
  // Una vez por cliente y por sesión, para no martillar a Meta en cada poll.
  const nombrePedidoRef = useRef(new Set())
  useEffect(() => {
    const c = selectedConv
    if (!c || c.tipo === 'COMENTARIO' || (c.nombre && c.nombre !== c.sender_id)) return
    const clave = `${c.canal}:${c.sender_id}`
    if (nombrePedidoRef.current.has(clave)) return
    nombrePedidoRef.current.add(clave)
    fetch(`/api/social/nombre?canal=${encodeURIComponent(c.canal)}&id=${encodeURIComponent(c.sender_id)}`)
      .then(r => r.json())
      .then(d => {
        if (!d?.nombre) return
        setConvs(prev => prev.map(x => (x.canal === c.canal && x.sender_id === c.sender_id) ? { ...x, nombre: d.nombre } : x))
      })
      .catch(() => {})
  }, [selectedConv])
  // CÓMO se responde. Meta pone dos relojes distintos y hay que respetarlos:
  //   · respuesta PRIVADA a un comentario → solo dentro de 7 días, y una sola vez
  //   · respuesta PÚBLICA a un comentario → sin límite de tiempo
  // Si el comentario ya venció, se contesta por DM (que tiene su propia ventana de
  // 24 h). Antes se intentaba siempre la privada y Meta devolvía un inútil
  // "An unknown error has occurred".
  const SIETE_DIAS = 7 * 24 * 3600 * 1000
  const ultimoDelCliente = selectedConv ? [...selectedConv.messages].reverse().find(m => m.from === 'user') : null
  const hayComentario = ultimoDelCliente?.tipo === 'COMENTARIO'
  const comentarioVigente = hayComentario && ultimoDelCliente.time &&
    (Date.now() - new Date(ultimoDelCliente.time).getTime()) < SIETE_DIAS
  // El selector privado/público solo tiene sentido si hay un comentario al que responder.
  const respondeComentario = hayComentario
  // Camino real del envío: al comentario si es público (siempre se puede) o si la
  // ventana privada sigue abierta. Si no, DM.
  const iraAlComentario = hayComentario && (modoRespuesta === 'publico' || comentarioVigente)
  // Ventana de 24 h de Meta para el DM, contada desde el ÚLTIMO MENSAJE DEL
  // CLIENTE (no desde el último saliente: si no, el vendedor cree que tiene
  // tiempo cuando ya se cerró).
  const ventana = estadoVentana(ultimoDelCliente?.time)
  const windowOpen = ventana.abierta

  // RightPanel habla el idioma de WhatsApp (telefono/nombre/msgs con direccion+timestamp).
  // Se traduce acá para no tocarlo — su interfaz no sabe nada de FB/IG. El prefijo del
  // canal en "telefono" evita que un sender_id de IG choque con uno de FB o de WhatsApp.
  const convParaPanel = selectedConv ? {
    // Con celular atado, el panel trabaja con ESE número (pedido, link, historial,
    // notas), igual que WhatsApp. Sin él, el `canal:sender_id` de siempre, y la
    // pestaña Ventas queda bloqueada (ventasBloqueadas) para no usarlo de teléfono.
    telefono: vinculo?.telefono || `${selectedConv.canal}:${selectedConv.sender_id}`,
    nombre: selectedConv.nombre,
    // msgs:[] en un COMENTARIO es inofensivo: el contador de 24h vive en el header
    // FIJO de RightPanel (fuera de toda pestaña) y con una lista vacía no encuentra
    // ENTRANTE, así que no pinta el reloj. Nada más en el panel lee `msgs` para
    // armar un pedido — el botón "🤖 Crear con IA", que sí leía la conversación
    // entera, ya no existe; el PEDIDO MANUAL abre el CRM y no depende de `msgs`.
    msgs: selectedConv.tipo === 'COMENTARIO' ? [] : selectedConv.messages.map(m => ({
      direccion: m.from === 'user' ? 'ENTRANTE' : 'SALIENTE',
      timestamp: m.time,
      mensaje: m.text,
    })),
  } : null

  // Un envío suelto (texto O imagen) para las acciones del panel único. Dentro de la
  // ventana de 24 h no hay turnos: se pueden encadenar varios sin esperar al cliente.
  // Mismo criterio de ruteo que `handleSend`: `iraAlComentario` (no `selectedConv.tipo`
  // a secas) — un comentario con más de 7 días y modo privado ya NO va al endpoint de
  // comentario (Meta solo permite una respuesta privada, y venció), cae a DM normal.
  // Mandar tipo:'COMENTARIO' en ese caso hace que el servidor rechace con el inútil
  // "An unknown error has occurred" que ya se había arreglado para el compositor de texto.
  const enviarSocial = useCallback(async ({ texto, imagen, audio, archivo }) => {
    if (!selectedConv) return
    const res = await fetch('/api/social/saliente', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender_id: selectedConv.sender_id,
        canal: selectedConv.canal,
        tipo: iraAlComentario ? 'COMENTARIO' : 'DM',
        comment_id: iraAlComentario ? (ultimoDelCliente?.id || '') : '',
        modo: iraAlComentario ? modoRespuesta : 'privado',
        message: texto || '',
        imagen: imagen || '',
        audio: audio || '',
        archivo: archivo || '',
      }),
    })
    // /api/social/saliente ya valida (foto en comentario, LINKPAGO en público, etc.)
    // con mensajes entendibles: no se repiten esas reglas acá, solo se propaga el error.
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.error) {
      const err = new Error(data.error || `HTTP ${res.status}`)
      err.enlace = data.enlace || ''
      throw err
    }
    if (bloqueo?.conv === selected) setBloqueo(null)
    return data
  }, [selectedConv, iraAlComentario, ultimoDelCliente, modoRespuesta, bloqueo, selected])

  // Un envío que Meta rechazó. Si hay link para contestarlo en Meta, va en el aviso
  // sobre el compositor (un alert no deja tocar un link); si no, el alert de siempre.
  // En un comentario de IG se prefiere la publicación misma: ahí está el comentario.
  const avisarFallo = useCallback((e, prefijo = '❌ No se pudo enviar') => {
    const enlace = (iraAlComentario && mediaInfo?.permalink) || e?.enlace || ''
    if (enlace) setBloqueo({ conv: selected, texto: e.message, enlace })
    else alert(prefijo + ': ' + e.message)
  }, [iraAlComentario, mediaInfo, selected])

  // Respuesta rápida del panel: el texto y luego cada foto, en orden (Meta no admite
  // texto + adjunto en un mismo mensaje). Las fotos se descartan solo cuando el envío
  // va DE VERDAD al hilo público — el mismo criterio con el que `enviarSocial` elige
  // la ruta. Mirar `selectedConv.tipo` descartaba las fotos también en un comentario
  // vencido, que ya sale por DM privado: al cliente no se le podía mandar una foto sin
  // ninguna razón técnica que lo justificara.
  const onQuickReply = useCallback(async (reply, onProgress) => {
    // La lista ORDENADA de adjuntos (fotos, audios, documentos), igual que WhatsApp.
    // Antes solo se leían las fotos y los audios se saltaban SIN AVISAR.
    const adjuntos = adjuntosDeRespuesta(reply)
    const soloTexto = iraAlComentario
    const omitidos = []
    const aMandar = []
    for (const a of (soloTexto ? [] : adjuntos)) {
      const r = adjuntoParaMeta(a)
      if (r.campo) aMandar.push({ [r.campo]: a.url })
      else omitidos.push(r.motivo)
    }
    const imgs = adjuntos
    const total = (reply.text ? 1 : 0) + aMandar.length
    let hechas = 0
    try {
      if (reply.text) { await enviarSocial({ texto: reply.text }); onProgress?.(++hechas, total) }
      for (const adj of aMandar) { await enviarSocial(adj); onProgress?.(++hechas, total) }
      if (omitidos.length) {
        alert('⚠️ Esto NO se envió:' + omitidos.map(m => '\n• ' + m).join(''))
      }
      if (soloTexto && imgs.length) {
        // Ahora este aviso solo aparece cuando el envío fue de verdad al hilo público,
        // que es donde "responde en privado" es cierto: si ya iba por DM, las fotos
        // salieron.
        alert('Es un comentario público: se mandó solo el texto. Responde en privado para poder mandar las fotos.')
      }
    } catch (e) {
      avisarFallo(e)
    }
    load()
  }, [selectedConv, iraAlComentario, enviarSocial, load, avisarFallo])

  // `RightPanel` acepta esta prop pero hoy no la invoca en ningún lado (tampoco en
  // WhatsApp: App.jsx la pasa igual, sin que nada la dispare todavía). Se deja cableada
  // por paridad de interfaz -es parte del panel único- y para que, si algún día se
  // agrega ahí un botón que la use, funcione en los tres canales sin otro parche.
  const onSendImage = useCallback(async (imageUrl) => {
    try { await enviarSocial({ imagen: imageUrl }) }
    catch (e) { avisarFallo(e, '❌ No se pudo enviar la foto') }
    load()
  }, [enviarSocial, load, avisarFallo])

  // Producto del catálogo (pestaña Tienda, nunca en un hilo de comentario). RightPanel
  // manda (p, modo): 'foto' solo la imagen, 'info' primero título+precio y luego la
  // imagen. p.image/p.title/p.price son los mismos campos que usa handleSendProducto
  // en App.jsx (vienen de /api/tienda) — no "imagen/titulo/precio".
  const onSendProducto = useCallback(async (p, modo = 'foto') => {
    try {
      if (modo === 'info') {
        const detalle = [p.title, p.price ? `$${p.price}` : ''].filter(Boolean).join(' — ')
        if (detalle) await enviarSocial({ texto: detalle })
      }
      if (p.image) await enviarSocial({ imagen: p.image })
    } catch (e) { avisarFallo(e, '❌ No se pudo enviar el producto') }
    load()
  }, [enviarSocial, load, avisarFallo])

  // Devuelve { ok }: el 📤 Enviar del LINK DE PAGO lo lee para decir si salió.
  const onSendText = useCallback(async (texto, copiarAlInput) => {
    if (copiarAlInput) { setInput(texto); return { ok: true } }
    let ok = true
    try { await enviarSocial({ texto }) }
    catch (e) { ok = false; avisarFallo(e) }
    load()
    return { ok }
  }, [enviarSocial, load, avisarFallo])

  // ── 📦 Ventas en redes (3-dic-2026) ──────────────────────────────────────────
  const guardarVinculo = useCallback(async (telefono) => {
    if (!selectedConv) return
    const { canal, sender_id } = selectedConv
    const r = await fetch('/api/social/vinculo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ canal, sender_id, telefono }),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`)
    setVinculos(prev => ({ ...prev, [claveVinculo(canal, sender_id)]: d }))
  }, [selectedConv])

  const quitarVinculo = useCallback(async () => {
    if (!selectedConv) return
    const { canal, sender_id } = selectedConv
    const r = await fetch(`/api/social/vinculo?canal=${encodeURIComponent(canal)}&sender_id=${encodeURIComponent(sender_id)}`, { method: 'DELETE' })
    if (!r.ok) { avisarFallo(new Error('No se pudo soltar el celular')); return }
    setVinculos(prev => { const n = { ...prev }; delete n[claveVinculo(canal, sender_id)]; return n })
  }, [selectedConv, avisarFallo])

  // El pedido recién creado queda AMARRADO a este chat de IG/FB.
  const onPedidoCreado = useCallback(async (aviso) => {
    if (!selectedConv || !aviso?.pedidoId) return
    const { canal, sender_id } = selectedConv
    try {
      const r = await fetch('/api/social/vinculo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canal, sender_id, pedidoId: aviso.pedidoId }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`)
      setVinculos(prev => ({ ...prev, [claveVinculo(canal, sender_id)]: d }))
    } catch (e) {
      avisarFallo(e, `⚠️ El pedido ${aviso.pedidoId} se creó, pero no quedó amarrado al chat`)
    }
  }, [selectedConv, avisarFallo])

  // 📤 La hoja del pedido (foto que arma el CRM) sale como FOTO por el DM.
  const onEnviarHojaPedido = useCallback(async (hoja) => {
    if (!hoja?.imagen) return { ok: false, error: 'No llegó la imagen de la hoja' }
    if (!windowOpen) return { ok: false, error: 'la ventana de 24 h está cerrada' }
    if (bytesDeDataUrl(hoja.imagen) > MAX_HOJA_BYTES) return { ok: false, error: 'la hoja pesa demasiado' }
    try {
      const fd = new FormData()
      fd.append('file', archivoDeDataUrl(hoja.imagen, `pedido-${hoja.pedidoId || 'hoja'}.jpg`))
      const res = await fetch('/api/upload-foto', { method: 'POST', body: fd })
      const data = await res.json().catch(() => ({}))
      if (!data.url) throw new Error(data.error || 'No se pudo subir la hoja')
      await enviarSocial({ imagen: data.url })
      load()
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e.message || 'No se pudo enviar la hoja' }
    }
  }, [windowOpen, enviarSocial, load])

  // Foto suelta desde el computador (botón 📎 del compositor, solo en hilos privados).
  // Sube al bucket propio (inbox-media) y manda la URL. Meta la busca sola: en FB/IG
  // no hace falta subir la imagen a Meta primero, como sí exige WhatsApp.
  const onElegirFoto = useCallback(async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permite volver a elegir la misma foto
    if (!file) return
    setSubiendo(true)
    try {
      const fd = new FormData()
      fd.append('file', file, file.name || 'imagen.jpg')
      const res = await fetch('/api/upload-foto', { method: 'POST', body: fd })
      const data = await res.json().catch(() => ({}))
      if (!data.url) throw new Error(data.error || 'No se pudo subir la foto')
      await enviarSocial({ imagen: data.url })
      load()
    } catch (err) {
      avisarFallo(err, '❌')
    } finally {
      setSubiendo(false)
    }
  }, [enviarSocial, load, avisarFallo])

  // Inserta el emoji en la POSICIÓN DEL CURSOR, no al final: si el vendedor
  // escribió "hola  cómo estás" con el cursor en medio, el emoji va ahí. Después
  // devuelve el foco al textarea con el cursor justo DESPUÉS del emoji insertado,
  // para poder seguir escribiendo sin tener que volver a tocar el campo.
  const insertarEmoji = (emoji) => {
    const ta = textareaRef.current
    if (!ta) { setInput(prev => prev + emoji); return }
    const inicio = ta.selectionStart ?? input.length
    const fin    = ta.selectionEnd ?? input.length
    setInput(input.slice(0, inicio) + emoji + input.slice(fin))
    // Después de re-renderizar el textarea con el valor nuevo (React es
    // controlado): recién ahí existe la posición nueva a la que mover el cursor.
    requestAnimationFrame(() => {
      ta.focus()
      const pos = inicio + emoji.length
      ta.setSelectionRange(pos, pos)
    })
  }

  // ☠️ Antes dependía de [selected, convs]: el sondeo de cada 8 s cambia `convs`
  // SIEMPRE, así que el hilo bajaba solo al fondo cada 8 s y quien leía mensajes
  // viejos perdía el lugar (revisión web-design-guidelines, 21-nov-2026). Ahora:
  //   · al ABRIR un hilo → al fondo, sin animación;
  //   · solo con un mensaje NUEVO y si ya estabas abajo → al fondo, suave.
  const ultimoMsgSel = selectedConv?.messages?.[selectedConv.messages.length - 1]
  const ultimoIdSel = ultimoMsgSel ? String(ultimoMsgSel.id || ultimoMsgSel.timestamp || selectedConv.messages.length) : ''
  const ultimoIdVistoRef = useRef('')
  useEffect(() => {
    ultimoIdVistoRef.current = ''
    bottomRef.current?.scrollIntoView({ behavior: 'auto' })
  }, [selected])
  useEffect(() => {
    if (!ultimoIdSel) return
    const antes = ultimoIdVistoRef.current
    ultimoIdVistoRef.current = ultimoIdSel
    if (!antes) { bottomRef.current?.scrollIntoView({ behavior: 'auto' }); return }   // primera carga del hilo
    if (antes === ultimoIdSel) return
    // ¿Estaba abajo? El contenedor con scroll es el ancestro con overflowY auto.
    let el = bottomRef.current?.parentElement
    while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement
    const abajo = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 160
    if (abajo) bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [ultimoIdSel])

  // Cambiar de conversación vuelve SIEMPRE a 'privado'. El modo es del hilo, no del
  // vendedor: si se quedara pegado, contestar un comentario en 🌎 Público dejaría el
  // siguiente hilo en público y lo que se mande ahí —el compositor y las respuestas
  // rápidas, que son las mismas de WhatsApp y piden nombre, cédula y dirección— se
  // publicaría a la vista de todos. Privado es el lado seguro.
  useEffect(() => {
    setModoRespuesta('privado')
  }, [selected])

  // Trae la publicación/anuncio de Instagram que comentó el cliente, para ver A QUÉ
  // producto se refiere (el comentario suele ser un "precio?" sin contexto).
  useEffect(() => {
    setMediaInfo(null)
    const mediaId = selectedConv?.pautaAdId
    if (!selectedConv || selectedConv.canal !== 'IG' || !mediaId) return
    if (mediaCacheRef.current[mediaId]) { setMediaInfo(mediaCacheRef.current[mediaId]); return }
    // id del comentario del cliente → fallback para anuncios (dark posts) que no se
    // leen como media suelto, pero sí expandiendo el media desde el comentario.
    const lastUser = [...selectedConv.messages].reverse().find(m => m.from === 'user')
    const commentId = lastUser?.id || ''
    let cancel = false
    fetch(`/api/social/media?id=${encodeURIComponent(mediaId)}&comment=${encodeURIComponent(commentId)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancel || !d || d.error) return
        if (!d.image && !d.permalink && !d.caption) return
        mediaCacheRef.current[mediaId] = d
        setMediaInfo(d)
      })
      .catch(() => {})
    return () => { cancel = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, selectedConv?.canal, selectedConv?.pautaAdId])

  // Botón "atrás" del celular: al abrir un chat empujamos una entrada de historial y
  // acá la consumimos para VOLVER A LA LISTA en vez de salir de la app.
  useEffect(() => {
    const onPop = () => {
      if (backGuardRef.current) {
        backGuardRef.current = false
        setSelected(null)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const openConv = (conv) => {
    setSelected(convKey(conv))
    if (isMobile && !backGuardRef.current) {
      window.history.pushState({ social: 'chat' }, '')
      backGuardRef.current = true
    }
  }

  const goBack = () => {
    // Volver SIEMPRE a la lista de forma directa (no depender de popstate, que en
    // algunos webviews de celular no dispara). Si empujamos una entrada de historial
    // al abrir el chat, la consumimos para dejar el historial limpio.
    setSelected(null)
    if (backGuardRef.current) {
      backGuardRef.current = false
      try { window.history.back() } catch {}
    }
  }

  // Cambiar de filtro CIERRA el chat abierto: si no, el chat seleccionado puede
  // quedar en pantalla aunque ya no pertenezca al filtro nuevo (p.ej. tenías un
  // 🔴 Pendiente abierto y saltas a ⚫ Archivados). Mismo bug y mismo arreglo que
  // `cambiarFiltro` en components/App.jsx (commit da39001).
  const cambiarFiltro = (f) => {
    setFilter(f)
    setSelected(null)
  }

  // Mismo motivo que cambiarFiltro: aunque el canal es ortogonal al estado, si no
  // cierra el chat abierto uno de otro canal puede quedar en pantalla sin
  // pertenecer ya a lo que se está mirando.
  const cambiarCanal = (c) => {
    setCanalFiltro(c)
    setSelected(null)
  }

  // La bandeja separa PRIVADO de PÚBLICO por `tipo` (no una etiqueta a leer). Un
  // comentario y un DM del mismo cliente son dos hilos distintos (ver convKey).
  // El canal (FB/IG/Ambos) es un segundo recorte, independiente del estado: por
  // eso se aplica acá y no como una opción más de `filter`.
  const porBandeja = convs
    .filter(c => (bandeja === 'comentarios' ? c.tipo === 'COMENTARIO' : c.tipo !== 'COMENTARIO'))
    .filter(c => (canalFiltro === 'todos' ? true : c.canal === canalFiltro))
  const esTemp = (key) => TEMP_META[key] !== undefined
  // Un solo filtro activo a la vez (estado O temperatura), igual que en App.jsx —
  // sin opción "Todas": entrar a una bandeja arranca en 🔴 Pendientes, que es lo
  // que hay que atender.
  // Sin tildes ni mayúsculas: "Andrés" encuentra a "andres".
  const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const q = norm(busqueda.trim())
  const coincide = (c) => norm(c.nombre).includes(q) || String(c.sender_id).includes(q) ||
    c.messages.some(m => norm(m.text).includes(q))
  const filtered = q ? porBandeja.filter(coincide) : porBandeja.filter(c => (
    esTemp(filter) ? c.temperatura === filter : esEtapa(filter) ? c.etapa === filter : c.status === filter
  ))
  // Contadores para los chips de filtro, calculados sobre la bandeja actual (no
  // sobre TODAS las conversaciones): un comentario archivado no debe sumar al
  // contador de Archivados de Mensajes, ni al revés.
  const counts = {
    pendiente: porBandeja.filter(c => c.status === 'pendiente').length,
    atendido:  porBandeja.filter(c => c.status === 'atendido').length,
    archivado: porBandeja.filter(c => c.status === 'archivado').length,
    ...Object.fromEntries(TEMPERATURAS.map(t => [t.key, porBandeja.filter(c => c.temperatura === t.key).length])),
    ...Object.fromEntries(Object.keys(ETAPAS).map(e => [e, porBandeja.filter(c => c.etapa === e).length])),
  }

  const handleSend = async () => {
    if (!input.trim() || !selectedConv || sending) return
    const text = input.trim()
    setInput('')
    setSending(true)
    try {
      // Si lo último del cliente fue un COMENTARIO se responde al comentario (privado
      // por defecto, o público si el vendedor lo eligió). Si fue un DM, se contesta
      // el DM normal por PSID/IGSID.
      const res = await fetch('/api/social/saliente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender_id: selectedConv.sender_id,
          message: text,
          canal: selectedConv.canal,
          tipo: iraAlComentario ? 'COMENTARIO' : 'DM',
          comment_id: iraAlComentario ? (ultimoDelCliente?.id || '') : '',
          modo: iraAlComentario ? modoRespuesta : 'privado',
        })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.error) {
        console.error('Send error:', data.error || res.status)
        setInput(text) // devolver el texto para reintentar
        const err = new Error(data.error || `HTTP ${res.status}`)
        err.enlace = data.enlace || ''
        avisarFallo(err)
        return
      }
      if (bloqueo?.conv === selected) setBloqueo(null)
      // Optimistic update: agrega el saliente y marca 'atendido' (como en el server).
      // Vocabulario en minúsculas: en MAYÚSCULAS no calzaba con STATUS_META ni con
      // el filtro activo, y la fila se veía "sin bandeja" hasta el próximo poll.
      localEstadoRef.current[selected] = { estado: 'atendido', expiresAt: Date.now() + 15000 }
      setConvs(prev => prev.map(c =>
        convKey(c) === selected
          ? { ...c, status: 'atendido', messages: [...c.messages, { id: Date.now(), from: 'mandi', text, time: new Date().toISOString() }] }
          : c
      ))
    } catch (e) {
      console.error('Send error:', e)
      setInput(text)
    } finally {
      setSending(false)
    }
  }

  const cambiarEstado = async (nuevo) => {
    if (!selectedConv || selectedConv.status === nuevo) return
    const { canal, sender_id, tipo } = selectedConv
    const key = selected
    const anterior = selectedConv.status
    // Override con vencimiento: sin esto el poll de 8s puede pisar este cambio con
    // el valor viejo si la base todavía no terminó de guardar (ver `load`).
    localEstadoRef.current[key] = { estado: nuevo, expiresAt: Date.now() + 15000 }
    // El update optimista toca UNA sola fila (convKey incluye el tipo), así que el
    // servidor tiene que filtrar por tipo también: si no, archivar un comentario
    // archivaba además el DM del cliente y la pantalla mentía hasta el próximo poll.
    setConvs(prev => prev.map(c => convKey(c) === selected ? { ...c, status: nuevo } : c))
    try {
      const res = await fetch('/api/social/estado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canal, sender_id, tipo: tipo || 'DM', estado: nuevo }),
      })
      // fetch solo rechaza por error de RED: un 400/500 llega aquí como respuesta
      // "normal" y sin este chequeo el fallo pasaba en silencio — la pantalla se
      // quedaba mostrando el cambio los 15s que dura el override y DESPUÉS el poll
      // lo devolvía al valor viejo sin avisar. Justo el síntoma "los botones no
      // funcionan" que esta tarea vino a arreglar.
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    } catch (e) {
      console.error('Estado error:', e)
      delete localEstadoRef.current[key]
      setConvs(prev => prev.map(c => convKey(c) === selected ? { ...c, status: anterior } : c))
      alert('❌ No se pudo cambiar el estado — reintenta')
    }
  }

  // Etapa de la venta (💬💳🛒🔁), igual que cambiarEtapa en App.jsx: clic de nuevo
  // sobre la misma = quitarla. Se guarda en TODAS las filas de la conversación.
  const cambiarEtapa = async (etapa) => {
    if (!selectedConv) return
    const { canal, sender_id, tipo } = selectedConv
    const actual = selectedConv.etapa || ''
    const nueva = actual === etapa ? '' : etapa
    const key = selected
    localEtapaRef.current[key] = { etapa: nueva, expiresAt: Date.now() + 15000 }
    setConvs(prev => prev.map(c => convKey(c) === selected ? { ...c, etapa: nueva } : c))
    try {
      const res = await fetch('/api/social/estado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canal, sender_id, tipo: tipo || 'DM', etapa: nueva }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    } catch (e) {
      console.error('Etapa error:', e)
      delete localEtapaRef.current[key]
      setConvs(prev => prev.map(c => convKey(c) === selected ? { ...c, etapa: actual } : c))
      alert('❌ No se pudo cambiar la etapa — reintenta')
    }
  }

  // Cambiar de bandeja cierra el chat abierto (mismo bug y mismo arreglo que
  // `cambiarFiltro`, arriba) y vuelve al filtro por defecto: si no, "💰 Ventas"
  // seguiría activo al entrar a Comentarios, una bandeja donde ese filtro no existe.
  const cambiarBandeja = (b) => {
    setBandeja(b)
    setFilter('pendiente')
    setSelected(null)
  }

  // En móvil mostramos UNA sola vista: lista o chat (nunca las dos apretadas, que era
  // lo que "tapaba la pantalla" y no dejaba responder).
  const mostrarSidebar = !isMobile || !selectedConv
  const mostrarChat    = !isMobile || !!selectedConv

  return (
    <div style={{ display:'flex', flex:1, height:'100%', minHeight:0, overflow:'hidden', fontFamily:'Outfit,sans-serif' }}>

      {/* ── SIDEBAR ── */}
      {mostrarSidebar && (
      <div style={{ width: isMobile ? '100%' : 300, flexShrink:0, background:'#0d1520', borderRight: isMobile ? 'none' : '1px solid #162030', display:'flex', flexDirection:'column', height:'100%', minHeight:0, overflow:'hidden' }}>
        {/* Header */}
        <div style={{ padding:'14px 14px 10px', borderBottom:'1px solid #162030', flexShrink:0 }}>
          <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
            <div style={{ width:36, height:36, borderRadius:10, background:'linear-gradient(135deg,#1877F2,#E1306C)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:17 }}>🌐</div>
            <div>
              <div style={{ fontSize:13, fontWeight:800, color:'#e2e8f0' }}>Social Inbox</div>
              <div style={{ fontSize:11, color:'#25d366', display:'flex', alignItems:'center', gap:3 }}>
                <span style={{ width:5, height:5, borderRadius:'50%', background:'#25d366', display:'inline-block' }} />
                {loading ? 'Cargando…' : `${convs.length} conversaciones`}
              </div>
            </div>
          </div>
          {/* Bandejas: DÓNDE ESTÁS PARADO, no una etiqueta por fila. Mismo peso visual
              que el selector MANDI/REPUBLIC/SOCIAL de App.jsx, a escala del sidebar. */}
          <div style={{ display:'flex', gap:4, marginBottom:8, borderRadius:9, overflow:'hidden', border:'1px solid #162030' }}>
            {BANDEJAS.map(({ key, icon, label, sub, color }) => (
              <button key={key} onClick={() => cambiarBandeja(key)} style={{
                flex:1, padding:'6px 4px', border:'none', cursor:'pointer', minWidth:0,
                background: bandeja===key ? `${color}18` : 'transparent',
                borderBottom: `2px solid ${bandeja===key ? color : 'transparent'}`,
                fontFamily:'Outfit,sans-serif', transition:'all .2s',
              }}>
                <div style={{ fontSize:12, fontWeight:800, color: bandeja===key ? color : '#7c8ba1', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', display:'flex', alignItems:'center', justifyContent:'center', gap:4 }}>
                  {icon} {label}
                  {pendientesPorBandeja[key] > 0 && (
                    <span title="Pendientes" style={{ background:'#f87171', color:'#fff', borderRadius:9, minWidth:16, height:16, display:'inline-flex', alignItems:'center', justifyContent:'center', fontSize:11, fontWeight:900, padding:'0 4px' }}>
                      {pendientesPorBandeja[key]}
                    </span>
                  )}
                </div>
                <div style={{ fontSize:11, color: bandeja===key ? color+'a0' : '#7c8ba1', whiteSpace:'nowrap' }}>{sub}</div>
              </button>
            ))}
          </div>

          {/* Canal (FB/IG/Ambos) — ORTOGONAL a la bandeja y al filtro de estado: se
              puede combinar "solo Instagram" CON "solo pendientes" a la vez, algo
              que un chip más en la fila de estado no permitía (competía por el
              mismo filtro en vez de cruzarse con él). */}
          <div style={{ display:'flex', gap:3, marginBottom:8 }}>
            {CANALES.map(({ key, icon, label }) => {
              const active = canalFiltro === key
              return (
                <button key={key} onClick={() => cambiarCanal(key)} style={{
                  flex:1, padding:'3px 4px', fontSize:11, fontWeight:700, borderRadius:6, cursor:'pointer',
                  background: active ? 'rgba(148,163,184,.15)' : 'transparent',
                  border: `1px solid ${active ? 'rgba(148,163,184,.45)' : '#1a2d40'}`,
                  color: active ? '#cbd5e1' : '#7c8ba1',
                  fontFamily:'Outfit,sans-serif', transition:'all .15s',
                }}>{icon} {label}</button>
              )
            })}
          </div>

          {/* 🔍 Buscador: nombre, usuario o cualquier texto del chat. Mientras hay algo
              escrito busca en TODOS los estados de esta bandeja (también Atendidos y
              Archivados), para encontrar a alguien sin saber dónde quedó. */}
          <div style={{ position:'relative', marginBottom:8 }}>
            <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="🔍 Buscar nombre o mensaje…"
              style={{ width:'100%', boxSizing:'border-box', background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:8, color:'#e2e8f0', fontSize:12, padding:'7px 28px 7px 10px', outline:'none', fontFamily:'Outfit,sans-serif' }} />
            {busqueda && (
              <button aria-label="Borrar búsqueda" onClick={() => setBusqueda('')} title="Borrar búsqueda" style={{ position:'absolute', right:6, top:'50%', transform:'translateY(-50%)', background:'transparent', border:'none', color:'#7c8ba1', cursor:'pointer', fontSize:13 }}>✕</button>
            )}
          </div>

          {/* Fila 1 — BANDEJA de estado (Eje 1) */}
          <div style={{ display:'flex', gap:3, flexWrap:'wrap' }}>
            {(bandeja === 'comentarios' ? FILTROS_COMENTARIOS : FILTROS_MENSAJES).map(key => {
              const meta = STATUS_META[key]
              const active = filter === key
              return (
                <button key={key} onClick={() => cambiarFiltro(key)} style={{
                  padding:'3px 7px', fontSize:11, fontWeight:700, borderRadius:6, cursor:'pointer',
                  background: active ? `${meta.color}22` : 'transparent',
                  border: `1px solid ${active ? meta.color+'60' : '#1a2d40'}`,
                  color: active ? meta.color : '#7c8ba1',
                  fontFamily:'Outfit,sans-serif', transition:'all .15s',
                }}>
                  {meta.filterLabel}
                  {counts[key] > 0 && <span style={{ marginLeft:3, background: active ? meta.color : '#1a2d40', color: active ? '#080d14' : '#7c8ba1', borderRadius:10, padding:'0 4px', fontSize:11, fontWeight:800 }}>{counts[key]}</span>}
                </button>
              )
            })}
          </div>

          {/* Fila 2 — TEMPERATURA automática (cuánto hace que escribió) · Fila 3 — ETAPA de la venta */}
          {(

            <div style={{ display:'flex', gap:3, flexWrap:'wrap', marginTop:5 }}>
              {TEMPERATURAS.map(({ key, icon, label, color }) => {
                const active = filter === key
                return (
                  <button key={key} onClick={() => cambiarFiltro(key)} style={{
                    padding:'3px 7px', fontSize:11, fontWeight:700, borderRadius:6, cursor:'pointer',
                    background: active ? `${color}22` : 'transparent',
                    border: `1px solid ${active ? color+'60' : '#1a2d40'}`,
                    color: active ? color : '#7c8ba1',
                    fontFamily:'Outfit,sans-serif', transition:'all .15s',
                  }}>
                    {icon} {label}
                    {counts[key] > 0 && <span style={{ marginLeft:3, background: active ? color : '#1a2d40', color: active ? '#080d14' : '#7c8ba1', borderRadius:10, padding:'0 4px', fontSize:11, fontWeight:800 }}>{counts[key]}</span>}
                  </button>
                )
              })}
            </div>
          )}
          <div style={{ display:'flex', gap:3, flexWrap:'wrap', marginTop:5 }}>
            {Object.entries(ETAPAS).map(([key, { icon, label, color }]) => {
              const active = filter === key
              return (
                <button key={key} onClick={() => cambiarFiltro(key)} style={{
                  padding:'3px 7px', fontSize:11, fontWeight:700, borderRadius:6, cursor:'pointer',
                  background: active ? `${color}22` : 'transparent',
                  border: `1px solid ${active ? color+'60' : '#1a2d40'}`,
                  color: active ? color : '#7c8ba1',
                  fontFamily:'Outfit,sans-serif', transition:'all .15s',
                }}>
                  {icon} {label}
                  {counts[key] > 0 && <span style={{ marginLeft:3, background: active ? color : '#1a2d40', color: active ? '#080d14' : '#7c8ba1', borderRadius:10, padding:'0 4px', fontSize:11, fontWeight:800 }}>{counts[key]}</span>}
                </button>
              )
            })}
          </div>
        </div>

        {/* Lista */}
        <div style={{ flex:1, overflowY:'auto', minHeight:0 }}>
          {loading ? (
            <div style={{ padding:28, textAlign:'center', color:'#7c8ba1', fontSize:12 }}>Cargando…</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding:28, textAlign:'center', color:'#7c8ba1', fontSize:12 }}>Sin conversaciones</div>
          ) : filtered.map(conv => (
            <ConvRow key={convKey(conv)} conv={conv} isActive={selected === convKey(conv)}
              onClick={() => openConv(conv)} filtroActivo={filter}
              vinculo={(conv.tipo || 'DM') === 'DM' ? vinculos[claveVinculo(conv.canal, conv.sender_id)] : null} />
          ))}
        </div>

        {/* Footer sync — flexWrap por el celular: la fila del pie es angosta y el texto
            crece a "Actualizando…"; sin wrap se desbordaría en vez de bajar el botón. */}
        <div style={{ padding:'7px 14px', borderTop:'1px solid #162030', display:'flex', flexWrap:'wrap', gap:8, justifyContent:'space-between', alignItems:'center', flexShrink:0 }}>
          <SyncLabel lastSync={lastSync} refrescando={refrescando} />
          <button onClick={refrescar} disabled={refrescando} title="Actualizar ahora" style={{
            background:'rgba(37,211,102,.1)', border:'1px solid rgba(37,211,102,.25)', color:'#25d366',
            borderRadius:7, width:28, height:28, flexShrink:0, fontSize:14,
            cursor: refrescando ? 'default' : 'pointer', opacity: refrescando ? .45 : 1,
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>{refrescando ? '⏳' : '↻'}</button>
        </div>
      </div>
      )}

      {/* ── CHAT ── */}
      {mostrarChat && (selectedConv ? (
        <div style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0, minHeight:0, overflow:'hidden', background:'#080d14' }}>
          {/* Header chat — flexWrap: en Mensajes son 5 botones de estado + separador +
              3 de temperatura (8 en total); ya no caben junto al nombre en ~360px, y
              sin envolver la fila se desborda y el propio input de abajo queda
              descuadrado (mismo tipo de bug que ya pasó una vez en este inbox). */}
          <div style={{ padding:'8px 14px', background:'#0a0f1a', borderBottom:'1px solid #111c2a', display:'flex', alignItems:'center', gap:10, rowGap:6, flexWrap:'wrap', flexShrink:0 }}>
            {isMobile && (
              <button aria-label="Volver" onClick={goBack} title="Volver" style={{ flexShrink:0, width:34, height:34, borderRadius:9, background:'#111c2a', border:'1px solid #1e2d3d', color:'#94a3b8', fontSize:18, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>‹</button>
            )}
            <SocialAvatar name={selectedConv.nombre} channel={selectedConv.canal} />
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap', rowGap:2 }}>
                <span style={{ fontSize:14, fontWeight:800, color:'#e2e8f0', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:'100%' }}>{selectedConv.nombre}</span>
                <ChannelBadge channel={selectedConv.canal} />
                {/* La ventana de 24 h es una regla de DM. En un comentario no significa
                    nada -la respuesta pública nunca caduca- y pintar "Cerrada" ahí le
                    mentía al vendedor que sí podía contestar. */}
                {selectedConv.tipo === 'COMENTARIO' ? (
                  <span style={{ fontSize:11, fontWeight:700, color:'#25d366', flexShrink:0 }}>
                    🌎 La respuesta pública no caduca
                  </span>
                ) : (
                  <span style={{ fontSize:11, fontWeight:700, color: ventana.abierta ? '#25d366' : '#f87171', flexShrink:0 }}>
                    {ventana.etiqueta}
                  </span>
                )}
              </div>
              <div style={{ fontSize:11, color:'#7c8ba1', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                {CHANNEL_META[selectedConv.canal]?.label} · {selectedConv.sender_id}
                {/* Mientras Meta no apruebe pages_messaging, a un cliente real solo se le
                    puede contestar desde Business Suite: el link va siempre a mano. */}
                {selectedConv.tipo !== 'COMENTARIO' && pageId && (
                  <> · <a href={enlaceBusinessSuite({ canal: selectedConv.canal, sender_id: selectedConv.sender_id, pageId })}
                    target="_blank" rel="noreferrer" style={{ color:'#25d366', fontWeight:800, textDecoration:'none' }}>
                    Abrir en Meta ↗
                  </a></>
                )}
              </div>
              {/* Aviso fijo (no solo un badge chiquito): un comentario es público y
                  pedir ahí una dirección o teléfono expone al cliente ante cualquiera. */}
              {selectedConv.tipo === 'COMENTARIO' && (
                <div style={{ fontSize:11, color:'#f59e0b', fontWeight:700 }}>
                  ⚠️ Comentario público — no pidas datos de entrega acá
                </div>
              )}
              <PautaBadge conv={selectedConv} />
            </div>
            {/* 📱 Abre el cajón del panel (pedido, link de pago, respuestas, tienda). */}
            {isMobile && (
              <button onClick={() => setPanelMovil(true)} title="Crear pedido y herramientas"
                style={{ display:'flex', alignItems:'center', gap:5, padding:'6px 12px', borderRadius:20, border:'1px solid rgba(16,185,129,.5)', background:'linear-gradient(135deg,#10b981,#059669)', color:'#fff', fontSize:12, fontWeight:800, cursor:'pointer', whiteSpace:'nowrap', flexShrink:0, boxShadow:'0 2px 10px rgba(16,185,129,.3)', fontFamily:'inherit' }}>
                {selectedConv.tipo === 'COMENTARIO' ? '⚡ Respuestas' : '🧾 Pedido'}
              </button>
            )}
            {/* Cabecera IGUAL a la de WhatsApp (App.jsx): bandeja con nombre + etapa.
                La temperatura no es un botón: se calcula sola y se ve en la lista. */}
            <div style={{ display:'flex', gap:4, flexShrink:0, flexWrap:'wrap', justifyContent:'flex-end' }}>
              {[
                { key:'pendiente', icon:'🔴', label:'Pendiente', color:'#f87171' },
                { key:'atendido',  icon:'🟢', label:'Atendido',  color:'#4ade80' },
                { key:'archivado', icon:'⚫', label:'Archivar',  color:'#94a3b8' },
              ].map(({ key, icon, label, color }) => (
                <BotonEje key={key} on={selectedConv.status === key} color={color} icon={icon} label={label} title={label}
                  onClick={() => {
                    // Mismo freno que WhatsApp: 🟢 a mano con el cliente hablando de último.
                    if (key === 'atendido' && selectedConv.status !== 'atendido') {
                      const ultimo = selectedConv.messages[selectedConv.messages.length - 1]
                      if (necesitaConfirmarAtendido(ultimo?.from === 'user' ? 'ENTRANTE' : 'SALIENTE') &&
                          !window.confirm('El cliente escribió de último. ¿Lo contestaste por otro lado?')) return
                    }
                    cambiarEstado(key)
                  }} />
              ))}
              <span style={{ width:1, alignSelf:'stretch', background:'#1e2d3d', margin:'2px 2px', flexShrink:0 }} />
              {Object.entries(ETAPAS).map(([key, e]) => {
                const on = selectedConv.etapa === key
                return (
                  <BotonEje key={key} on={on} color={e.color} icon={e.icon} label={e.label}
                    title={on ? `${e.label} — clic para quitar` : `Marcar ${e.label}`}
                    onClick={() => cambiarEtapa(key)} />
                )
              })}
            </div>
          </div>

          {/* Mensajes */}
          <div style={{ flex:1, overflowY:'auto', minHeight:0, padding:'16px 20px' }}>
            <div style={{ textAlign:'center', marginBottom:16 }}>
              <span style={{ fontSize:11, background: CHANNEL_META[selectedConv.canal]?.bg, color: CHANNEL_META[selectedConv.canal]?.color, padding:'3px 10px', borderRadius:20, fontWeight:700 }}>
                {CHANNEL_META[selectedConv.canal]?.icon} Conversación de {CHANNEL_META[selectedConv.canal]?.label}
              </span>
            </div>

            {/* Publicación/anuncio sobre el que comentó el cliente (para ver el producto) */}
            {mediaInfo && (mediaInfo.image || mediaInfo.permalink || mediaInfo.caption) && (
              <a href={mediaInfo.permalink || undefined} target="_blank" rel="noreferrer"
                style={{ display:'flex', gap:10, alignItems:'center', textDecoration:'none', margin:'0 auto 16px', maxWidth:360,
                  background:'#0d1520', border:'1px solid #1e2d3d', borderRadius:12, padding:8, cursor: mediaInfo.permalink ? 'pointer' : 'default' }}>
                {mediaInfo.image
                  ? <img src={mediaInfo.image} alt="" style={{ width:52, height:52, borderRadius:8, objectFit:'cover', flexShrink:0 }} />
                  : <div style={{ width:52, height:52, borderRadius:8, background:'#111c2a', display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, flexShrink:0 }}>🖼️</div>}
                <div style={{ minWidth:0, flex:1 }}>
                  <div style={{ fontSize:11, fontWeight:800, color:'#E1306C', marginBottom:2 }}>📸 Comentó en esta publicación</div>
                  <div style={{ fontSize:12, color:'#cbd5e1', lineHeight:1.35, display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden' }}>
                    {mediaInfo.caption || 'Ver publicación en Instagram'}
                  </div>
                  {mediaInfo.permalink && <div style={{ fontSize:11, color:'#7c8ba1', marginTop:2 }}>Toca para abrir en Instagram ↗</div>}
                </div>
              </a>
            )}
            {selectedConv.messages.map((msg, i) => (
              <MsgBubble key={msg.id || i} msg={msg} channel={selectedConv.canal} />
            ))}
            <div ref={bottomRef} />
          </div>

          {/* Input — position:relative: el panel de emojis se ancla a ESTE
              contenedor (bottom:100%) para abrirse hacia arriba, encima del
              compositor, y así nunca tapa el textarea ni en pantalla chica. */}
          <div style={{ padding:'10px 16px 14px', background:'#0a0f1a', borderTop:'1px solid #111c2a', flexShrink:0, position:'relative' }}>
            {/* Meta no dejó responder desde acá (p. ej. falta el App Review de
                pages_messaging): link directo para contestar en Meta. */}
            {bloqueo?.conv === selected && (
              <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', marginBottom:8,
                            padding:'10px 12px', background:'#1a1116', border:'1px solid #3a1f28', borderRadius:12 }}>
                <div style={{ flex:'1 1 220px', color:'#f87171', fontSize:12, lineHeight:1.45 }}>
                  ❌ <b>Meta no dejó enviar desde el inbox.</b> Respóndele directo en Meta.
                  <div style={{ color:'#7c8ba1', fontSize:11, marginTop:2 }}>{bloqueo.texto}</div>
                </div>
                <a href={bloqueo.enlace} target="_blank" rel="noreferrer" style={{
                  padding:'7px 12px', borderRadius:8, background:'#25d366', color:'#06110b',
                  fontSize:12, fontWeight:800, textDecoration:'none', whiteSpace:'nowrap' }}>
                  Abrir en Meta ↗
                </a>
                <button aria-label="Cerrar" onClick={() => setBloqueo(null)} title="Cerrar" style={{
                  background:'transparent', border:'none', color:'#7c8ba1', cursor:'pointer', fontSize:14 }}>✕</button>
              </div>
            )}
            {/* Ventana cerrada y no es un comentario (que tiene su propio camino público
                sin límite de tiempo): avisar ANTES de escribir, no dejar que Meta rebote
                el mensaje después de que el vendedor ya lo redactó entero. */}
            {!windowOpen && selectedConv.tipo !== 'COMENTARIO' ? (
              <div style={{ padding:'12px 16px', background:'#1a1116', border:'1px solid #3a1f28',
                            borderRadius:12, color:'#f87171', fontSize:12, lineHeight:1.5 }}>
                🔒 <b>Pasaron más de 24 h desde el último mensaje del cliente.</b><br />
                Meta ya no deja responder por aquí, y en Facebook e Instagram no hay plantillas
                para reabrir la conversación. Toca esperar a que el cliente escriba de nuevo.
              </div>
            ) : (
            <>
            {/* Comentario: elegir si la respuesta es privada (abre el DM) o pública
                (queda colgada del comentario, la ve todo el mundo). Meta permite UNA
                sola respuesta privada por comentario. */}
            {respondeComentario && (
              // flexWrap: en celular (~360px) la etiqueta + los dos botones no caben en
              // una sola línea; sin wrap la fila se desbordaba y descuadraba el input y
              // el botón de enviar que van debajo. En móvil además se oculta la etiqueta
              // (el aviso de "Comentario público" de la cabecera ya da ese contexto) y
              // se usan etiquetas cortas para que quepan sin desbordar.
              <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:6, marginBottom:8 }}>
                {!isMobile && <span style={{ fontSize:11, color:'#7c8ba1' }}>Responder al comentario:</span>}
                {[
                  { id:'privado', label: isMobile ? '🔒 Privado' : '🔒 En privado (DM)' },
                  { id:'publico', label: isMobile ? '🌎 Público' : '🌎 En público' },
                ].map(m => (
                  <button key={m.id} onClick={() => setModoRespuesta(m.id)} style={{
                    padding:'3px 9px', fontSize:11, fontWeight:700, borderRadius:6, cursor:'pointer',
                    background: modoRespuesta === m.id ? 'rgba(37,211,102,.15)' : 'transparent',
                    border: `1px solid ${modoRespuesta === m.id ? 'rgba(37,211,102,.4)' : '#1a2d40'}`,
                    color: modoRespuesta === m.id ? '#25d366' : '#7c8ba1',
                    fontFamily:'Outfit,sans-serif',
                  }}>{m.label}</button>
                ))}
              </div>
            )}
            {/* Las respuestas rápidas (con fotos, botones, etc.) ahora viven en el panel
                único de la derecha (pestaña ⚡ Respuestas) — no se duplican acá. */}
            {/* Fila de escritura: la caja se lleva casi todo el ancho y solo el ➤ la
                acompaña — MISMO patrón que WhatsApp (App.jsx). Antes 📎 y 😊 iban acá
                mismo, al lado de la caja, y entre los dos se comían ~100px por la
                derecha: con la caja angosta una frase normal se partía en muchas
                líneas y el hilo de mensajes "saltaba" para seguir al cursor. */}
            <div style={{ display:'flex', gap:8, alignItems:'flex-end' }}>
              {/* El aire de arriba y abajo lo pone el propio textarea (padding +
                  box-sizing:border-box), no este contenedor: así la zona táctil de
                  44px es el textarea entero. Mismo ajuste que en App.jsx. */}
              <div style={{ flex:1, minWidth:0, background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:13, padding:'0 13px' }}>
                <textarea
                  ref={setTaRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !isMobile) { e.preventDefault(); handleSend() } }}
                  placeholder={`Responder por ${CHANNEL_META[selectedConv.canal]?.label}...`}
                  rows={1}
                  style={{
                    width:'100%', background:'transparent', border:'none', outline:'none',
                    color:'#e2e8f0', fontSize:16, resize:'none', lineHeight:1.5,
                    display:'block', boxSizing:'border-box', padding:`${CAJA_AIRE}px 0`,
                    minHeight:CAJA_ALTO_MIN, maxHeight:CAJA_ALTO_MAX, overflowY:'auto',
                    fontFamily:'Outfit,sans-serif',
                  }}
                />
              </div>
              <button onClick={handleSend} disabled={!input.trim() || sending} style={{
                width:42, height:42, flexShrink:0, borderRadius:11, border:'none', cursor: input.trim() ? 'pointer' : 'default',
                background: input.trim() ? `linear-gradient(135deg,${CHANNEL_META[selectedConv.canal]?.color},${CHANNEL_META[selectedConv.canal]?.color}aa)` : '#111c2a',
                color:'#fff', fontSize:17, display:'flex', alignItems:'center', justifyContent:'center', transition:'all .2s',
              }}>{sending ? '⏳' : '➤'}</button>
            </div>

            {/* Fila de herramientas, debajo de la caja y pegada a la izquierda. El ➤
                de enviar NO baja acá: se queda al costado derecho de la caja, que es
                donde la mano ya lo busca (igual que en WhatsApp). */}
            <div style={{ display:'flex', gap:8, alignItems:'center', marginTop:8, flexWrap:'wrap' }}>
              {/* Se oculta (no se deshabilita) cuando el envío va al hilo público (una
                  foto ahí no se puede) o a la respuesta privada del comentario (Meta
                  solo acepta texto por ese endpoint). Es `iraAlComentario`, no el tipo
                  del hilo: un comentario vencido sale por DM normal, y ahí la foto sí
                  va. Esta condición NO se toca — es la regla del encargo. */}
              {!iraAlComentario && (
                <>
                  <input ref={fileRef} type="file" accept="image/*" onChange={onElegirFoto} style={{ display:'none' }} />
                  <button onClick={() => fileRef.current?.click()} disabled={subiendo} title="Mandar una foto" style={{
                    width:42, height:42, flexShrink:0, borderRadius:11, background:'#111c2a',
                    border:'1px solid #1e2d3d', color:'#7c8ba1', fontSize:17, cursor:'pointer',
                    display:'flex', alignItems:'center', justifyContent:'center',
                  }}>{subiendo ? '⏳' : '📎'}</button>
                </>
              )}
              {/* Emoji: disponible en las DOS bandejas (Mensajes y Comentarios) y en
                  cualquier modo de respuesta — a diferencia de la foto, un emoji es
                  texto plano y un comentario público admite texto sin problema. */}
              <button aria-label="Emojis" onClick={() => setShowEmoji(p => !p)} title="Emojis" style={{
                width:42, height:42, flexShrink:0, borderRadius:11, fontSize:20, cursor:'pointer',
                background: showEmoji ? 'rgba(245,158,11,.15)' : '#111c2a',
                border: `1px solid ${showEmoji ? 'rgba(245,158,11,.4)' : '#1e2d3d'}`,
                display:'flex', alignItems:'center', justifyContent:'center', transition:'all .15s',
              }}>😊</button>
              {/* Ancla al contenedor del compositor (position:relative, más arriba),
                  no a este botón: por eso sigue abriendo hacia arriba y por encima de
                  TODA la barra (caja + fila de iconos) aunque el botón bajó de fila. */}
              {showEmoji && (
                <EmojiPicker onSelect={insertarEmoji} onClose={() => setShowEmoji(false)} />
              )}
            </div>
            <div style={{ fontSize:11, color:'#7c8ba1', marginTop:4, textAlign:'right' }}>
              {isMobile ? 'Toca ➤ para enviar' : 'Enter · Shift+Enter nueva línea'}
            </div>
            </>
            )}
          </div>
        </div>
      ) : (
        <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', background:'#080d14' }}>
          <div style={{ textAlign:'center', color:'#7c8ba1' }}>
            <div style={{ fontSize:48, marginBottom:12 }}>🌐</div>
            <div style={{ fontSize:13, fontWeight:700, marginBottom:4 }}>Social Inbox</div>
            <div style={{ fontSize:12 }}>Selecciona una conversación de FB o IG</div>
          </div>
        </div>
      ))}

      {/* ── PANEL ÚNICO (Respuestas/Tienda) — solo escritorio y con chat abierto.
          En móvil este panel tapa toda la pantalla (son 340px fijos), por eso no se
          monta ahí: la conversación y el input tienen que seguir viéndose enteros. */}
      {/* 📱 Celular: fondo oscuro que cierra el cajón al tocarlo. */}
      {isMobile && selectedConv && panelMovil && (
        <div onClick={cerrarPanelMovil}
          style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.55)', zIndex:90 }} />
      )}
      {selectedConv && (!isMobile || panelMovil) && (
        // flexDirection:'column' — igual que `.right-col` en App.jsx: sin esto la fila
        // (dirección por defecto de flex) no estira la raíz del panel a los 340px del
        // wrapper y el layout interno de RightPanel (header fijo + contenido con scroll
        // propio) queda roto.
        <div style={isMobile ? {
          // Cajón: debajo de la barra de pestañas (38 px), como el de WhatsApp. Con el
          // formulario del CRM o un pedido abierto pasa a pantalla completa.
          position:'fixed', right:0, top:'calc(38px + env(safe-area-inset-top, 0px))', bottom:0, zIndex:100,
          width: (pedidoAbierto || verAbierto) ? '100%' : '88%', maxWidth: (pedidoAbierto || verAbierto) ? '100%' : 340,
          background:'#0a0f1a', boxShadow:'-4px 0 32px rgba(0,0,0,.6)', display:'flex', flexDirection:'column', overflowY:'auto',
        } : { width: (pedidoAbierto || verAbierto) ? ANCHO_PEDIDO : 340, flexShrink: 0, borderLeft: '1px solid #162030', display: 'flex', flexDirection: 'column' }}>
          {isMobile && (
            <div style={{ display:'flex', justifyContent:'flex-end', padding:'10px 10px 0', flexShrink:0 }}>
              <button aria-label="Cerrar panel" onClick={cerrarPanelMovil}
                style={{ background:'transparent', border:'none', color:'#7c8ba1', cursor:'pointer', fontSize:17 }}>✕</button>
            </div>
          )}
          <RightPanel
            pestanaInicial={isMobile && selectedConv.tipo !== 'COMENTARIO' ? 'ventas' : null}
            activeConv={convParaPanel}
            contactInfo={null}
            // El botón "Enviar" del panel se apaga solo con windowOpen=false: eso es
            // correcto para un DM (ventana de 24h de Meta), pero un COMENTARIO siempre
            // tiene un camino válido (público sin límite, o privado dentro de 7 días con
            // fallback a público) — nunca "se cierra" como un DM. Sin este `true` fijo,
            // un comentario de ayer dejaría el botón apagado aunque Meta sí lo aceptara.
            windowOpen={selectedConv.tipo === 'COMENTARIO' ? true : windowOpen}
            pestanas={selectedConv.tipo === 'COMENTARIO' ? ['respuestas'] : ['respuestas', 'ventas', 'tienda']}
            ventasArriba={esDM ? (
              <CelularSocial vinculo={vinculo}
                sugeridos={celularesEnChat(selectedConv.messages)}
                onGuardar={guardarVinculo} onQuitar={quitarVinculo} />
            ) : null}
            ventasBloqueadas={esDM && !vinculo}
            onPedidoCreado={onPedidoCreado}
            onEnviarHojaPedido={onEnviarHojaPedido}
            onPedidoManual={setPedidoAbierto}
            onVerPedido={setVerAbierto}
            onQuickReply={onQuickReply}
            onSendText={onSendText}
            onSendImage={onSendImage}
            onSendProducto={onSendProducto}
            onUpdateContact={() => {}}
          />
        </div>
      )}
    </div>
  )
}
