// Pasa a la pestaña de WhatsApp Web ya abierta (la última que usaste). Si no hay
// ninguna, abre una sola. El permiso de web.whatsapp.com es para ENCONTRAR la
// pestaña: esta extensión no corre nada dentro de WhatsApp ni lee los chats.
const WHATSAPP = 'https://web.whatsapp.com/'

async function irAWhatsApp() {
  const abiertas = await chrome.tabs.query({ url: WHATSAPP + '*' })
  if (!abiertas.length) {
    await chrome.tabs.create({ url: WHATSAPP })
    return 'nueva'
  }
  const [tab] = abiertas.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
  await chrome.tabs.update(tab.id, { active: true })
  const ventana = await chrome.windows.get(tab.windowId)
  await chrome.windows.update(tab.windowId, ventana.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true })
  return 'abierta'
}

chrome.runtime.onMessage.addListener((m, _quien, responder) => {
  if (m !== 'ir-a-whatsapp') return
  irAWhatsApp().then(responder, (e) => responder('error: ' + e.message))
  return true
})
