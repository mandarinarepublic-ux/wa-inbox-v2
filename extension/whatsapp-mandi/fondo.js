// Pasa a la pestaña de WhatsApp Web ya abierta (la última que usaste), SIN recargarla.
// Si no hay ninguna, abre una sola, ya en el chat de Mandi.
// ☠️ No cargar /send?phone=… en una pestaña abierta: recarga WhatsApp entero y Rodrigo
// no lo quiere (29-dic-2026, pierde tiempo en cada respuesta). Tocar ese enlace adentro
// tampoco sirvió: con la cuenta conectada no abre el chat.
// No corre nada dentro de WhatsApp: no lee los chats y no envía.
const WHATSAPP = 'https://web.whatsapp.com/'
const MANDI = '593983745757'

async function irAWhatsApp() {
  const abiertas = await chrome.tabs.query({ url: WHATSAPP + '*' })
  if (!abiertas.length) { await chrome.tabs.create({ url: `${WHATSAPP}send?phone=${MANDI}` }); return }
  const [tab] = abiertas.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
  await chrome.tabs.update(tab.id, { active: true })
  const ventana = await chrome.windows.get(tab.windowId)
  await chrome.windows.update(tab.windowId, ventana.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true })
}

chrome.runtime.onMessage.addListener((m) => {
  if (m?.accion === 'ir-a-whatsapp') irAWhatsApp()
})
