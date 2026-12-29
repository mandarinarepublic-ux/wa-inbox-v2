// Corre solo en el inbox. Avisa que la extensión está puesta y espera el clic
// (components/PendientesMandi.jsx dispara `mandi:ir-a-whatsapp`).
document.documentElement.dataset.extensionWhatsapp = chrome.runtime.getManifest().version
document.addEventListener('mandi:ir-a-whatsapp', (e) => {
  // Al actualizar o quitar la extensión, esta copia queda huérfana hasta refrescar.
  if (!chrome.runtime?.id) { delete document.documentElement.dataset.extensionWhatsapp; return }
  chrome.runtime.sendMessage({ accion: 'ir-a-whatsapp', texto: String(e.detail || '') }).catch(() => {})
})
