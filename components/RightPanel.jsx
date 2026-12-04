'use client'
import { useState, useRef, useEffect } from 'react'
import { Avatar } from '@/components/Components'
import { fetchRepliesFromSheet, writeReply, reorderReplies, addNota, setIdVenta, fetchProductos, generarLinkPago, consultarPagosLink, subirAudioNota, subirDocumento } from '@/lib/api-client'
 import { esAudio as esAudioArchivo } from '@/lib/audio-nota-voz'
import { esDocumento as esDocumentoArchivo } from '@/lib/adjuntos'
import { adjuntosDeRespuesta, moverAdjunto } from '@/lib/adjuntos-respuesta'
import Notas from './Notas'
import ConsumoIA from './ConsumoIA'
import CarruselModal from './CarruselModal'
import PedidoManual from './PedidoManual'
import VerPedido from './VerPedido'
import EnviarHojaOculta from './EnviarHojaOculta'
import { textoNotaPedido, prefillDeFoto } from '@/lib/pedido-manual'
import { parseDate } from '@/lib/utils'
import { moverItem } from '@/lib/orden-lista'
import { etiquetaTelefono } from '@/lib/cliente-sin-telefono'
import { etiquetaVencePauta } from '@/lib/bandeja'
import { GRUPOS_RESPUESTA, TODAS, indicesVisibles, conteoPorGrupo, vecinaVisible, normalizarGrupo } from '@/lib/grupos-respuestas'

// La preferencia del botón elegido es del navegador de cada vendedor: si el
// almacenamiento no está (modo privado), simplemente arranca en "Todas".
const LLAVE_GRUPO = 'respuestas-grupo'
const leerGrupoGuardado = () => { try { return localStorage.getItem(LLAVE_GRUPO) || TODAS } catch { return TODAS } }
const guardarGrupo = (g) => { try { localStorage.setItem(LLAVE_GRUPO, g) } catch { /* sin almacenamiento */ } }

// ¿El botón elegido no tiene ninguna respuesta? (para decirlo en vez de mostrar nada)
const visibles_vacio = (replies, filtro, q) => (Array.isArray(replies) && replies.length > 0) && indicesVisibles(replies, filtro, q).length === 0

// Elegir el grupo de UNA respuesta (al crearla o editarla).
function GrupoSelector({ grupo, onChange }) {
  const opciones = [{ id: '', emoji: '', nombre: 'Sin grupo' }, ...GRUPOS_RESPUESTA]
  return (
    <div style={{ display:'flex', gap:3, flexWrap:'wrap', marginTop:6 }}>
      {opciones.map(o => {
        const on = normalizarGrupo(grupo) === o.id
        return (
          <button key={o.id || 'sin'} type="button" onClick={() => onChange(o.id)}
            style={{ padding:'3px 8px', borderRadius:12, fontSize:11, fontWeight:700, cursor:'pointer', fontFamily:'inherit',
              background: on ? 'rgba(37,211,102,.15)' : 'transparent',
              border: `1px solid ${on ? 'rgba(37,211,102,.5)' : '#1e2d3d'}`,
              color: on ? '#25d366' : '#7c8ba1' }}>
            {o.emoji ? `${o.emoji} ` : ''}{o.nombre}
          </button>
        )
      })}
    </div>
  )
}

const MAX_IMGS  = 10

// Los adjuntos de un reply EN ORDEN, con su tipo. La lógica —incluido el respaldo
// para las respuestas viejas, que solo tienen imageUrl1..10— vive en
// lib/adjuntos-respuesta.js, probada aparte.
function getImgUrls(reply) {
  return adjuntosDeRespuesta(reply)
}

/**
 * Adjuntos ordenados → lo que se manda a guardar.
 *
 * Se mandan las TRES formas a propósito:
 *  · `adjuntos`     — la lista ordenada, la verdad nueva.
 *  · `imageUrl1..N` — el formato viejo que espera la ruta de guardado.
 *  · (el backend además escribe `imagenes`, que es lo que lee IND.)
 *
 * ⚠️ En `imageUrlN` entran SOLO las fotos. Ni audios ni documentos: el otro
 * inbox lee esa lista y los mandaria como fotos, y Meta los rechazaria.
 *
 * ☠️ El filtro dice `=== 'imagen'`, NO `!== 'audio'`. Con la negacion, cada tipo
 * nuevo se cuela solo — asi fue como el documento estuvo a punto de terminar en
 * la lista de fotos. Una lista blanca es lo correcto ACA justamente porque el
 * destino es una columna que solo admite fotos.
 */
function urlsToReply(adjuntos) {
  const lista = Array.isArray(adjuntos) ? adjuntos : []
  const obj = { adjuntos: lista }
  const fotos = lista.filter(a => a?.tipo === 'imagen').map(a => a?.url || '')
  for (let i = 0; i < MAX_IMGS; i++) {
    obj[i === 0 ? 'imageUrl' : `imageUrl${i + 1}`] = fotos[i] || ''
  }
  return obj
}

async function toJpeg(file) {
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight
      canvas.getContext('2d').drawImage(img, 0, 0)
      URL.revokeObjectURL(url)
      canvas.toBlob(blob => resolve(new File([blob], 'imagen.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.92)
    }
    img.src = url
  })
}

// Sube un archivo a NUESTRO bucket (Supabase Storage) y devuelve la url pública.
// Antes iba a imgbb: un tercero que, cuando le fallaba a los servidores de Meta,
// tumbaba el envío de fotos. Ahora la url es nuestra y estable.
async function subirFoto(file) {
  const converted = await toJpeg(file)
  const fd = new FormData()
  fd.append('file', converted, converted.name || 'imagen.jpg')
  const res  = await fetch('/api/upload-foto', { method: 'POST', body: fd })
  const data = await res.json()
  if (!data.url) throw new Error(data.error || 'No se pudo subir la foto')
  return data.url
}

const uploadImg = async (file, setUrl, setPrev, setLoading) => {
  setLoading(true)
  try {
    const url = await subirFoto(file)
    setUrl(url); setPrev(url)
  } catch (e) {
    console.error('[RightPanel] subirFoto:', e)
  } finally { setLoading(false) }
}

// Las flechitas de mover. Chicas a proposito: comparten los 44px de la
// miniatura y no pueden competir con ella.
const FLECHA = { flex:1, height:13, padding:0, background:'transparent', border:'1px solid #2a3f55', borderRadius:3, color:'#94a3b8', fontSize:11, lineHeight:1, cursor:'pointer', fontFamily:'inherit', display:'flex', alignItems:'center', justifyContent:'center' }

// ── MultiImgEditor — editor de hasta 10 adjuntos (fotos Y audios) ─────────────
//
// ⚠️ EL ORDEN ES DEL VENDEDOR, y es la regla que pidió Rodrigo:
//
//     "debe respetar el orden en el que cargué los adjuntos"
//
// WhatsApp entrega cada adjunto como un mensaje aparte, así que el orden en que
// se cargan acá es el orden en que el cliente los ve: texto que presenta, foto
// que muestra, voz que cierra. Por eso cada adjunto nuevo se AGREGA AL FINAL y
// nunca se reordena por tipo.
//
// Trabaja con `[{tipo,url}]` y no con una lista de urls: dos listas separadas
// —fotos por un lado, audios por otro— no pueden expresar "foto, audio, foto".
function MultiImgEditor({ urls, onChange }) {
  const [uploading, setUploading] = useState({})
  const refs = Array.from({ length: MAX_IMGS }, () => useRef(null))

  const handleFile = async (e, idx) => {
    const f = e.target.files[0]; if (!f) return
    setUploading(p => ({ ...p, [idx]: true }))
    try {
      // El audio se convierte a OGG/Opus ACÁ, una sola vez. A partir de entonces
      // usar la respuesta solo manda el link: ni codificador ni espera.
      const esAud = esAudioArchivo(f)
      // Un documento es todo lo que no es foto, video ni audio — misma regla que
      // en el chat (lib/adjuntos.js). Se decide DESPUES del audio, porque los
      // audios generados llegan marcados como video.
      const esDoc = !esAud && esDocumentoArchivo(f)

      let url = ''
      let nombreDoc = ''
      if (esAud) {
        url = await subirAudioNota(f).catch(e => { console.error('[RightPanel] subirAudio:', e); return '' })
      } else if (esDoc) {
        const sub = await subirDocumento(f).catch(e => { console.error('[RightPanel] subirDocumento:', e); return null })
        url = sub?.url || ''
        // El nombre viaja con el adjunto: es lo que va a ver el cliente en su
        // WhatsApp cada vez que se use esta respuesta.
        nombreDoc = sub?.nombre || ''
      } else {
        url = await subirFoto(f).catch(e => { console.error('[RightPanel] subirFoto:', e); return '' })
      }
      if (url) {
        // ⚠️ SE ACTUALIZA CON FUNCIÓN, NO CON `urls` A SECAS.
        //
        // `urls` es el valor del render en que se hizo clic, y subir tarda: una
        // foto un segundo, un audio más porque además se convierte. Si mientras
        // sube una se agrega otra, la segunda partiría de la lista VIEJA y al
        // terminar pisaría a la primera — se pierde un adjunto sin ningún error,
        // y quien lo armó solo nota que "faltaba uno".
        //
        // Con el updater se parte siempre del estado de verdad. Es el mismo
        // rastrillo que ya está documentado en `agregarAdjuntos` de App.jsx.
        onChange(prev => {
          const base = Array.isArray(prev) ? prev : []
          const next = [...base]
          next[idx] = esAud
            ? { tipo: 'audio', url }
            : esDoc
            ? { tipo: 'documento', url, nombre: nombreDoc }
            : { tipo: 'imagen', url }
          return next.filter(Boolean) // compactar — quitar huecos, conservar orden
        })
      }
    } finally {
      setUploading(p => ({ ...p, [idx]: false }))
      if (refs[idx].current) refs[idx].current.value = ''
    }
  }

  // También con updater: quitar uno mientras otro está subiendo repondría el que
  // ya se había ido, o borraría el recién llegado.
  const removeImg = (idx) => onChange(prev => (Array.isArray(prev) ? prev : []).filter((_, i) => i !== idx))

  // Mover de lugar. Con updater por el MISMO motivo que los otros dos: `urls` es
  // el valor del render en que se hizo clic, y si mientras tanto termino de subir
  // otro adjunto, mover partiendo de la lista vieja lo borraria sin dar ningun
  // error. La guardia de rango vive en `moverAdjunto`, probada aparte.
  const mover = (idx, delta) => onChange(prev => moverAdjunto(prev, idx, delta))

  // Adjuntos existentes + 1 slot vacío (si hay espacio)
  const slots = urls.length < MAX_IMGS ? [...urls, null] : urls

  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:4, marginTop:4 }}>
      {slots.map((url, idx) => (
        <div key={idx} style={{ width:44 }}>
        <div style={{ position:'relative', width:44, height:44 }}>
          {url ? (
            <>
              {url.tipo === 'audio' ? (
                // El audio no tiene miniatura. El número dice su lugar en la fila:
                // sin él no se sabe si la voz sale antes o después de las fotos.
                <div title={`Nota de voz — sale en el lugar ${idx + 1}`}
                  style={{ width:44, height:44, borderRadius:6, background:'#132437', border:'1px solid #1e3a52', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:1 }}>
                  <span style={{ fontSize:15 }}>🎤</span>
                  <span style={{ fontSize:11, color:'#7c8ba1' }}>{idx + 1}º</span>
                </div>
              ) : url.tipo === 'documento' ? (
                // Tampoco tiene miniatura. El title lleva el nombre real del
                // archivo, que es lo que recibe el cliente.
                <div title={`${url.nombre || 'Documento'} — sale en el lugar ${idx + 1}`}
                  style={{ width:44, height:44, borderRadius:6, background:'#132437', border:'1px solid #1e3a52', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:1 }}>
                  <span style={{ fontSize:15 }}>📄</span>
                  <span style={{ fontSize:11, color:'#7c8ba1' }}>{idx + 1}º</span>
                </div>
              ) : (
              <>
              <img src={url.url} title={`Foto — sale en el lugar ${idx + 1}`} style={{ width:44, height:44, borderRadius:6, objectFit:'cover', display:'block' }} alt=""
                onError={e => e.currentTarget.style.display='none'} />
              {/* El puesto, tambien en la foto. El audio y el documento ya lo
                  mostraban porque no tienen miniatura; desde que se puede
                  reordenar hace falta en las tres: no se puede ordenar lo que
                  no se sabe en que lugar esta. */}
              <span style={{ position:'absolute', bottom:0, left:0, padding:'0 3px', borderRadius:'0 6px 0 6px', background:'rgba(0,0,0,.6)', color:'#e2e8f0', fontSize:11, lineHeight:'11px', pointerEvents:'none' }}>{idx + 1}º</span>
              </>
              )}
              {uploading[idx] && (
                <div style={{ position:'absolute', inset:0, background:'rgba(0,0,0,.55)', borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, color:'#e2e8f0' }}>↑</div>
              )}
              <button onClick={() => removeImg(idx)}
                style={{ position:'absolute', top:-4, right:-4, width:14, height:14, borderRadius:'50%', background:'#f87171', border:'none', color:'#fff', fontSize:11, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', lineHeight:1 }}>✕</button>
            </>
          ) : (
            <>
              <button onClick={() => refs[idx].current?.click()}
                style={{ width:44, height:44, border:'1px dashed #2a3f55', borderRadius:6, background:'transparent', cursor:'pointer', color:'#7c8ba1', fontSize:18, display:'flex', alignItems:'center', justifyContent:'center', fontFamily:'inherit' }}>
                {uploading[idx] ? '↑' : '+'}
              </button>
              {/* Sin `accept`: desde que caben documentos no hay tipo prohibido, y una
                  lista aca los esconderia en el dialogo del sistema. */}
              <input ref={refs[idx]} type="file" style={{ display:'none' }} onChange={e => handleFile(e, idx)} />
            </>
          )}
        </div>
        {/* Mover de lugar. Hasta ahora el orden solo se podia FIJAR al cargar:
            para corregirlo habia que borrar el adjunto y volver a subirlo.
            Con uno solo no hay nada que mover, y el slot vacio del "+" tampoco.
            El hueco de la punta se deja vacio para que las flechas de todas las
            miniaturas queden a la misma altura. */}
        {url && urls.length > 1 && (
          <div style={{ display:'flex', gap:2, marginTop:2 }}>
            {idx > 0
              ? <button aria-label="Mover un lugar antes" onClick={() => mover(idx, -1)} title="Mover un lugar antes" style={FLECHA}>◀</button>
              : <span style={{ flex:1 }} />}
            {idx < urls.length - 1
              ? <button aria-label="Mover un lugar despues" onClick={() => mover(idx, +1)} title="Mover un lugar despues" style={FLECHA}>▶</button>
              : <span style={{ flex:1 }} />}
          </div>
        )}
        </div>
      ))}
      {urls.length > 0 && (
        <div style={{ width:'100%', fontSize:11, color:'#7c8ba1', marginTop:2 }}>{urls.length}/{MAX_IMGS} adjuntos · salen en este orden{urls.length > 1 ? ' · ◀ ▶ para mover' : ''}</div>
      )}
    </div>
  )
}

