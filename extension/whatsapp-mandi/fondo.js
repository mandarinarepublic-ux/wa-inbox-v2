// Pasa a la pestaña de WhatsApp Web ya abierta (la última que usaste) y ahí abre el
// chat de Mandi con la respuesta empezada. Si no hay ninguna, abre una sola.
// No corre nada dentro de WhatsApp: no lee los chats y no envía. El enviar siempre
// lo da Rodrigo.
const WHATSAPP = 'https://web.whatsapp.com/'
const MANDI = '593983745757'
// Solo lo que arma el botón: la página no puede hacer escribir otra cosa.
const PERMITIDO = /^(RESPUESTA C\d+|PAGO P\d+): (confirmado)?$/

async function irAWhatsApp(texto) {
  const chat = `${WHATSAPP}send?phone=${MANDI}${PERMITIDO.test(texto) ? `&text=${encodeURIComponent(texto)}` : ''}`
  const abiertas = await chrome.tabs.query({ url: WHATSAPP + '*' })
  if (!abiertas.length) { await chrome.tabs.create({ url: chat }); return }
  const [tab] = abiertas.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
  // Se CARGA el chat en la pestaña (WhatsApp se recarga unos segundos). Tocar un
  // enlace adentro para no recargar no sirvió: con la cuenta conectada no abre el chat.
  await chrome.tabs.update(tab.id, { active: true, url: chat })
  const ventana = await chrome.windows.get(tab.windowId)
  await chrome.windows.update(tab.windowId, ventana.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true })
}

chrome.runtime.onMessage.addListener((m) => {
  if (m?.accion === 'ir-a-whatsapp') irAWhatsApp(String(m.texto || ''))
})
