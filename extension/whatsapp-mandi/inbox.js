// Corre solo en el inbox. Avisa que la extensión está puesta y espera el clic
// (components/PendientesMandi.jsx dispara `mandi:ir-a-whatsapp`).
document.documentElement.dataset.extensionWhatsapp = chrome.runtime.getManifest().version
document.addEventListener('mandi:ir-a-whatsapp', () => {
  // Al actualizar o quitar la extensión, esta copia queda huérfana hasta refrescar.
  if (!chrome.runtime?.id) { delete document.documentElement.dataset.extensionWhatsapp; return }
  // El resultado queda en la página solo para diagnosticar (cuentas, sin nombres).
  chrome.runtime.sendMessage({ accion: 'ir-a-whatsapp' })
    .then((r) => { document.documentElement.dataset.extensionResultado = JSON.stringify(r || null) })
    .catch(() => {})
})