// ── 🛍️ Productos del carrusel de una respuesta rápida (lib/carrusel.js) ──
// Productos O botones, nunca los dos: Meta no deja botones en un carrusel.
function CarruselEditor({ productos, hayBotones, onElegir, onQuitar }) {
  if (hayBotones) {
    return <p style={{ fontSize:11, color:'#7c8ba1', margin:'6px 0 0' }}>🛍️ Para mandar un carrusel de productos, quita primero los botones.</p>
  }
  return (
    <div style={{ marginTop:6 }}>
      <p style={{ fontSize:11, color:'#25d366', margin:'0 0 3px', fontWeight:600 }}>🛍️ Carrusel de productos (opcional · 2 a 10 · el texto va encima)</p>
      {productos.length > 0 && (
        <div style={{ display:'flex', gap:4, overflowX:'auto', marginBottom:4 }}>
          {productos.map(p => (
            <img key={p.retailerId} src={p.foto} alt="" title={p.nombre} style={{ width:38, height:38, objectFit:'cover', borderRadius:6, border:'1px solid #1e2d3d', flexShrink:0 }} />
          ))}
        </div>
      )}
      <div style={{ display:'flex', gap:4 }}>
        <button type="button" onClick={onElegir} style={{ flex:1, padding:'5px', background:'rgba(37,211,102,.08)', border:'1px solid rgba(37,211,102,.3)', color:'#25d366', borderRadius:6, fontSize:11, cursor:'pointer', fontFamily:'inherit' }}>
          {productos.length ? `🛍️ Cambiar productos (${productos.length})` : '🛍️ Elegir productos'}
        </button>
        {productos.length > 0 && <button type="button" onClick={onQuitar} style={{ padding:'5px 8px', background:'transparent', border:'1px solid #2a3f55', color:'#94a3b8', borderRadius:6, fontSize:11, cursor:'pointer', fontFamily:'inherit' }}>quitar</button>}
      </div>
    </div>
  )
}

// ── Editor de 3 botones interactivos para una respuesta rápida ──
function BotonesEditor({ botones, onChange }) {
  const set = (i, v) => onChange([0, 1, 2].map(j => j === i ? v : (botones[j] || '')))
  return (
    <div style={{ marginTop:6 }}>
      <p style={{ fontSize:11, color:'#f59e0b', margin:'0 0 3px', fontWeight:600 }}>🔘 Botones (opcional · máx 3 · 20 car.)</p>
      {[0, 1, 2].map(i => (
        <input key={i} value={botones[i] || ''} onChange={e => set(i, e.target.value)} maxLength={20}
          placeholder={`Botón ${i + 1}`}
          style={{ width:'100%', marginBottom:4, background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:6, padding:'5px 8px', color:'#e2e8f0', fontSize:12, outline:'none', fontFamily:'inherit' }}
          onFocus={e => e.target.style.borderColor = '#f59e0b'} onBlur={e => e.target.style.borderColor = '#1e2d3d'} />
      ))}
    </div>
  )
}

