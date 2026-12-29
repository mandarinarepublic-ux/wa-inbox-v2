// Pasa a la pestaña de WhatsApp Web ya abierta (la última que usaste) y ahí abre el
// chat de Mandi con la respuesta empezada. Si no hay ninguna, abre una sola.
// Dentro de WhatsApp hace UNA cosa: tocar el enlace a ese chat. No lee nada y no
// envía: el enviar siempre lo da Rodrigo.
const WHATSAPP = 'https://web.whatsapp.com/'
const MANDI = '593983745757'
// Solo lo que arma el botón: la página no puede hacer escribir otra cosa.
const PERMITIDO = /^(RESPUESTA C\d+|PAGO P\d+): (confirmado)?$/

// Se toca un enlace en vez de cambiar la dirección de la pestaña: si WhatsApp lo
// atiende por dentro, no se recarga; si no, el enlace carga ese mismo chat.
function tocarEnlace(url) {
  const a = document.createElement('a')
  a.href = url
  a.style.display = 'none'
  ;(document.querySelector('#app') || document.body).append(a)
  a.click()
  a.remove()
}

async function irAWhatsApp(texto) {
  const chat = `${WHATSAPP}send?phone=${MANDI}${PERMITIDO.test(texto) ? `&text=${encodeURIComponent(texto)}` : ''}`
  const abiertas = await chrome.tabs.query({ url: WHATSAPP + '*' })
  if (!abiertas.length) { await chrome.tabs.create({ url: chat }); return }
  const [tab] = abiertas.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
  await chrome.tabs.update(tab.id, { active: true })
  const ventana = await chrome.windows.get(tab.windowId)
  await chrome.windows.update(tab.windowId, ventana.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true })
  // Una pestaña dormida por Chrome no puede correr nada: se carga directo en el chat.
  try {
    if (tab.discarded) throw new Error('dormida')
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: tocarEnlace, args: [chat] })
  } catch { await chrome.tabs.update(tab.id, { url: chat }) }
}

chrome.runtime.onMessage.addListener((m) => {
  if (m?.accion === 'ir-a-whatsapp') irAWhatsApp(String(m.texto || ''))
})
