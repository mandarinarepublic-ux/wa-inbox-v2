// Corre solo en los dos inbox (MANDI e IND). Avisa que la extensión está puesta y espera el clic
// (components/PendientesMandi.jsx dispara `mandi:ir-a-whatsapp`).
document.documentElement.dataset.extensionWhatsapp = chrome.runtime.getManifest().version
document.addEventListener('mandi:ir-a-whatsapp', (e) => {
  // Al actualizar o quitar la extensión, esta copia queda huérfana hasta refrescar.
  if (!chrome.runtime?.id) { delete document.documentElement.dataset.extensionWhatsapp; return }
  // Vuelve solo el resultado y cuentas, sin nombres de chats: la cajita avisa si no lo encontró.
  chrome.runtime.sendMessage({ accion: 'ir-a-whatsapp', nombre: String(e.detail || '') })
    .then((r) => {
      document.documentElement.dataset.extensionResultado = JSON.stringify(r || null)
      document.dispatchEvent(new Event('mandi:resultado'))
    })
    .catch(() => {})
})