// ── Tarjeta de un pedido del historial (MANDARINACRM) ────────────
function PedidoCard({ p, onVer, onEnviar, envio, puedeEnviar }) {
  const est       = String(p.estado || '').toUpperCase()
  const pago      = String(p.estadoPago || '').toUpperCase()
  const entregado = /ENTREG/.test(est)
  const pagado    = /PAG/.test(pago)
  const estColor  = entregado ? '#10b981' : '#f59e0b'
  const items     = p.items || []
  return (
    <div style={{ padding:'7px 9px', background:'#0d1828', border:'1px solid #162030', borderRadius:8 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:6 }}>
        <span style={{ fontSize:12, fontWeight:800, color:'#e2e8f0' }}>
          <span style={{ color: estColor }}>{entregado ? '●' : '○'}</span> {p.id || 'Pedido'}
        </span>
        <span style={{ fontSize:11, color:'#94a3b8', flexShrink:0 }}>
          {p.fecha} · <strong style={{ color:'#10b981' }}>${Number(p.total || 0).toFixed(2)}</strong>
        </span>
      </div>
      {items.slice(0, 4).map((it, i) => (
        <div key={i} style={{ fontSize:12, color:'#cbd5e1', marginTop:2, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
          • {it.producto}{it.talla ? ` · ${it.talla}` : ''}{it.color ? ` · ${it.color}` : ''}{it.cantidad > 1 ? ` ×${it.cantidad}` : ''}
        </div>
      ))}
      {items.length > 4 && (
        <div style={{ fontSize:11, color:'#7c8ba1', marginTop:2 }}>+{items.length - 4} ítem{items.length - 4 === 1 ? '' : 's'} más…</div>
      )}
      <div style={{ display:'flex', alignItems:'center', gap:5, marginTop:5, flexWrap:'wrap' }}>
        <span style={{ fontSize:11, fontWeight:800, color:estColor, background:`${estColor}1e`, border:`1px solid ${estColor}44`, borderRadius:5, padding:'1px 6px' }}>{p.estado || '—'}</span>
        <span style={{ fontSize:11, fontWeight:800, color: pagado ? '#10b981' : '#f87171', background: pagado ? 'rgba(16,185,129,.12)' : 'rgba(248,113,113,.12)', border:`1px solid ${pagado ? 'rgba(16,185,129,.35)' : 'rgba(248,113,113,.35)'}`, borderRadius:5, padding:'1px 6px' }}>{p.estadoPago || 'PENDIENTE'}</span>
        {/* "Ver" abre el pedido DENTRO del panel, no en una pestaña nueva: eso
            te sacaba del chat justo cuando estás atendiendo. Se necesita el
            número de pedido, que es con lo que se arma la url (ver
            `urlVerPedido`); sin número no hay a dónde ir y no se pinta. */}
        {/* 📤 Enviar: la hoja al cliente SIN abrir el pedido (EnviarHojaOculta). */}
        {p.id && onEnviar && (
          <button onClick={() => onEnviar(p.id)} disabled={!puedeEnviar || envio?.estado === 'enviando'}
            title={puedeEnviar ? 'Enviar la foto del pedido al cliente' : 'Ventana cerrada o ya hay un envío en curso'}
            style={{ marginLeft:'auto', background: puedeEnviar ? 'rgba(37,211,102,.12)' : 'transparent', border:`1px solid ${puedeEnviar ? 'rgba(37,211,102,.4)' : '#1e2d3d'}`, borderRadius:5, padding:'1px 7px', fontSize:11, fontWeight:700, color: puedeEnviar ? '#25d366' : '#7c8ba1', cursor: puedeEnviar ? 'pointer' : 'default', fontFamily:'inherit' }}>
            {envio?.estado === 'enviando' ? '⏳ Enviando…' : '📤 Enviar'}
          </button>
        )}
        {p.id && onVer && (
          <button onClick={() => onVer(p.id)} title="Ver el pedido acá mismo"
            style={{ marginLeft: onEnviar ? 0 : 'auto', background:'transparent', border:'none', padding:0, fontSize:11, fontWeight:700, color:'#60a5fa', cursor:'pointer', fontFamily:'inherit' }}>
            Ver →
          </button>
        )}
      </div>
      {envio?.estado === 'ok' && (
        <div style={{ fontSize:11, color:'#25d366', fontWeight:700, marginTop:4 }}>✅ Hoja enviada al chat.</div>
      )}
      {envio?.estado === 'error' && (
        <div style={{ fontSize:11, color:'#f87171', fontWeight:700, marginTop:4 }}>❌ NO se envió: {envio.msg}. El cliente no la recibió.</div>
      )}
      {envio?.estado === 'duda' && (
        <div style={{ fontSize:11, color:'#fbbf24', fontWeight:700, marginTop:4 }}>⚠️ La foto {envio.msg}.</div>
      )}
    </div>
  )
}

// ── Tarjeta de producto del catálogo (pestaña TIENDA) ────────────
function ProductCard({ p, sending, windowOpen, onSendFoto, onSendInfo }) {
  return (
    <div style={{ background:'rgba(255,255,255,.02)', border:'1px solid #111c2a', borderRadius:9, overflow:'hidden', display:'flex', flexDirection:'column' }}>
      <div style={{ position:'relative', width:'100%', aspectRatio:'1 / 1', background:'#0d1828' }}>
        <img src={p.image} alt={p.title} loading="lazy"
          style={{ width:'100%', height:'100%', objectFit:'cover', display:'block' }}
          onError={e => { e.currentTarget.style.opacity = 0 }} />
        <span style={{ position:'absolute', top:5, right:5, background:'rgba(16,185,129,.94)', color:'#04120c', fontSize:11, fontWeight:800, padding:'1px 7px', borderRadius:6 }}>
          ${p.price}
        </span>
      </div>
      <div style={{ padding:'6px 7px', display:'flex', flexDirection:'column', gap:4, flex:1 }}>
        <span style={{ fontSize:12, color:'#cbd5e1', fontWeight:600, lineHeight:1.25, overflow:'hidden', display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', minHeight:28 }}>
          {p.title}
        </span>
        {p.fuente === 'sucursal' ? (
          <span style={{ fontSize:11, color:'#7c8ba1' }}>
            {[p.talla, p.color].filter(Boolean).join(' · ')}{(p.talla || p.color) ? ' · ' : ''}
            <span style={{ color: p.stock > 0 ? '#10b981' : '#f87171', fontWeight:700 }}>{p.stock > 0 ? `${p.stock} en stock` : 'sin stock'}</span>
          </span>
        ) : p.variants?.length > 0 ? (
          <span style={{ fontSize:11, color:'#7c8ba1' }}>{p.variants.length} variante{p.variants.length === 1 ? '' : 's'}</span>
        ) : null}
        <div style={{ display:'flex', gap:3, marginTop:'auto' }}>
          <button onClick={() => onSendFoto(p)} disabled={sending || !windowOpen}
            title={windowOpen ? 'Enviar solo la foto' : 'Ventana cerrada'}
            style={{ flex:1, padding:'5px', background: windowOpen ? 'rgba(37,211,102,.12)' : 'rgba(255,255,255,.03)', border:`1px solid ${windowOpen ? 'rgba(37,211,102,.3)' : '#1e2d3d'}`, color: windowOpen ? '#25d366' : '#7c8ba1', borderRadius:6, fontSize:11, fontWeight:700, cursor: windowOpen && !sending ? 'pointer' : 'default', fontFamily:'inherit' }}>
            {sending === 'foto' ? '⏳' : '📤 Foto'}
          </button>
          <button onClick={() => onSendInfo(p)} disabled={sending || !windowOpen}
            title={windowOpen ? 'Enviar foto + título y precio' : 'Ventana cerrada'}
            style={{ padding:'5px 8px', background:'rgba(255,255,255,.03)', border:'1px solid #1e2d3d', color: windowOpen ? '#94a3b8' : '#7c8ba1', borderRadius:6, fontSize:11, fontWeight:700, cursor: windowOpen && !sending ? 'pointer' : 'default', fontFamily:'inherit' }}>
            {sending === 'info' ? '⏳' : 'ℹ️'}
          </button>
        </div>
      </div>
    </div>
  )
}

const TABS = [
  { id: 'respuestas', icon: '⚡', label: 'Respuestas' },
  { id: 'ventas',     icon: '📦', label: 'Ventas' },
  { id: 'tienda',     icon: '🛍️', label: 'Tienda' },
]
// Etiqueta del catálogo online en el selector de la pestaña Tienda (este inbox = Mandarina).
const CATALOGO_LABEL = 'Mandarina'

// pestanas: qué pestañas mostrar y en qué orden. Por defecto las tres de siempre
// (WhatsApp), así App.jsx sigue igual sin tocar una línea. SOCIAL pasa un subconjunto:
// nunca 'ventas' (escribiría contactos basura con el sender_id como si fuera teléfono),
// y en un hilo de COMENTARIO tampoco 'tienda' (es público).
// ⏱ Contador de la ventana de 24 h en su PROPIO componente (21-nov-2026): antes su
// setInterval de 1 s vivía en RightPanel y redibujaba el panel entero (respuestas,
// tienda) cada segundo, x2 porque hay dos paneles montados. Ahora solo se redibuja esto.
function ContadorVentana({ activeConv }) {
  const [countdown, setCountdown] = useState('')
  useEffect(() => {
    if (!activeConv) return
    const lastIncoming = [...activeConv.msgs].reverse().find(m => m.direccion === 'ENTRANTE')
    if (!lastIncoming) { setCountdown(''); return }
    const tick = () => {
      const diff = parseDate(lastIncoming.timestamp).getTime() + 24 * 60 * 60 * 1000 - Date.now()
      if (diff <= 0) { setCountdown('00:00:00'); return }
      const h = Math.floor(diff / 3600000)
      const m = Math.floor((diff % 3600000) / 60000)
      const s = Math.floor((diff % 60000) / 1000)
      setCountdown(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`)
    }
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [activeConv])
  if (!countdown) return null
  const urgente = parseInt(countdown.split(':')[0]) === 0 && parseInt(countdown.split(':')[1]) < 30
  return (
    <span style={{ fontFamily:'monospace', fontSize:12, fontWeight:800, color: urgente ? '#f87171' : '#25d366', animation: urgente ? 'blink 1s infinite' : 'none' }}>
      ⏱ {countdown}
    </span>
  )
}

export default function RightPanel({ activeConv, onQuickReply, onSendText, onSendImage, onSendProducto, contactInfo, onUpdateContact, windowOpen, ventanaPautaHasta = null, prefillPedido = null, fotoPedido = null, onPedidoManual, onVerPedido, onEnviarHojaPedido, onEnviandoHoja, pestanas = ['respuestas', 'ventas', 'tienda'], ventasArriba = null, ventasBloqueadas = false, onPedidoCreado, pestanaInicial = null }) {
  // `pestanaInicial`: el cajón del celular en redes abre directo en 📦 Ventas.
  const [tab, setTab]           = useState(pestanaInicial || pestanas[0] || 'respuestas')
  // El panel NO se desmonta al cambiar de conversación (SOCIAL reutiliza la misma
  // instancia entre chats): si `tab` quedó en una pestaña que la conversación nueva
  // ya no permite (p.ej. veníamos de un DM en 'tienda' y se abrió un COMENTARIO),
  // se cae a la primera permitida. En App.jsx esto nunca dispara porque ahí
  // `pestanas` siempre trae las tres.
  const tabActiva = pestanas.includes(tab) ? tab : (pestanas[0] || 'respuestas')
  const [replies,       setReplies]       = useState([])
  const [repliesLoaded, setRepliesLoaded] = useState(false)
  const [arrastrando, setArrastrando] = useState(null)   // índice que se está arrastrando
  const [errorOrden, setErrorOrden]   = useState('')     // aviso si el guardado falla
  // Ids de respuestas cuya ALTA todavía no fue confirmada por el servidor (el POST
  // de addReply sigue en vuelo). Mientras un id esté aquí no se deja editar ni
  // reordenar esa fila: ver el comentario en addReply para la carrera que evita.
  const [savingIds, setSavingIds] = useState(() => new Set())
  const [nuevaOpen,     setNuevaOpen]     = useState(false)
  // Se guarda el ID de la respuesta en edición, NO su índice: con flechas y
  // arrastre el índice de la fila puede cambiar mientras el formulario de edición
  // sigue abierto (otra fila se mueve y cruza esa posición). Si se guardara por
  // índice, `saveEdit` podría escribir el texto sobre OTRA respuesta.
  const [editingId,      setEditingId]     = useState(null)
  const [editText,      setEditText]      = useState('')
  const [editImgUrls,   setEditImgUrls]   = useState([])
  const [newText,       setNewText]       = useState('')
  const [newImgUrls,    setNewImgUrls]    = useState([])
  const [editBotones,   setEditBotones]   = useState(['', '', ''])
  const [newBotones,    setNewBotones]    = useState(['', '', ''])
  // 🛍️ Productos del carrusel de la respuesta que se edita / de la nueva, y para cuál
  // está abierto el buscador ('edit' | 'new' | null).
  const [editCarrusel,  setEditCarrusel]  = useState([])
  const [newCarrusel,   setNewCarrusel]   = useState([])
  const [eligiendo,     setEligiendo]     = useState(null)
  // 📋🛍️📐 Botón de grupo activo y grupo de la respuesta que se edita / crea.
  const [grupoFiltro,   setGrupoFiltroEstado] = useState(TODAS)
  useEffect(() => { setGrupoFiltroEstado(leerGrupoGuardado()) }, [])
  const [editGrupo,     setEditGrupo]     = useState('')
  // 🔎 Buscador de respuestas (no se guarda: al volver arranca vacío).
  const [buscarResp,    setBuscarResp]    = useState('')
  const [newGrupo,      setNewGrupo]      = useState('')
  // 🔎 Con algo escrito, la búsqueda es en TODAS las respuestas, sin importar el botón
  // de grupo elegido (pedido de Rodrigo, 22-nov-2026). Tocar un botón borra la búsqueda.
  const grupoVisto = buscarResp.trim() ? TODAS : grupoFiltro
  const setGrupoFiltro = (g) => {
    setGrupoFiltroEstado(g); guardarGrupo(g)
    // La respuesta nueva nace en el grupo que estás mirando.
    setNewGrupo(normalizarGrupo(g))
  }
  // Respuestas rápidas EN VUELO: { [idx]: '⏳' | '3/5' }. Es un mapa y no un solo
  // índice a propósito — antes el panel esperaba a que terminara una para dejar
  // mandar otra, y con 5 fotos eso eran 40 segundos de brazos cruzados.
  const [sending,       setSending]       = useState({})
  // El candado del botón, que se cierra en el MISMO clic (ver handleSendQuick).
  // Va acá arriba con los demás hooks: después de un `return` condicional,
  // React se rompe al cambiar de chat.
  const enVueloRef    = useRef(new Set())
  const [editAlias,     setEditAlias]     = useState(false)
  const [aliasInput,    setAliasInput]    = useState('')

  // ── Notas del vendedor ───────────────────────────────────────
  // El componente <Notas/> se maneja solo (lee y escribe su propia tabla). Este
  // contador es la única señal que necesita de afuera: CREAR PEDIDO deja el link
  // del pedido como nota y lo sube para que la lista se repinte.
  const [notasRefrescar, setNotasRefrescar] = useState(0)

  // ── Resultado del último pedido creado ───────────────────────
  // Lo llena el PEDIDO MANUAL desde su `onCreado` y es lo que pinta el aviso
  // "✅ Pedido creado" más abajo. Se limpia al cambiar de contacto.
  const [pedidoRes,     setPedidoRes]     = useState(null)

  // ── LINK PAGO: genera el link dLocal y deja el mensaje completo en la nota ──
  // NO se manda nada al chat desde acá — el vendedor copia la nota y decide
  // cuándo y cómo mandarlo. `/api/linkpago` ya deja el texto COMPLETO (no un
  // resumen) como nota neutral — con el botón de copiar de <Notas/> — así que
  // acá no se guarda ningún resultado: el panel se limpia solo después de
  // generar, listo para otro monto en el mismo cliente. La nota es también el
  // diagnóstico: si nunca aparece una verde después, dLocal no está avisando
  // el pago (ver app/api/pago-dlocal/route.js).
  const [montoLink,     setMontoLink]     = useState('')
  const [generandoLink, setGenerandoLink] = useState(false)
  const [linkPagoError, setLinkPagoError] = useState('')
  // 📤 El último link generado, con su texto, para mandarlo al chat con un clic
  // (pedido de Rodrigo, 14-nov-2026: "hoy estoy dando clic en copiar y luego lo
  // pego"). Sigue quedando la nota; esto solo ahorra el copiar y pegar.
  // estado: '' | 'enviando' | 'enviado' | 'error'.
  const [linkListo, setLinkListo] = useState(null)
  // 🔎 CONSULTAR (16-nov-2026): Payphone NO avisa cuando pagan, así que se le
  // pregunta a mano. `consulta` = { telefono, cargando, links, error }.
  const [consulta, setConsulta] = useState(null)
  // Con quién se cobra: 'dlocal' | 'payphone'. SIEMPRE arranca en Payphone
  // (pedido de Rodrigo, 10-nov-2026: comisión ≈ 5,75 % contra ≈ 8,9 % de
  // dLocal). dLocal se puede elegir para un link puntual, pero no se recuerda:
  // al cambiar de chat vuelve a Payphone (ver el useEffect del monto).
  const [proveedorLink, setProveedorLink] = useState('payphone')
  const elegirProveedor = (p) => setProveedorLink(p)

  // ── PEDIDO MANUAL: el formulario del CRM dentro de este panel ──
  const [manualAbierto, setManualAbierto] = useState(false)
  // 💳 LINK DE PAGO en vista propia (17-nov-2026): ocupa toda la pestaña, como el
  // pedido manual, para que la consulta a Payphone y la vista previa tengan espacio.
  const [linkAbierto, setLinkAbierto] = useState(false)
  useEffect(() => { setLinkAbierto(false) }, [activeConv?.telefono])
  // 🧾 Datos del formulario de WhatsApp para precargar el PEDIDO MANUAL (botón
  // "Crear pedido" de la burbuja, lib/formularios.js). `manualKey` remonta el
  // formulario en cada clic: su URL se congela al montar (ver ☠️ más abajo).
  const [prefillManual, setPrefillManual] = useState(null)
  const [manualKey, setManualKey] = useState(0)

  // ── VER PEDIDO: un pedido del CRM, de solo lectura, en este mismo panel ──
  // Guarda el NÚMERO del pedido que se está mirando (null = ninguno). El número
  // y no la url: la url se arma sola en `urlVerPedido`, contra el dominio del
  // CRM donde vale la sesión.
  //
  // ⚠️ Es un estado APARTE de `manualAbierto` y avisa por un camino APARTE
  // (`onVerPedido`, no `onPedidoManual`). Mezclarlos era lo fácil —los dos
  // ensanchan el panel— y habría metido esta vista en el guard que pregunta
  // "¿lo descartas?": acá no hay nada escrito que perder, así que preguntar
  // sería puro ruido cada vez que alguien cierra un pedido que solo estaba
  // mirando.
  const [verPedidoId, setVerPedidoId] = useState(null)

  // ── Historial de pedidos del cliente (desde MANDARINACRM) ────
  const [historial,   setHistorial]   = useState(null)  // null = cargando
  const [histError,   setHistError]   = useState(false)
  const histLoadedRef = useRef(null)
  // 📤 Enviar del historial: { id, estado:'enviando'|'ok'|'error', msg?, tel }.
  // Uno a la vez: dos iframes escondidos armando hojas a la vez es lento y confuso.
  const [hojaEnvio, setHojaEnvio] = useState(null)
  const enviarHojaDesdeHistorial = (id) => {
    if (hojaEnvio?.estado === 'enviando') return
    // El mismo «¿seguro?» que el botón de adentro del pedido: es una foto a un
    // cliente REAL y no se puede deshacer.
    if (!window.confirm(`¿Estás seguro que quieres enviar la foto del pedido ${id} al cliente?`)) return
    setHojaEnvio({ id, estado: 'enviando', tel: activeConv?.telefono })
  }

  // ── Catálogo TIENDA (Shopify) ────────────────────────────────
  const [fuente,        setFuente]        = useState('shopify') // 'shopify' | 'sucursal'
  const [prodCache,     setProdCache]     = useState({})        // { shopify:[...], sucursal:[...] }
  const [prodQuery,     setProdQuery]     = useState('')
  // Productos en vuelo: { [id]: 'foto' | 'info' }. Era un solo producto a la vez y
  // eso bloqueaba TODA la grilla mientras salía una foto: no se podía ni elegir el
  // siguiente. Ahora solo se bloquea la tarjeta que ya está enviando.
  const [prodSending,   setProdSending]   = useState({})
  const productos = prodCache[fuente] ?? null                  // null = cargando

  const loadHistorial = async (tel, idVenta) => {
    setHistorial(null); setHistError(false)
    try {
      const url = `/api/cliente-pedidos?telefono=${encodeURIComponent(tel)}${idVenta ? `&idVenta=${encodeURIComponent(idVenta)}` : ''}`
      const r = await fetch(url)
      if (!r.ok) throw new Error('http ' + r.status)
      const d = await r.json()
      if (histLoadedRef.current === tel) setHistorial(d)
    } catch {
      if (histLoadedRef.current === tel) setHistError(true)
    }
  }

  // ── Leer respuestas directamente desde Google Sheets ─────────
  // Nombrada aparte del useEffect porque reordenar() la vuelve a llamar cuando el
  // guardado del orden falla: el servidor escribe el orden fila por fila (no es
  // atómico), así que un fallo a mitad de camino deja la base con parte del orden
  // nuevo y parte del viejo. "Volver al orden anterior en memoria" ya no alcanza
  // porque ese orden anterior puede no ser lo que quedó guardado — hay que traer
  // la verdad desde el servidor.
  const cargarReplies = () => {
    fetchRepliesFromSheet().then(data => {
      setReplies(data || [])
      setRepliesLoaded(true)
    })
  }

  useEffect(() => {
    if (repliesLoaded) return
    cargarReplies()
  }, [repliesLoaded])

  // Limpiar el resultado del último CREAR PEDIDO al cambiar de contacto — si no,
  // el pedido del chat anterior sigue en pantalla. (Las notas las carga <Notas/>
  // por su cuenta cuando cambia el teléfono.)
  useEffect(() => {
    if (activeConv) setPedidoRes(null)
  }, [activeConv?.telefono])

  // Mismo motivo que arriba: el monto es del chat anterior, no de este.
  useEffect(() => {
    setMontoLink(''); setLinkPagoError(''); setProveedorLink('payphone'); setLinkListo(null); setConsulta(null)
  }, [activeConv?.telefono])

  async function consultarPagos() {
    if (!activeConv || consulta?.cargando) return
    const telefono = activeConv.telefono
    setConsulta({ telefono, cargando: true, links: [], error: '' })
    try {
      const links = await consultarPagosLink(telefono)
      setConsulta({ telefono, cargando: false, links, error: '' })
      if (links.some(l => l.estado === 'PAGADO')) setNotasRefrescar(n => n + 1)
    } catch (e) {
      setConsulta({ telefono, cargando: false, links: [], error: e.message })
    }
  }

  async function generarLink() {
    if (generandoLink || !activeConv) return
    setGenerandoLink(true); setLinkPagoError('')
    try {
      const d = await generarLinkPago(activeConv.telefono, Number(montoLink), proveedorLink)
      if (d?.texto) setLinkListo({ texto: d.texto, telefono: activeConv.telefono, estado: '' })
      // El texto completo ya quedó guardado como nota en el servidor (con su
      // propio botón de copiar) — acá solo se limpia el monto para dejar el
      // panel listo si toca generar otro, sin nada que reconstruir.
      setMontoLink('')
      setNotasRefrescar(n => n + 1)
    } catch (e) {
      setLinkPagoError(e.message)
    } finally {
      setGenerandoLink(false)
    }
  }

  // 📤 ENVIAR: el texto del link sale al chat por el mismo camino que un mensaje
  // escrito (fila por cliente, canal del chat). Solo si el link es de ESTE chat.
  async function enviarLinkListo() {
    if (!linkListo || !onSendText || linkListo.estado === 'enviando') return
    if (linkListo.telefono !== activeConv?.telefono) { setLinkListo(null); return }
    setLinkListo(l => ({ ...l, estado: 'enviando' }))
    const r = await Promise.resolve(onSendText(linkListo.texto)).catch(() => ({ ok: false }))
    setLinkListo(l => l && ({ ...l, estado: (!r || r.ok === false) ? 'error' : 'enviado' }))
  }

  // Avisarle al padre cuando se abre o se cierra el PEDIDO MANUAL: con eso
  // ensancha el panel y sabe que tiene que preguntar antes de cambiar de chat.
  useEffect(() => { onPedidoManual?.(manualAbierto) }, [manualAbierto, onPedidoManual])

  // Al desmontarse el panel, el formulario se va con él. Hay que avisarlo o el
  // padre seguiría creyendo que está abierto y preguntaría de gusto para siempre.
  const avisarRef = useRef(onPedidoManual)
  useEffect(() => { avisarRef.current = onPedidoManual }, [onPedidoManual])
  useEffect(() => () => { avisarRef.current?.(false) }, [])

  // ☠️ Al cambiar de conversación se cierra: dejarlo abierto mostraría el
  // formulario precargado con el cliente ANTERIOR, que es la peor forma de
  // equivocarse.
  //
  // NO BORRES ESTA LÍNEA aunque parezca que sobra. Desde que el formulario
  // sobrevive al cambio de pestaña, es tentador pensar que también debería
  // sobrevivir al cambio de chat. NO: `PedidoManual` congela su URL con un
  // `useState` de inicializador perezoso, que solo se vuelve a ejecutar si el
  // componente se MONTA de nuevo. Esta línea es lo único que fuerza ese
  // desmontaje. Sin ella, la URL conserva el teléfono del cliente anterior y el
  // siguiente pedido sale a nombre equivocado, sin ningún error a la vista.
  useEffect(() => { setManualAbierto(false); setPrefillManual(null) }, [activeConv?.telefono])

  // 🧾 "Crear pedido" desde la burbuja del formulario. Solo si es de ESTE chat y
  // reciente: el cajón del celular se monta DESPUÉS del clic (por eso no basta con
  // mirar cambios) y sin el tope de tiempo, cada vez que se abriera el cajón
  // volvería a abrir el formulario.
  useEffect(() => {
    const p = prefillPedido
    if (!p || p.telefono !== activeConv?.telefono || Date.now() - p.n > 8000) return
    setVerPedidoId(null)
    setTab('ventas')
    setPrefillManual(p.datos)
    setManualKey(p.n)
    setManualAbierto(true)
  }, [prefillPedido?.n])

  // 📌 Una foto del cliente elegida como PAGO / PRODUCTO (lib/pedido-manual.js).
  // Con el formulario abierto se SUMA por postMessage (no se pierde lo escrito);
  // cerrado, se abre con la foto en la URL. Mismo tope de 8 s y mismo teléfono
  // que el «Crear pedido» de arriba, por la misma razón (el cajón del celular
  // se monta después del clic).
  const [fotoManual, setFotoManual] = useState(null)
  const manualAbiertoRef = useRef(false)
  useEffect(() => { manualAbiertoRef.current = manualAbierto }, [manualAbierto])
  useEffect(() => {
    const f = fotoPedido
    if (!f || f.telefono !== activeConv?.telefono || Date.now() - f.n > 8000) return
    setVerPedidoId(null)
    setTab('ventas')
    if (manualAbiertoRef.current) { setFotoManual(f); return }
    setPrefillManual(prefillDeFoto(f.destino, f.url))
    setManualKey(f.n)
    setManualAbierto(true)
  }, [fotoPedido?.n])

  // Avisarle al padre cuando se abre o se cierra VER PEDIDO: con eso ensancha el
  // panel, que es lo ÚNICO que comparte con el formulario. NO toca el guard.
  useEffect(() => { onVerPedido?.(verPedidoId != null) }, [verPedidoId, onVerPedido])

  // Igual que con el formulario: si el panel se desmonta, el padre tiene que
  // enterarse o se queda con el panel ancho para siempre.
  const avisarVerRef = useRef(onVerPedido)
  useEffect(() => { avisarVerRef.current = onVerPedido }, [onVerPedido])
  useEffect(() => () => { avisarVerRef.current?.(false) }, [])

  // ☠️ Al cambiar de conversación se cierra, por el mismo motivo que el
  // formulario: `MarcoCRM` congela su url al MONTAR, y este desmontaje es lo
  // único que la vuelve a inicializar. Sin esto te quedarías mirando el pedido
  // del cliente anterior mientras la cabecera dice otro nombre.
  useEffect(() => { setVerPedidoId(null) }, [activeConv?.telefono])
  // ☠️ Cambiar de chat CANCELA el 📤 Enviar del historial: onEnviarHojaPedido manda
  // al chat ABIERTO, así que una hoja que termine de armarse después le llegaría
  // a OTRO cliente. Desmontar el iframe escondido mata el envío en vuelo.
  useEffect(() => { setHojaEnvio(null) }, [activeConv?.telefono])
  // Avisarle al chat (App) que hay una hoja saliendo, para la burbuja que titila.
  // Hay DOS paneles montados (escritorio y celular): cada uno avisa solo cuando
  // SU envío cambia, y solo apaga el aviso si él lo había prendido — si no, el
  // panel que no está enviando lo borraría al montarse.
  const avisoHojaRef = useRef(false)
  // El ✅ lo pone App al terminar el envío (y lo apaga cuando la foto ya se ve);
  // acá solo se avisa el arranque, el ❌ (p. ej. el CRM no respondió y la hoja
  // nunca llegó a App) y la cancelación por cambio de chat.
  useEffect(() => {
    const estado = hojaEnvio?.estado
    if (estado === 'enviando') { avisoHojaRef.current = true; onEnviandoHoja?.({ tel: hojaEnvio.tel, id: String(hojaEnvio.id), estado: 'enviando' }) }
    else if (avisoHojaRef.current) {
      avisoHojaRef.current = false
      if (estado === 'error') onEnviandoHoja?.({ tel: hojaEnvio.tel, id: String(hojaEnvio.id), estado: 'error', msg: hojaEnvio.msg })
      // 'duda' (no se confirmó a tiempo) ya la pintó App, igual que el ✅.
      else if (estado !== 'ok' && estado !== 'duda') onEnviandoHoja?.(null)
    }
  }, [hojaEnvio?.estado, hojaEnvio?.id])  // eslint-disable-line react-hooks/exhaustive-deps

  // Cargar historial de pedidos al cambiar de contacto (una sola vez por teléfono).
  // Solo tiene sentido si la pestaña Ventas está habilitada: en SOCIAL no lo está
  // (nunca se monta) y `activeConv.telefono` ahí es un `canal:sender_id` inventado,
  // no un teléfono real — pegarle al CRM con eso es una consulta inútil y, por el
  // cruce de últimos 9 dígitos que usa el CRM, un riesgo remoto de cruzar con un
  // cliente real que no tiene nada que ver.
  useEffect(() => {
    if (!activeConv || !pestanas.includes('ventas') || ventasBloqueadas) return
    if (histLoadedRef.current === activeConv.telefono) return
    histLoadedRef.current = activeConv.telefono
    loadHistorial(activeConv.telefono, contactInfo?.idVenta)
  }, [activeConv, contactInfo, pestanas, ventasBloqueadas])

  // Cargar el catálogo de la fuente activa la PRIMERA vez (perezoso, cacheado por fuente)
  useEffect(() => {
    if (tabActiva !== 'tienda' || prodCache[fuente]) return
    let cancel = false
    fetchProductos('', fuente).then(list => {
      if (!cancel) setProdCache(prev => ({ ...prev, [fuente]: list || [] }))
    })
    return () => { cancel = true }
  }, [tabActiva, fuente, prodCache])

  if (!activeConv) return null

  const lastMsg = activeConv?.last
  // windowOpen viene como prop desde App.jsx (calculado con último msg ENTRANTE)

  const startEdit = (idx) => {
    setEditingId(replies[idx].id); setEditText(replies[idx].text)
    setEditImgUrls(getImgUrls(replies[idx]))
    const b = replies[idx].botones || []
    setEditBotones([b[0] || '', b[1] || '', b[2] || ''])
    setEditCarrusel(Array.isArray(replies[idx].carrusel) ? replies[idx].carrusel : [])
    setEditGrupo(normalizarGrupo(replies[idx].grupo))
  }

  const saveEdit = async () => {
    if (!editText.trim()) return
    // Se busca la fila por ID en el momento de GUARDAR (no se reutiliza el índice
    // que tenía al ABRIR el formulario): entre medio pudo haberse reordenado la
    // lista con las flechas o el arrastre, y el índice de esta respuesta pudo
    // haber cambiado. Si la respuesta ya no está (alguien la borró mientras se
    // editaba) no se escribe nada y se avisa con el mismo mecanismo que el error
    // de orden.
    const actual = replies.find(r => r.id === editingId)
    if (!actual) {
      setEditingId(null); setEditText(''); setEditImgUrls([]); setEditBotones(['', '', '']); setEditCarrusel([])
      setErrorOrden('Esa respuesta ya no existe. No se guardó.')
      setTimeout(() => setErrorOrden(''), 4000)
      return
    }
    const botones = editBotones.map(s => s.trim()).filter(Boolean).slice(0, 3)
    // Con productos no hay botones (Meta no los deja en un carrusel).
    const updated = { ...actual, text: editText.trim(), ...urlsToReply(editImgUrls), botones: editCarrusel.length ? [] : botones, carrusel: editCarrusel, grupo: normalizarGrupo(editGrupo) }
    setReplies(prev => prev.map(r => r.id === editingId ? updated : r))
    setEditingId(null); setEditText(''); setEditImgUrls([]); setEditBotones(['', '', '']); setEditCarrusel([])
    await writeReply('actualizar', updated)
  }

  const deleteReply = async (idx) => {
    const reply = replies[idx]
    // Borrar no se deshace, y en el celular el 🗑 queda a un dedo de "Enviar".
    const vista = String(reply?.text || '').trim().slice(0, 60) || 'esta respuesta (solo adjuntos)'
    if (!window.confirm(`¿Borrar la respuesta rápida?\n\n«${vista}»\n\nNo se puede deshacer.`)) return
    setReplies(prev => prev.filter((_, i) => i !== idx))
    await writeReply('eliminar', reply)
  }

  // Reordena en pantalla YA y guarda detrás. Si el guardado falla, VUELVE al orden
  // anterior y avisa: una lista que se ve reordenada y no lo está en la base es
  // peor que no poder reordenar.
  const reordenar = async (desde, hacia) => {
    // Bloqueo GLOBAL, no por fila: mientras haya CUALQUIER alta sin confirmar
    // (savingIds no vacío) no se reordena nada, sea cual sea la fila que se
    // mueva o sobre la que se suelte. El id de la fila sin confirmar todavía no
    // existe en la base, y un UPDATE de orden sobre un id inexistente no falla
    // ni avisa (no afecta ninguna fila) — pero el alta la inserta de todas formas
    // arriba de todo, así que la pantalla terminaría mostrando un orden que la
    // base no tiene. Deshabilitar solo la fila afectada no alcanza: arrastrar
    // OTRA fila y soltarla encima de la que falta confirmar, o subir su vecina
    // con la flecha, disparan el mismo problema. Bloquear todo es más simple y
    // más seguro, y la ventana dura lo que tarda un POST.
    if (savingIds.size > 0) return
    const previa = replies
    const nueva = moverItem(previa, desde, hacia)
    if (nueva.length !== previa.length) return
    if (nueva.every((r, i) => r === previa[i])) return   // no cambió nada
    setReplies(nueva)
    setErrorOrden('')
    const r = await reorderReplies(nueva.map(x => x.id))
    if (!r?.ok) {
      setReplies(previa)
      setErrorOrden('No se pudo guardar el orden. Reintenta.')
      setTimeout(() => setErrorOrden(''), 4000)
      // El guardado no es atómico (fila por fila): un fallo a mitad de camino
      // puede dejar la base con parte del orden nuevo y parte del viejo, así que
      // "previa" ya no es necesariamente lo que quedó guardado. Se recarga desde
      // el servidor para que la pantalla termine mostrando lo que hay de verdad.
      cargarReplies()
    }
  }

  const addReply = async () => {
    if (!newText.trim()) return
    const botones = newBotones.map(s => s.trim()).filter(Boolean).slice(0, 3)
    const newReply = { id: crypto.randomUUID(), text: newText.trim(), ...urlsToReply(newImgUrls), botones: newCarrusel.length ? [] : botones, carrusel: newCarrusel, grupo: normalizarGrupo(newGrupo) }
    setReplies(prev => [newReply, ...prev])   // la nueva entra PRIMERA, igual que en la base
    // Se marca como "guardando" mientras el POST de alta sigue en vuelo. addReply
    // mete la respuesta en el estado ANTES de esperar la confirmación del servidor,
    // así que si se editara en esa ventana la corrección se perdería: el alta llega
    // después con el texto ORIGINAL y lo pisa. Mientras esté aquí no se deja editar
    // ni reordenar esta fila (ver render, más abajo).
    setSavingIds(prev => new Set(prev).add(newReply.id))
    setNewText(''); setNewImgUrls([]); setNewBotones(['', '', '']); setNewCarrusel([])
    await writeReply('agregar', newReply)
    setSavingIds(prev => { const n = new Set(prev); n.delete(newReply.id); return n })
  }

  // No se espera a que termine: se dispara y el botón va mostrando "2/5". Así el
  // vendedor puede mandar otra respuesta rápida (o escribir) mientras las fotos
  // de la anterior siguen saliendo. El único bloqueo que queda es el doble clic
  // sobre LA MISMA respuesta.
  //
  // ☠️ El candado de verdad (que no salga DOS veces) vive en App.handleQuickReply,
  // que comparten este panel y el cajón del celular. Acá solo se cuida el "⏳"
  // del botón: con `sending` (estado) un segundo clic rápido llegaba antes de que
  // React lo pintara, y su `finally` borraba el "⏳" mientras la primera todavía
  // salía — el botón parecía libre y daban ganas de apretar otra vez. El ref se
  // cierra en el mismo clic.
  const handleSendQuick = (idx) => {
    if (sending[idx] || enVueloRef.current.has(idx)) return
    enVueloRef.current.add(idx)
    const marcar = (v) => setSending(prev => ({ ...prev, [idx]: v }))
    const soltar = () => {
      enVueloRef.current.delete(idx)
      setSending(prev => { const n = { ...prev }; delete n[idx]; return n })
    }
    marcar('⏳')
    Promise.resolve(
      onQuickReply(replies[idx], (hechas, total) => marcar(total > 1 ? `${hechas}/${total}` : '⏳')),
    ).catch(() => {}).finally(soltar)
  }

  // ── TIENDA: enviar producto ──────────────────────────────────
  const productosFiltrados = (productos || []).filter(p =>
    !prodQuery.trim() || String(p.title).toLowerCase().includes(prodQuery.trim().toLowerCase())
  )

  const marcarProd = (id, modo) => setProdSending(prev => ({ ...prev, [id]: modo }))
  const soltarProd  = (id) => setTimeout(
    () => setProdSending(prev => { const n = { ...prev }; delete n[id]; return n }),
    600,
  )

  // Título+foto se mandan con UNA sola llamada (onSendProducto) para que entren
  // juntos a la fila del chat: en dos pasos, algo clickeado en el medio podía
  // colarse entre el título del producto y su foto.
  const sendProducto = async (p, modo) => {
    if (!windowOpen || prodSending[p.id]) return
    marcarProd(p.id, modo)
    try { await onSendProducto?.(p, modo) }
    finally { soltarProd(p.id) }
  }
  const sendProductoFoto = (p) => sendProducto(p, 'foto')
  const sendProductoInfo = (p) => sendProducto(p, 'info')

  // Acá vivía `crearPedido`, el botón "🤖 Crear con IA": mandaba la conversación
  // a mandi-agent y el pedido quedaba firmado por el vendedor quemado
  // `MANDI-WA`, o sea a nombre de nadie. Lo reemplaza el PEDIDO MANUAL, que abre
  // la pantalla real del CRM y firma con la persona que la usa. Está en el
  // historial de git si algún día se lo quiere de vuelta.

  const contactName = contactInfo?.alias || contactInfo?.nombre || activeConv.nombre

  // Ver el comentario dentro de reordenar(): el bloqueo por alta sin confirmar es
  // GLOBAL (toda la lista), no solo la fila nueva — se calcula una vez acá para
  // deshabilitar las flechas de TODAS las filas y para que el onDrop las ignore.
  const hayAltaPendiente = savingIds.size > 0

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100%', background:'#07111d', overflow:'hidden' }}>

      {/* El pedido escondido del 📤 Enviar del historial. Va AQUÍ, en la raíz, y
          no junto al historial: las pestañas y el bloque de notas+historial se
          esconden con display:none, y dentro de eso el CRM no se pinta y no puede
          capturar la hoja. Se desmonta al terminar o al cambiar de chat. */}
      {hojaEnvio?.estado === 'enviando' && (
        <EnviarHojaOculta pedidoId={hojaEnvio.id}
          // Última guardia antes de mandar: la hoja va al chat ABIERTO, así que
          // tiene que seguir siendo el chat donde se tocó el botón.
          onEnviarHoja={(hoja) => (activeConv?.telefono === hojaEnvio.tel
            ? onEnviarHojaPedido(hoja)
            : { ok: false, error: 'cambiaste de chat antes de que saliera; no se envió' })}
          onListo={(r) => setHojaEnvio(h => (h && h.id === hojaEnvio.id
            ? { ...h, estado: r?.ok ? 'ok' : r?.incierto ? 'duda' : 'error', msg: r?.error || '' } : h))} />
      )}

      {/* ── HEADER FIJO: INFO CONTACTO + VENTANA ── */}
      {/* Se esconde mientras el PEDIDO MANUAL está abierto: con el formulario a
          la vista, el nombre del cliente y el contador de la ventana no aportan
          nada y le roban alto al asistente del CRM, que ya va justo. Vuelve solo
          al cerrarlo.
          Ojo: es solo el pintado. `contactName` se sigue calculando arriba y es
          lo que arma la URL del formulario, así que no se rompe nada.
          De regalo saca de la vista el ✏️ del alias, que era lo único que podía
          recargar el iframe estando abierto. */}
      {!manualAbierto && (
      <div style={{ flexShrink:0, padding:'14px 14px 10px', borderBottom:'1px solid #111c2a' }}>
        <div style={{ display:'flex', alignItems:'center', gap:9, marginBottom:8 }}>
          <Avatar name={contactName} phone={activeConv.telefono} size={38} />
          <div style={{ flex:1, minWidth:0 }}>
            {editAlias ? (
              <div style={{ display:'flex', gap:4, alignItems:'center' }}>
                <input value={aliasInput} onChange={e=>setAliasInput(e.target.value)}
                  onKeyDown={e=>{ if(e.key==='Enter'){ onUpdateContact?.({alias:aliasInput.trim()}); setEditAlias(false) } if(e.key==='Escape') setEditAlias(false) }}
                  autoFocus style={{ flex:1, background:'#0d1828', border:'1px solid #25d366', borderRadius:6, color:'#e2e8f0', fontSize:12, padding:'3px 7px', outline:'none', fontFamily:'inherit' }} />
                <button onClick={()=>{ onUpdateContact?.({alias:aliasInput.trim()}); setEditAlias(false) }} style={{ background:'rgba(37,211,102,.15)', border:'1px solid rgba(37,211,102,.3)', color:'#25d366', borderRadius:5, padding:'3px 7px', fontSize:11, cursor:'pointer', fontFamily:'inherit' }}>✓</button>
              </div>
            ) : (
              <div style={{ display:'flex', alignItems:'center', gap:4 }}>
                <span style={{ fontWeight:700, color:'#f1f5f9', fontSize:13, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{contactName}</span>
                <button onClick={()=>{ setAliasInput(contactInfo?.alias||''); setEditAlias(true) }} style={{ background:'transparent', border:'none', color:'#94a3b8', cursor:'pointer', fontSize:11, padding:0, flexShrink:0 }}>✏️</button>
              </div>
            )}
            <div style={{ fontSize:11, color:'#94a3b8', marginTop:1 }}>{etiquetaTelefono(activeConv.telefono, contactInfo?.username)}</div>
          </div>
        </div>
        <div style={{ marginTop:7, padding:'5px 10px', background:windowOpen?'rgba(37,211,102,.06)':'rgba(245,158,11,.06)', border:`1px solid ${windowOpen?'rgba(37,211,102,.2)':'rgba(245,158,11,.2)'}`, borderRadius:7, fontSize:12, color:windowOpen?'#25d366':'#f59e0b', fontWeight:700, display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <span>{ventanaPautaHasta ? '🎯 Ventana de pauta' : windowOpen ? '✅ Ventana activa' : '⚠️ Ventana cerrada'}</span>
          {ventanaPautaHasta && (
            <span style={{ fontFamily:'monospace', fontSize:12, color:'#25d366' }}>hasta {etiquetaVencePauta(ventanaPautaHasta)}</span>
          )}
          {windowOpen && !ventanaPautaHasta && <ContadorVentana activeConv={activeConv} />}
          {!windowOpen && (
            <span style={{ fontFamily:'monospace', fontSize:12, color:'#94a3b8' }}>Expirada</span>
          )}
        </div>
      </div>
      )}

      {/* ── BARRA DE PESTAÑAS ── */}
      <div style={{ flexShrink:0, display:'flex', background:'#0a1019', borderBottom:'1px solid #111c2a' }}>
        {TABS.filter(t => pestanas.includes(t.id)).map(t => {
          const active = tabActiva === t.id
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              style={{
                flex:1, padding:'10px 4px 8px', background: active ? 'rgba(37,211,102,.07)' : 'transparent',
                border:'none', borderBottom: active ? '2px solid #25d366' : '2px solid transparent',
                color: active ? '#25d366' : '#7c8ba1', fontSize:12, fontWeight:800, cursor:'pointer',
                fontFamily:'inherit', display:'flex', flexDirection:'column', alignItems:'center', gap:2,
                transition:'all .15s', letterSpacing:'.02em',
              }}>
              <span style={{ fontSize:15 }}>{t.icon}</span>
              {t.label}
            </button>
          )
        })}
      </div>

      {/* ── CONTENIDO DE LA PESTAÑA ACTIVA (scroll propio) ── */}
      <div style={{ flex:1, overflowY:'auto', minHeight:0 }}>

        {/* ═══════════ RESPUESTAS RÁPIDAS ═══════════ */}
        {tabActiva === 'respuestas' && (
          <>
            {/* Cabecera FIJA: se queda arriba mientras bajas por la lista. */}
            <div style={{ position:'sticky', top:0, zIndex:2, padding:'10px 12px 8px', marginBottom:6, background:'#07111d', borderBottom:'1px solid #111c2a' }}>
              <p style={{ fontSize:11, color:'#94a3b8', fontWeight:700, letterSpacing:'.08em', display:'flex', alignItems:'center', gap:5, margin:0 }}>
                ⚡ RESPUESTAS RÁPIDAS
                {!repliesLoaded && <span style={{ fontSize:11, color:'#94a3b8' }}>cargando…</span>}
                <span onClick={() => setRepliesLoaded(false)} title="Recargar" style={{ marginLeft:'auto', background:'transparent', border:'none', color:'#7c8ba1', fontSize:12, cursor:'pointer', padding:'0 2px', lineHeight:1 }}>🔄</span>
              </p>
              {/* 🔎 Buscador: filtra dentro del botón elegido; los conteos dicen dónde hay. */}
              <div style={{ position:'relative', marginTop:8 }}>
                <input value={buscarResp} onChange={e => setBuscarResp(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') setBuscarResp('') }}
                  placeholder="🔎 Buscar respuesta…" enterKeyHint="search"
                  style={{ width:'100%', boxSizing:'border-box', background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:8, color:'#e2e8f0', fontSize:12, padding:'6px 26px 6px 9px', outline:'none', fontFamily:'inherit' }} />
                {buscarResp && (
                  <button aria-label="Borrar búsqueda" onClick={() => setBuscarResp('')} title="Borrar búsqueda"
                    style={{ position:'absolute', right:4, top:'50%', transform:'translateY(-50%)', background:'transparent', border:'none', color:'#94a3b8', fontSize:12, cursor:'pointer', padding:'2px 5px' }}>✕</button>
                )}
              </div>
              {/* 📋🛍️📐 Botones de grupo (lib/grupos-respuestas.js). "Todas" incluye las sin grupo. */}
              {(() => {
                const n = conteoPorGrupo(replies, buscarResp)
                const botones = [{ id: TODAS, emoji: '', nombre: 'Todas' }, ...GRUPOS_RESPUESTA]
                return (
                  <div style={{ display:'flex', gap:4, flexWrap:'wrap', marginTop:8 }}>
                    {botones.map(b => {
                      const on = (grupoVisto || TODAS) === b.id
                      return (
                        <button key={b.id} onClick={() => { setBuscarResp(''); setGrupoFiltro(b.id) }}
                          style={{ padding:'4px 9px', borderRadius:14, fontSize:12, fontWeight:700, cursor:'pointer', fontFamily:'inherit',
                            background: on ? 'rgba(37,211,102,.15)' : 'rgba(255,255,255,.03)',
                            border: `1px solid ${on ? 'rgba(37,211,102,.5)' : '#1e2d3d'}`,
                            color: on ? '#25d366' : '#94a3b8' }}>
                          {b.emoji ? `${b.emoji} ` : ''}{b.nombre} <span style={{ opacity:.6, fontWeight:600 }}>{n[b.id] ?? 0}</span>
                        </button>
                      )
                    })}
                  </div>
                )
              })()}
            </div>

            <div style={{ padding:'0 12px', display:'flex', flexDirection:'column', gap:5 }}>
              {(() => { const visibles = indicesVisibles(replies, grupoVisto, buscarResp); const verSet = new Set(visibles); return replies.map((reply, idx) => { if (!verSet.has(idx)) return null; const imgs = getImgUrls(reply)
                const arriba = vecinaVisible(visibles, idx, -1)
                const abajo  = vecinaVisible(visibles, idx, +1)
                // Alta todavía sin confirmar (ver addReply): no se deja editar ni
                // reordenar esta fila hasta que el servidor la confirme.
                const guardando = savingIds.has(reply.id)
                return (
                <div key={reply.id || idx}>
                  {editingId === reply.id ? (
                    <div style={{ background:'rgba(255,255,255,.03)', border:'1px solid #25d366', borderRadius:9, padding:'7px', marginBottom:2 }}>
                      <textarea value={editText} onChange={e => setEditText(e.target.value)} rows={5} placeholder="Texto…"
                        style={{ width:'100%', background:'#111c2a', border:'1px solid #25d366', borderRadius:6, color:'#e2e8f0', fontSize:12, padding:'8px 10px', resize:'vertical', outline:'none', fontFamily:'inherit', marginBottom:5, whiteSpace:'pre-wrap', minHeight:100 }} />
                      <p style={{ fontSize:11, color:'#7c8ba1', marginBottom:3 }}>Adjuntos ({editImgUrls.length}/{MAX_IMGS}) — fotos y audios, en orden</p>
                      <MultiImgEditor urls={editImgUrls} onChange={setEditImgUrls} />
                      {editCarrusel.length === 0 && <BotonesEditor botones={editBotones} onChange={setEditBotones} />}
                      <CarruselEditor productos={editCarrusel} hayBotones={editBotones.some(b => b.trim())} onElegir={() => setEligiendo('edit')} onQuitar={() => setEditCarrusel([])} />
                      <GrupoSelector grupo={editGrupo} onChange={setEditGrupo} />
                      <div style={{ display:'flex', gap:3, marginTop:7 }}>
                        <button onClick={saveEdit} style={{ flex:1, padding:'4px', background:'rgba(37,211,102,.15)', border:'1px solid rgba(37,211,102,.3)', color:'#25d366', borderRadius:6, fontSize:11, cursor:'pointer', fontFamily:'inherit' }}>✓ Guardar</button>
                        <button onClick={() => { setEditingId(null); setEditText(''); setEditImgUrls([]) }} style={{ flex:1, padding:'4px', background:'transparent', border:'1px solid #2a3f55', color:'#94a3b8', borderRadius:6, fontSize:11, cursor:'pointer', fontFamily:'inherit' }}>✕</button>
                      </div>
                    </div>
                  ) : (
                    <div
                      draggable={!guardando}
                      onDragStart={() => setArrastrando(idx)}
                      onDragEnd={() => setArrastrando(null)}
                      onDragOver={e => e.preventDefault()}
                      onDrop={() => {
                        // Se ignora el drop entero (no solo si la fila afectada es la
                        // que falta confirmar) mientras haya CUALQUIER alta pendiente:
                        // ver el comentario largo en reordenar().
                        if (!hayAltaPendiente && arrastrando !== null && arrastrando !== idx) reordenar(arrastrando, idx)
                        setArrastrando(null)
                      }}
                      style={{ background:'rgba(255,255,255,.02)', border:'1px solid #111c2a', borderRadius:8, overflow:'hidden', transition:'background .1s',
                        opacity: arrastrando === idx ? .4 : 1,
                        outline: arrastrando !== null && arrastrando !== idx ? '1px dashed #2a3f55' : 'none',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background='rgba(255,255,255,.04)'}
                      onMouseLeave={e => e.currentTarget.style.background='rgba(255,255,255,.02)'}
                    >
                      {/* Strip de fotos (hasta 10) */}
                      {imgs.length > 0 && (
                        <div style={{ display:'flex', gap:1, height:44 }}>
                          {imgs.map((u, i) => (
                            u.tipo === 'audio'
                            // Un audio no tiene miniatura. Si se pintara un <img>
                            // con su url saldría el icono de imagen rota, que se
                            // lee como "algo falló" cuando está todo bien.
                            ? <div key={i} title="Nota de voz" style={{ flex:1, maxWidth:`${100/imgs.length}%`, display:'flex', alignItems:'center', justifyContent:'center', background:'#132437', fontSize:14 }}>🎤</div>
                            : u.tipo === 'documento'
                            ? <div key={i} title={u.nombre || 'Documento'} style={{ flex:1, maxWidth:`${100/imgs.length}%`, display:'flex', alignItems:'center', justifyContent:'center', background:'#132437', fontSize:14 }}>📄</div>
                            : <img key={i} src={u.url} style={{ flex:1, objectFit:'cover', display:'block', maxWidth:`${100/imgs.length}%` }} alt="" onError={e => e.currentTarget.style.display='none'} />
                          ))}
                        </div>
                      )}
                      {/* Texto + botones */}
                      <div className="rr-fila" style={{ padding:'7px 8px', display:'flex', alignItems:'flex-start', gap:4 }}>
                        <span style={{ flex:1, fontSize:12, color:'#94a3b8', lineHeight:1.4, overflow:'hidden', textOverflow:'ellipsis', display:'-webkit-box', WebkitLineClamp:3, WebkitBoxOrient:'vertical', minWidth:0 }}>
                          {imgs.filter(a => a.tipo !== 'audio').length > 0 && `🖼×${imgs.filter(a => a.tipo !== 'audio').length} `}{imgs.filter(a => a.tipo === 'audio').length > 0 && `🎤×${imgs.filter(a => a.tipo === 'audio').length} `}{reply.botones?.length > 0 && <span style={{ color:'#f59e0b', fontWeight:700 }}>{`🔘×${reply.botones.length} `}</span>}{reply.carrusel?.length > 0 && <span style={{ color:'#25d366', fontWeight:700 }}>{`🛍️×${reply.carrusel.length} `}</span>}{(grupoVisto || TODAS) === TODAS && GRUPOS_RESPUESTA.find(g => g.id === normalizarGrupo(reply.grupo)) ? `${GRUPOS_RESPUESTA.find(g => g.id === normalizarGrupo(reply.grupo)).emoji} ` : ''}{reply.text}
                        </span>
                        <div className="rr-acciones" style={{ display:'flex', gap:4, flexShrink:0, flexWrap:'wrap', justifyContent:'flex-end' }}>
                          <button onClick={() => reordenar(idx, arriba)} disabled={arriba < 0 || hayAltaPendiente}
                            title={hayAltaPendiente ? 'Espera a que se confirme el alta pendiente' : 'Subir'}
                            style={{ background:'transparent', border:'1px solid #1e2d3d', color: (arriba < 0 || hayAltaPendiente) ? '#334155' : '#7c8ba1', borderRadius:5, padding:'3px 5px', fontSize:11, cursor: (arriba < 0 || hayAltaPendiente) ? 'default' : 'pointer', fontFamily:'inherit' }}>↑</button>
                          <button onClick={() => reordenar(idx, abajo)} disabled={abajo < 0 || hayAltaPendiente}
                            title={hayAltaPendiente ? 'Espera a que se confirme el alta pendiente' : 'Bajar'}
                            style={{ background:'transparent', border:'1px solid #1e2d3d', color: (abajo < 0 || hayAltaPendiente) ? '#334155' : '#7c8ba1', borderRadius:5, padding:'3px 5px', fontSize:11, cursor: (abajo < 0 || hayAltaPendiente) ? 'default' : 'pointer', fontFamily:'inherit' }}>↓</button>
                          <button onClick={() => handleSendQuick(idx)} disabled={!!sending[idx]||!windowOpen} title={windowOpen ? 'Enviar' : 'Ventana cerrada: no se puede enviar texto libre'} style={{ background:'rgba(37,211,102,.12)', border:'1px solid rgba(37,211,102,.2)', color:'#25d366', borderRadius:5, padding:'3px 8px', fontSize:11, fontWeight:700, cursor: windowOpen ? 'pointer' : 'not-allowed', opacity: windowOpen ? 1 : .4, fontFamily:'inherit', minWidth:56 }}>{sending[idx] || '▶ Enviar'}</button>
                          <button onClick={() => startEdit(idx)} disabled={guardando} title={guardando ? 'Espera a que se confirme el alta' : undefined} style={{ background:'transparent', border:'1px solid #1e2d3d', color: guardando ? '#334155' : '#7c8ba1', borderRadius:5, padding:'3px 6px', fontSize:11, cursor: guardando ? 'default' : 'pointer', fontFamily:'inherit' }}>✏️</button>
                          <button aria-label="Borrar respuesta" className="rr-borrar" onClick={() => deleteReply(idx)} title="Borrar respuesta" style={{ background:'transparent', border:'1px solid #1e2d3d', color:'#7c8ba1', borderRadius:5, padding:'3px 6px', fontSize:11, cursor:'pointer', fontFamily:'inherit' }}>🗑</button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) }) })()}
              {visibles_vacio(replies, grupoVisto, buscarResp) && (
                <div style={{ fontSize:12, color:'#7c8ba1', padding:'8px 4px' }}>
                  {!buscarResp.trim() ? 'No hay respuestas en este grupo. Crea una abajo o elige el grupo al editar ✏️.'
                    : conteoPorGrupo(replies, buscarResp)[TODAS] > 0 && (grupoVisto || TODAS) !== TODAS
                      ? <>Nada con “{buscarResp.trim()}” en este grupo. <span onClick={() => setGrupoFiltro(TODAS)} style={{ color:'#94a3b8', textDecoration:'underline', cursor:'pointer' }}>Ver en Todas ({conteoPorGrupo(replies, buscarResp)[TODAS]})</span></>
                      : <>Ninguna respuesta tiene “{buscarResp.trim()}”.</>}
                </div>
              )}
              {errorOrden && (
                <div style={{ fontSize:12, color:'#ef4444', padding:'6px 8px' }}>⚠️ {errorOrden}</div>
              )}
            </div>

            {/* Nueva respuesta */}
            <div style={{ margin:'8px 12px 14px', background:'rgba(255,255,255,.02)', border:'1px dashed #1a2d40', borderRadius:8, overflow:'hidden' }}>
              <div
                onClick={() => setNuevaOpen(o => !o)}
                style={{ padding:'7px 9px', cursor:'pointer', userSelect:'none', display:'flex', alignItems:'center', gap:5 }}
              >
                <span style={{ fontSize:11, color:'#7c8ba1', transition:'transform .2s', display:'inline-block', transform: nuevaOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}>▶</span>
                <p style={{ fontSize:11, color:'#ffffff', fontWeight:700, letterSpacing:'.06em', margin:0 }}>+ NUEVA RESPUESTA</p>
              </div>
              {nuevaOpen && <div style={{ padding:'0 7px 7px' }}>
              <textarea value={newText} onChange={e => setNewText(e.target.value)} placeholder="Texto…" rows={2}
                style={{ width:'100%', background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:6, color:'#ffffff', fontSize:12, padding:'5px 7px', resize:'none', outline:'none', fontFamily:'inherit', marginBottom:5, whiteSpace:'pre-wrap' }}
                onFocus={e => e.target.style.borderColor='#25d366'} onBlur={e => e.target.style.borderColor='#1e2d3d'} />
              <p style={{ fontSize:11, color:'#7c8ba1', margin:'0 0 3px' }}>Adjuntos ({newImgUrls.length}/{MAX_IMGS}) — fotos y audios, en orden</p>
              <MultiImgEditor urls={newImgUrls} onChange={setNewImgUrls} />
              {newCarrusel.length === 0 && <BotonesEditor botones={newBotones} onChange={setNewBotones} />}
              <CarruselEditor productos={newCarrusel} hayBotones={newBotones.some(b => b.trim())} onElegir={() => setEligiendo('new')} onQuitar={() => setNewCarrusel([])} />
              <GrupoSelector grupo={newGrupo} onChange={setNewGrupo} />
                <button onClick={addReply} disabled={!newText.trim()} style={{ width:'100%', marginTop:7, padding:'6px', background:newText.trim()?'rgba(37,211,102,.1)':'transparent', border:`1px solid ${newText.trim()?'rgba(37,211,102,.3)':'#475569'}`, color:newText.trim()?'#25d366':'#7c8ba1', borderRadius:7, fontSize:12, fontWeight:600, cursor:newText.trim()?'pointer':'default', fontFamily:'inherit', transition:'all .15s' }}>
                  + Agregar
                </button>
              </div>}
              {/* 🛍️ Buscador del catálogo para la respuesta que se edita O la nueva: fuera
                  del formulario nuevo, que puede estar cerrado mientras se edita otra. */}
              {eligiendo && (
                <CarruselModal modoElegir
                  inicial={eligiendo === 'edit' ? editCarrusel : newCarrusel}
                  onEnviar={async (_, productos) => { (eligiendo === 'edit' ? setEditCarrusel : setNewCarrusel)(productos); return { ok: true } }}
                  onCerrar={() => setEligiendo(null)} />
              )}
            </div>
          </>
        )}

        {/* ═══════════ VENTAS: CREAR PEDIDO + NOTAS + HISTORIAL ═══════════ */}
        {/* Con el PEDIDO MANUAL abierto este bloque se ESCONDE en vez de
            desmontarse. Desmontarlo mataba el iframe, y eso encadenaba tres
            desgracias: (1) tocar "Tienda" para mirar el catálogo —el clic más
            natural del mundo mientras armas un pedido— tiraba lo escrito sin
            aviso; (2) `manualAbierto` seguía en true y el padre creía que estaba
            abierto, así que preguntaba de gusto; y (3) al aceptar esa pregunta se
            limpiaba `manualesRef` mientras `manualAbierto` seguía true, y al
            volver a Ventas el formulario se remontaba CON EL GUARD APAGADO: a
            partir de ahí un pedido lleno se descartaba en silencio.
            Escondiéndolo, el formulario sobrevive el paseo por las otras
            pestañas y el estado nunca miente. `display:'contents'` para que el
            envoltorio no genere caja y el layout quede exactamente igual que
            antes; cuando no hay manual abierto, el bloque se desmonta como
            siempre y no cambia nada. */}
        {/* VER PEDIDO se cuela en la misma condición: recargar el pedido cada
            vez que pasas por "Tienda" sería una vuelta al CRM al pepe y
            perderías dónde ibas leyendo. Cuesta lo mismo dejarlo montado. */}
        {(tabActiva === 'ventas' || manualAbierto || verPedidoId != null) && (
          <div style={{ display: tabActiva === 'ventas' ? 'contents' : 'none' }}>
            {/* 📱 REDES SOCIALES (3-dic-2026): el recuadro del celular atado al chat
                de IG/FB. Sin celular (`ventasBloqueadas`) es lo ÚNICO que se ve: todo
                lo de abajo se busca por teléfono y el id de Meta no lo es. */}
            {ventasArriba && !manualAbierto && verPedidoId == null && ventasArriba}
            {ventasBloqueadas ? null : manualAbierto ? (
              // Todo el alto disponible del panel, no una fracción fija. Con
              // `70vh` había que bajar DOS veces —dentro del iframe y dentro del
              // panel— y la barra de SIGUIENTE del CRM, que es la que hace
              // avanzar los 4 pasos, se quedaba fuera de vista. El `minHeight`
              // queda de red por si el 100% no resolviera: nunca invisible.
              <div style={{ height:'100%', minHeight:380 }}>
                <PedidoManual
                  key={manualKey}
                  telefono={activeConv.telefono}
                  nombre={contactName}
                  prefill={prefillManual}
                  foto={fotoManual}
                  onCerrar={() => { setManualAbierto(false); setPrefillManual(null) }}
                  onCreado={(aviso) => {
                    // Deja la nota fechada con el link y marca la venta. El texto
                    // lo arma `textoNotaPedido` porque el monto y el link son
                    // opcionales y la nota no se puede editar después
                    // (ver lib/pedido-manual).
                    addNota(activeConv.telefono, textoNotaPedido(aviso))
                      .then(() => setNotasRefrescar(n => n + 1))
                      .catch(() => {})
                    setIdVenta(activeConv.telefono, aviso.pedidoId).catch(() => {})
                    // El historial se carga UNA vez por teléfono (histLoadedRef):
                    // sin esto el pedido nuevo no aparecía hasta refrescar la página.
                    // Va con el pedidoId para que salga aunque el cliente sea nuevo
                    // y el CRM todavía no lo haya enlazado a este teléfono.
                    loadHistorial(activeConv.telefono, aviso.pedidoId)
                    setPedidoRes({ ok: true, pedidoId: aviso.pedidoId, montoTotal: aviso.montoTotal, url: aviso.url })
                    onPedidoCreado?.(aviso)
                    setPrefillManual(null)
                    // Cerrar el formulario: el aviso "✅ Pedido creado" se pinta
                    // DEBAJO del iframe de 70vh y, si no, hay que bajar para
                    // verlo — parecería que apretaste y no pasó nada.
                    setManualAbierto(false)
                  }}
                />
              </div>
            ) : verPedidoId != null ? (
              // Mismo hueco y mismo alto que el formulario. El `key` es lo que
              // hace que tocar "Ver" en OTRO pedido remonte el componente: sin
              // él, `MarcoCRM` se queda con la url que congeló al montar y
              // seguirías viendo el pedido anterior.
              <div style={{ height:'100%', minHeight:380 }}>
                <VerPedido
                  key={verPedidoId}
                  pedidoId={verPedidoId}
                  onCerrar={() => setVerPedidoId(null)}
                  /* La hoja del pedido, hecha foto por el CRM, sale al chat
                     abierto. El envío es el de siempre (el mismo de las fotos
                     del 📎 y de la Tienda): acá solo se pasa el camino. */
                  onEnviarHoja={onEnviarHojaPedido}
                />
              </div>
            ) : linkAbierto ? (
              <div style={{ padding:'10px 12px 0' }}>
                <button onClick={() => setLinkAbierto(false)}
                  style={{ padding:'5px 10px', background:'transparent', border:'1px solid #1e2d3d', color:'#94a3b8', borderRadius:6, fontSize:12, fontWeight:700, cursor:'pointer', fontFamily:'inherit' }}>
                  ← Volver
                </button>
              </div>
            ) : (
              <div style={{ padding:'12px 12px 4px', display:'flex', gap:6 }}>
                <button onClick={() => setManualAbierto(true)}
                  style={{ flex:1, padding:'9px', background:'linear-gradient(135deg,#10b981,#059669)', border:'1px solid rgba(16,185,129,.4)', color:'#fff', borderRadius:8, fontSize:12, fontWeight:800, cursor:'pointer', fontFamily:'inherit', letterSpacing:'.03em' }}>
                  🧾 PEDIDO MANUAL
                </button>
                <button onClick={() => setLinkAbierto(true)}
                  style={{ flex:1, padding:'9px', background:'transparent', border:'1px solid rgba(16,185,129,.5)', color:'#10b981', borderRadius:8, fontSize:12, fontWeight:800, cursor:'pointer', fontFamily:'inherit', letterSpacing:'.03em' }}>
                  💳 LINK DE PAGO
                </button>
              </div>
            )}

            {/* El resultado del pedido va FUERA del ternario a propósito: el
                formulario se cierra solo al crear el pedido (`setManualAbierto(false)`
                dentro de `onCreado`), así que el aviso "✅ Pedido creado" se
                pinta acá, en la rama de los botones. Metido adentro del ternario
                no se vería NUNCA. */}
            {pedidoRes && (
            <div style={{ padding:'0 12px 4px' }}>
              {pedidoRes?.ok && (
                <div style={{ marginTop:8, padding:'9px 10px', background:'rgba(16,185,129,.1)', border:'1px solid rgba(16,185,129,.3)', borderRadius:8 }}>
                  <div style={{ fontSize:12, fontWeight:800, color:'#10b981' }}>✅ Pedido creado: {pedidoRes.pedidoId}</div>
                  {/* `diasCalculado` lo calculaba solo el camino con IA, que ya
                      no existe: hoy nunca viene y no se pinta " ·  días" vacío.
                      La guarda se queda por si el CRM algún día lo manda. */}
                  <div style={{ fontSize:12, color:'#94a3b8', marginTop:2 }}>Total ${pedidoRes.montoTotal ?? '—'}{pedidoRes.diasCalculado ? ` · ${pedidoRes.diasCalculado} días` : ''}</div>
                  {/* Abre el pedido recién creado ACÁ MISMO, igual que el "Ver →"
                      del historial: antes se iba a una pestaña nueva y te sacaba
                      del chat. Alcanza con el número (la url la arma
                      `urlVerPedido`), y el número siempre viene — es lo único que
                      `leerAvisoPedido` exige. */}
                  {pedidoRes.pedidoId && (
                    <button onClick={() => setVerPedidoId(pedidoRes.pedidoId)}
                      style={{ display:'inline-block', marginTop:6, padding:'5px 10px', background:'rgba(16,185,129,.15)', border:'1px solid rgba(16,185,129,.35)', color:'#10b981', borderRadius:6, fontSize:12, fontWeight:700, cursor:'pointer', fontFamily:'inherit' }}>📄 Ver pedido</button>
                  )}
                </div>
              )}

              {/* Los dos avisos de error de acá abajo eran del camino con IA:
                  `faltan`/`sugerencia` y el `error` los devolvía el agente. Hoy
                  nadie pone `pedidoRes` en `ok:false`, así que no se pintan.
                  Se dejan a propósito: viven DENTRO del mismo envoltorio que el
                  aviso "✅ Pedido creado" y no vale la pena tocar ese bloque por
                  un ahorro cosmético. Si el manual algún día reporta un fallo,
                  la pantalla ya está hecha. */}
              {pedidoRes && !pedidoRes.ok && pedidoRes.faltan && (
                <div style={{ marginTop:8, padding:'9px 10px', background:'rgba(245,158,11,.08)', border:'1px solid rgba(245,158,11,.3)', borderRadius:8 }}>
                  <div style={{ fontSize:12, fontWeight:800, color:'#f59e0b' }}>⚠️ Faltan datos: {pedidoRes.faltan.join(', ')}</div>
                  <textarea readOnly value={pedidoRes.sugerencia || ''} rows={3}
                    style={{ width:'100%', marginTop:6, background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:6, color:'#e2e8f0', fontSize:12, padding:'6px 8px', resize:'vertical', outline:'none', fontFamily:'inherit', whiteSpace:'pre-wrap' }} />
                  <div style={{ display:'flex', gap:5, marginTop:5 }}>
                    <button onClick={() => onSendText && onSendText(pedidoRes.sugerencia)} disabled={!windowOpen}
                      style={{ flex:1, padding:'6px', background:'rgba(37,211,102,.12)', border:'1px solid rgba(37,211,102,.3)', color:'#25d366', borderRadius:6, fontSize:12, fontWeight:700, cursor:'pointer', fontFamily:'inherit' }}>📤 Enviar al cliente</button>
                    <button onClick={() => onSendText && onSendText(null, pedidoRes.sugerencia)}
                      style={{ flex:1, padding:'6px', background:'rgba(255,255,255,.04)', border:'1px solid #2a3f55', color:'#94a3b8', borderRadius:6, fontSize:12, cursor:'pointer', fontFamily:'inherit' }}>✏️ Editar</button>
                  </div>
                </div>
              )}

              {pedidoRes && !pedidoRes.ok && !pedidoRes.faltan && (
                <div style={{ marginTop:8, padding:'8px 10px', background:'rgba(248,113,113,.08)', border:'1px solid rgba(248,113,113,.3)', borderRadius:8, fontSize:12, color:'#f87171' }}>
                  ❌ {pedidoRes.error || 'No se pudo crear el pedido'}
                </div>
              )}
            </div>
            )}

            {/* Con el manual abierto, la pestaña Ventas es EL FORMULARIO Y NADA
                MÁS: notas e historial se esconden. Le robaban alto al iframe y
                el síntoma concreto era que la barra de SIGUIENTE del CRM —la que
                hace avanzar los 4 pasos— quedaba fuera de vista.
                ESCONDER y no desmontar, igual que con las pestañas, y acá con un
                motivo extra: <Notas/> tiene su propio estado y su contador de
                refresco, y `onCreado` dispara `addNota` + `setNotasRefrescar`
                justo cuando el pedido se crea. Desmontado en ese momento, la
                nota 📦 recién hecha podía no aparecer al cerrar el formulario.
                El aviso "✅ Pedido creado" queda FUERA de este envoltorio: esa
                confirmación se tiene que ver siempre.

                Con VER PEDIDO abierto se esconden los mismos dos bloques, y por
                el mismo motivo de alto: el iframe pide el 100% del panel y todo
                lo que quede debajo obliga a bajar DOS veces, una dentro del
                pedido y otra dentro del panel. Lo que NO se esconde con esta
                vista es la cabecera del contacto (el bloque de más arriba): con
                el formulario se esconde para ganar alto y para sacar de la vista
                el ✏️ del alias, que era lo único capaz de recargar el iframe;
                mirando un pedido no hay nada que recargar —la url se arma con el
                número, no con el nombre— y saber de quién es el chat que tienes
                abierto mientras lees su pedido vale más que esos 90 px. */}
            {/* Sin celular atado (redes sociales) ni se monta: Notas y ConsumoIA
                consultarían con el id de Meta como si fuera teléfono. */}
            {!ventasBloqueadas && (
            <div style={{ display: (manualAbierto || verPedidoId != null) ? 'none' : 'contents' }}>

            {linkAbierto ? (<>
            {/* LINK PAGO — arma el link y el texto. Generar NO manda nada al chat:
                aparece la vista previa con 📤 ENVIAR (o 📋 Copiar) y el vendedor
                decide. Distinto del LINKPAGO<monto> del chat, que sí envía directo. */}
            <div style={{ padding:'10px 12px', borderTop:'1px solid #111c2a', marginTop:8, background:'#0a1019' }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:6, margin:'0 0 6px' }}>
                <p style={{ fontSize:11, color:'#10b981', fontWeight:700, letterSpacing:'.08em', margin:0 }}>
                  💳 LINK PAGO
                </p>
                {/* 🔎 Payphone no avisa los pagos: con esto se le pregunta. */}
                <button
                  onClick={consultarPagos}
                  disabled={consulta?.cargando}
                  title="Preguntar a Payphone si se pagaron los links de este chat (últimos 7 días)"
                  style={{ padding:'3px 10px', borderRadius:6, fontSize:11, fontWeight:800, fontFamily:'inherit', letterSpacing:'.04em',
                    background:'transparent', border:'1px solid rgba(16,185,129,.5)', color:'#10b981',
                    cursor: consulta?.cargando ? 'default' : 'pointer' }}>
                  {consulta?.cargando ? '⏳ CONSULTANDO…' : '🔎 CONSULTAR'}
                </button>
              </div>
              {consulta && !consulta.cargando && consulta.telefono === activeConv.telefono && (
                <div style={{ marginBottom:8, fontSize:12, lineHeight:1.5 }}>
                  {consulta.error
                    ? <div style={{ color:'#f87171' }}>⚠️ {consulta.error}</div>
                    : consulta.links.length === 0
                      ? <div style={{ color:'#94a3b8' }}>Sin links Payphone de este chat en los últimos 7 días.</div>
                      : consulta.links.map(l => (
                        <div key={l.id} style={{ color: l.estado === 'PAGADO' ? '#10b981' : l.estado === 'RECHAZADO' ? '#f87171' : '#f59e0b' }}>
                          {l.estado === 'PAGADO' ? '✅' : l.estado === 'RECHAZADO' ? '❌' : '⏳'} ${Number(l.valor).toFixed(2)} · {l.estado}
                          {l.tarjeta ? ` · ${l.tarjeta}` : ''}{l.transactionId ? ` · #${l.transactionId}` : ''}
                          {l.error ? ` · ${l.error}` : ''}
                          <span style={{ color:'#7c8ba1' }}> · {new Date(l.creado_en).toLocaleString('es-EC', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })}</span>
                        </div>
                      ))}
                </div>
              )}
              <div style={{ display:'flex', gap:6 }}>
                {/* Con quién se cobra. dLocal ≈ 8,9 % de comisión; Payphone ≈ 5,75 %. */}
                <select
                  value={proveedorLink}
                  onChange={e => elegirProveedor(e.target.value)}
                  disabled={generandoLink}
                  aria-label="Proveedor del link de pago"
                  style={{ flexShrink:0, background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:7, color:'#ffffff', fontSize:12, padding:'6px 4px', outline:'none', fontFamily:'inherit', cursor:'pointer' }}>
                  <option value="payphone">Link Payphone</option>
                  <option value="dlocal">Link dLocal</option>
                </select>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={montoLink}
                  onChange={e => setMontoLink(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') generarLink() }}
                  placeholder="Monto en $"
                  style={{ flex:1, minWidth:0, background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:7, color:'#ffffff', fontSize:12, padding:'6px 8px', outline:'none', fontFamily:'inherit' }}
                />
                <button
                  onClick={generarLink}
                  disabled={!montoLink || generandoLink}
                  style={{
                    flexShrink:0, padding:'6px 14px',
                    background: generandoLink ? '#111c2a' : 'linear-gradient(135deg,#10b981,#059669)',
                    border:'1px solid rgba(16,185,129,.4)', color:'#fff', borderRadius:7,
                    fontSize:12, fontWeight:800, fontFamily:'inherit',
                    cursor: !montoLink || generandoLink ? 'default' : 'pointer',
                    opacity: !montoLink && !generandoLink ? .5 : 1,
                  }}>
                  {generandoLink ? '⏳ Generando…' : 'Generar'}
                </button>
              </div>

              {/* El error se pinta EN PANTALLA, nunca en un title: un title es
                  invisible en celular y ese bug ya se arregló una vez acá. */}
              {linkPagoError && (
                <div style={{ marginTop:6, fontSize:12, color:'#f87171' }}>⚠️ {linkPagoError}</div>
              )}

              {/* 📤 El link recién generado, listo para mandarlo sin copiar/pegar. */}
              {linkListo && linkListo.telefono === activeConv.telefono && (
                <div style={{ marginTop:8, background:'#111c2a', border:'1px solid rgba(16,185,129,.35)', borderRadius:8, padding:8 }}>
                  <div style={{ fontSize:12, color:'#cbd5e1', whiteSpace:'pre-wrap', wordBreak:'break-word', maxHeight:110, overflowY:'auto', lineHeight:1.4 }}>
                    {linkListo.texto}
                  </div>
                  <div style={{ display:'flex', gap:6, marginTop:8 }}>
                    <button
                      onClick={enviarLinkListo}
                      disabled={!windowOpen || linkListo.estado === 'enviando' || linkListo.estado === 'enviado'}
                      title={windowOpen ? 'Mandar este mensaje al cliente' : 'La ventana de 24 h está cerrada: solo se puede con plantilla'}
                      style={{
                        flex:1, padding:'7px', borderRadius:7, fontSize:12, fontWeight:800, fontFamily:'inherit',
                        background: linkListo.estado === 'enviado' ? '#111c2a' : 'linear-gradient(135deg,#25d366,#128c7e)',
                        border:'1px solid rgba(37,211,102,.45)', color:'#fff',
                        cursor: !windowOpen || linkListo.estado ? 'default' : 'pointer',
                        opacity: !windowOpen ? .45 : 1,
                      }}>
                      {linkListo.estado === 'enviando' ? '⏳ Enviando…' : linkListo.estado === 'enviado' ? '✅ Enviado' : linkListo.estado === 'error' ? '↻ Reintentar ENVIAR' : '📤 ENVIAR'}
                    </button>
                    <button
                      onClick={() => { navigator.clipboard?.writeText(linkListo.texto).catch(() => {}) }}
                      title="Copiar el texto"
                      style={{ flexShrink:0, padding:'7px 10px', borderRadius:7, fontSize:12, fontWeight:700, fontFamily:'inherit', background:'transparent', border:'1px solid #1e2d3d', color:'#94a3b8', cursor:'pointer' }}>
                      📋 Copiar
                    </button>
                    <button aria-label="Cerrar" onClick={() => setLinkListo(null)} title="Cerrar"
                      style={{ flexShrink:0, padding:'7px 8px', borderRadius:7, fontSize:12, background:'transparent', border:'1px solid #1e2d3d', color:'#7c8ba1', cursor:'pointer' }}>✕</button>
                  </div>
                  {!windowOpen && <div style={{ marginTop:6, fontSize:11, color:'#f59e0b' }}>Ventana de 24 h cerrada: este texto no se puede mandar suelto.</div>}
                  {linkListo.estado === 'error' && <div style={{ marginTop:6, fontSize:11, color:'#f87171' }}>⚠️ No salió. Reintenta o cópialo.</div>}
                </div>
              )}
            </div>

            </>) : (<>
            {/* HISTORIAL DE PEDIDOS */}
            <div style={{ padding:'10px 12px', borderTop:'1px solid #111c2a', background:'#0a1019' }}>
              <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                <p style={{ fontSize:11, color:'#60a5fa', fontWeight:700, letterSpacing:'.08em', margin:0, display:'flex', alignItems:'center', gap:6 }}>
                  📦 HISTORIAL DE PEDIDOS
                  {historial?.totalPedidos > 0 && (historial.totalPedidos >= 3 || historial.totalGastado >= 80) && (
                    <span style={{ fontSize:11, background:'rgba(245,158,11,.15)', color:'#f59e0b', border:'1px solid rgba(245,158,11,.35)', borderRadius:10, padding:'1px 6px', fontWeight:800 }}>⭐ VIP</span>
                  )}
                </p>
                <span
                  onClick={() => loadHistorial(activeConv.telefono, contactInfo?.idVenta)}
                  title="Recargar historial"
                  style={{ marginLeft:'auto', color:'#7c8ba1', fontSize:12, cursor:'pointer', padding:'0 2px', lineHeight:1 }}
                >🔄</span>
              </div>

              <div style={{ marginTop:8 }}>
                {historial === null && !histError ? (
                  <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                    {[0, 1].map(i => (
                      <div key={i} style={{ height:38, borderRadius:8, background:'#0d1828', border:'1px solid #162030', opacity:.6, animation:'pulse 1.2s infinite' }} />
                    ))}
                  </div>
                ) : histError ? (
                  <div style={{ fontSize:12, color:'#7c8ba1', padding:'4px 0' }}>
                    No se pudo cargar el historial.{' '}
                    <button onClick={() => loadHistorial(activeConv.telefono, contactInfo?.idVenta)}
                      style={{ background:'transparent', border:'none', color:'#60a5fa', cursor:'pointer', fontSize:12, padding:0, textDecoration:'underline', fontFamily:'inherit' }}>Reintentar</button>
                  </div>
                ) : !historial || historial.totalPedidos === 0 ? (
                  <div style={{ fontSize:12, color:'#94a3b8', padding:'7px 9px', background:'rgba(96,165,250,.06)', border:'1px solid rgba(96,165,250,.18)', borderRadius:7 }}>
                    Cliente nuevo ✨ — sin pedidos previos
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize:12, color:'#94a3b8', marginBottom:7 }}>
                      {historial.totalPedidos} pedido{historial.totalPedidos === 1 ? '' : 's'} · <strong style={{ color:'#10b981' }}>${historial.totalGastado.toFixed(2)}</strong> total
                    </div>
                    <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                      {historial.pedidos.map(p => (
                        <PedidoCard key={p.id} p={p} onVer={setVerPedidoId}
                          onEnviar={onEnviarHojaPedido ? enviarHojaDesdeHistorial : null}
                          puedeEnviar={!!windowOpen && hojaEnvio?.estado !== 'enviando'}
                          envio={hojaEnvio?.id === p.id && hojaEnvio?.tel === activeConv?.telefono ? hojaEnvio : null} />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* 🤖 GASTO DE IA: solo aparece si MANDI ya gastó algo en este chat. */}
            <ConsumoIA telefono={activeConv.telefono} />

            {/* NOTAS DEL VENDEDOR — varias por chat, cada una con su fecha */}
            <div style={{ padding:'10px 12px 16px', borderTop:'1px solid #111c2a', marginTop:8, background:'#0a1019' }}>
              <p style={{ fontSize:11, color:'#f59e0b', fontWeight:700, letterSpacing:'.08em', margin:'0 0 6px' }}>
                📝 NOTAS
              </p>
              {/* El "📄 Ver pedido" de una nota abre el pedido acá mismo, por
                  el MISMO camino que el "Ver →" del historial: antes era un
                  enlace y te sacaba del inbox a otra pestaña. */}
              <Notas telefono={activeConv.telefono} refrescar={notasRefrescar} onVerPedido={setVerPedidoId} />
            </div>

            </>)}

            </div>)}{/* fin del envoltorio que se esconde con el manual abierto */}
          </div>
        )}

        {/* ═══════════ TIENDA: CATÁLOGO SHOPIFY ═══════════ */}
        {tabActiva === 'tienda' && (
          <div style={{ display:'flex', flexDirection:'column', minHeight:'100%' }}>
            {/* Selector de fuente + buscador */}
            <div style={{ position:'sticky', top:0, zIndex:2, padding:'10px 12px', background:'#07111d', borderBottom:'1px solid #111c2a' }}>
              <div style={{ display:'flex', gap:6, marginBottom:8 }}>
                {[{ id:'shopify', label:CATALOGO_LABEL, icon:'🛍️' }, { id:'sucursal', label:'Sucursal', icon:'🏬' }].map(f => {
                  const on = fuente === f.id
                  return (
                    <button key={f.id} onClick={() => setFuente(f.id)}
                      style={{ flex:1, padding:'6px 8px', borderRadius:8, fontSize:12, fontWeight:800, cursor:'pointer', fontFamily:'inherit',
                        border:`1px solid ${on ? 'rgba(37,211,102,.5)' : '#1e2d3d'}`,
                        background: on ? 'rgba(37,211,102,.12)' : 'transparent',
                        color: on ? '#25d366' : '#7c8ba1', transition:'all .15s' }}>
                      {f.icon} {f.label}
                    </button>
                  )
                })}
              </div>
              <div style={{ position:'relative' }}>
                <span style={{ position:'absolute', left:9, top:'50%', transform:'translateY(-50%)', fontSize:12, color:'#7c8ba1' }}>🔍</span>
                <input value={prodQuery} onChange={e => setProdQuery(e.target.value)} placeholder="Buscar producto…"
                  style={{ width:'100%', background:'#111c2a', border:'1px solid #1e2d3d', borderRadius:8, color:'#e2e8f0', fontSize:12, padding:'7px 28px 7px 28px', outline:'none', fontFamily:'inherit' }}
                  onFocus={e => e.target.style.borderColor='#25d366'} onBlur={e => e.target.style.borderColor='#1e2d3d'} />
                {prodQuery && (
                  <button onClick={() => setProdQuery('')} style={{ position:'absolute', right:6, top:'50%', transform:'translateY(-50%)', background:'transparent', border:'none', color:'#7c8ba1', fontSize:12, cursor:'pointer', padding:'2px 4px' }}>✕</button>
                )}
              </div>
              {productos !== null && (
                <div style={{ display:'flex', alignItems:'center', gap:6, marginTop:5 }}>
                  <span style={{ fontSize:11, color:'#7c8ba1' }}>{productosFiltrados.length} producto{productosFiltrados.length === 1 ? '' : 's'}</span>
                  <span onClick={() => setProdCache(prev => { const n = { ...prev }; delete n[fuente]; return n })} title="Recargar catálogo" style={{ marginLeft:'auto', color:'#7c8ba1', fontSize:12, cursor:'pointer', padding:'0 2px', lineHeight:1 }}>🔄</span>
                </div>
              )}
            </div>

            {/* Contenido */}
            {productos === null ? (
              // Skeleton
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, padding:'10px 12px' }}>
                {[0,1,2,3].map(i => (
                  <div key={i} style={{ borderRadius:9, overflow:'hidden', border:'1px solid #162030' }}>
                    <div style={{ width:'100%', aspectRatio:'1 / 1', background:'#0d1828', opacity:.6, animation:'pulse 1.2s infinite' }} />
                    <div style={{ height:34, background:'#0a1019' }} />
                  </div>
                ))}
              </div>
            ) : productosFiltrados.length === 0 ? (
              <div style={{ fontSize:12, color:'#94a3b8', textAlign:'center', padding:'26px 16px' }}>
                {prodQuery ? `Sin resultados para “${prodQuery}”` : 'No hay productos en el catálogo'}
              </div>
            ) : (
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, padding:'10px 12px 16px' }}>
                {productosFiltrados.map(p => (
                  <ProductCard
                    key={p.id}
                    p={p}
                    windowOpen={windowOpen}
                    sending={prodSending[p.id] || null}
                    onSendFoto={sendProductoFoto}
                    onSendInfo={sendProductoInfo}
                  />
                ))}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  )
}
