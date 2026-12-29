// Pasa a la pestaña de WhatsApp Web ya abierta (la última que usaste), SIN recargarla.
// Si no hay ninguna, abre una sola, ya en el chat.
// ☠️ No cargar /send?phone=… en una pestaña abierta: recarga WhatsApp entero y Rodrigo
// no lo quiere (29-dic-2026, pierde tiempo en cada respuesta). Tocar ese enlace adentro
// tampoco sirvió: con la cuenta conectada no abre el chat.
// Dentro de WhatsApp hace UNA cosa (`abrirChat`): buscar en la lista el chat con el NOMBRE
// que cada quien guardó en la cajita del inbox, y hacerle clic. No lee mensajes, no escribe y no envía.
const WHATSAPP = 'https://web.whatsapp.com/'
// Desde qué inbox se tocó el botón → a qué número se responde.
const NUMEROS = {
  'https://inbox.apps.mandarinaec.com': '593983745757',       // MANDI
  'https://ind-inbox.apps.mandarinaec.com': '593999953326',   // IND
}

// Corre en la pestaña de WhatsApp. Ante la duda (ninguno o varios con ese nombre) no
// toca nada. Devuelve solo cuentas, nunca nombres de otros chats.
async function abrirChat(nombre) {
  const limpio = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
  const buscado = limpio(nombre)
  const abierto = () => [...document.querySelectorAll('#main header span')].some(s => limpio(s.textContent) === buscado)
  if (abierto()) return { resultado: 'ya-abierto' }
  const lista = document.querySelector('#pane-side')
  if (!lista) return { resultado: 'sin-lista' }
  // ☠️ Solo el PRIMER título de cada fila, que es el nombre. La vista previa del último
  // mensaje también lleva `title`: un cliente que escriba este nombre no debe coincidir.
  const filas = [...lista.querySelectorAll('[role="listitem"], [role="row"]')]
  const titulos = [...new Set(filas.map(f => f.querySelector('span[title]')).filter(Boolean))]
  const iguales = titulos.filter(s => limpio(s.title) === buscado)
  if (iguales.length !== 1) return { resultado: 'no-encontrado', filas: filas.length, titulos: titulos.length, coinciden: iguales.length }
  const [chat] = iguales
  const r = chat.getBoundingClientRect()
  const donde = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }
  chat.dispatchEvent(new PointerEvent('pointerdown', { ...donde, buttons: 1 }))
  chat.dispatchEvent(new MouseEvent('mousedown', { ...donde, buttons: 1 }))
  chat.dispatchEvent(new PointerEvent('pointerup', donde))
  chat.dispatchEvent(new MouseEvent('mouseup', donde))
  chat.dispatchEvent(new MouseEvent('click', donde))
  for (let i = 0; i < 15; i++) {
    if (abierto()) return { resultado: 'abierto' }
    await new Promise(ok => setTimeout(ok, 100))
  }
  return { resultado: 'clic-sin-efecto', titulos: titulos.length }
}

async function irAWhatsApp(numero, nombre) {
  const abiertas = await chrome.tabs.query({ url: WHATSAPP + '*' })
  if (!abiertas.length) { await chrome.tabs.create({ url: `${WHATSAPP}send?phone=${numero}` }); return { resultado: 'pestaña-nueva' } }
  const [tab] = abiertas.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
  await chrome.tabs.update(tab.id, { active: true })
  const ventana = await chrome.windows.get(tab.windowId)
  await chrome.windows.update(tab.windowId, ventana.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true })
  if (!nombre) return { resultado: 'sin-nombre' }
  const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: abrirChat, args: [nombre] })
  return r?.result
}

chrome.runtime.onMessage.addListener((m, quien, responder) => {
  if (m?.accion !== 'ir-a-whatsapp') return
  const numero = NUMEROS[new URL(quien.url).origin]
  if (!numero) return
  irAWhatsApp(numero, String(m.nombre || '').trim().slice(0, 80)).then(responder, (e) => responder({ resultado: 'error', motivo: e.message }))
  return true
})
