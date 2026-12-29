# HANDOFF 29-dic-2026 — 🙋 Tabla de consultas, extensión de WhatsApp y botón Descartar

Vale para los DOS inbox (gemelo en `ind-inbox-next`). Sin nombres ni celulares a propósito: se buscan por código
en `inbox.consultas_mandi`.

## Qué es
La ronda (Loop) pregunta por WhatsApp y además deja una tarjeta en el inbox. MANDI: pestaña
**MANDI PREGUNTA**, decide Rodrigo. IND: pestaña **CONSULTAS**, decide Xavier. La tabla solo informa:
**se responde siempre por WhatsApp** y la tarjeta sale sola al responder. Lo único que se decide en la
página es 🗑️ Descartar.

## Hecho (todo en producción)
MANDI hasta `ced6799`, IND hasta `ed038e0`.
- **Tabla** `inbox.consultas_mandi`, una para las dos marcas (columna `cuenta`). Códigos corridos
  C700…/P200… compartidos, por eso saltan. SQL en `wa-inbox-next/docs/sql/2026-12-28-*` y `2026-12-29-*`.
- **Estados:** ABIERTA → RESPONDIDA (la ronda ejecutó y cerró) o DESCARTADA (botón, con "¿Quitarla sin
  responder?"). Descartar NO confirma nada; la ronda la ve 48 h en su `lista`. No hay deshacer: volver
  `estado` a ABIERTA en la base.
- **En la compu** el botón copia la referencia (`RESPUESTA C701: `). Con la **extensión** (1.5.0) pasa a la
  pestaña de WhatsApp ya abierta y hace clic en el chat, **sin recargar** (Rodrigo no acepta recargas).
- **Cajita:** cada persona escribe cómo tiene guardado el contacto; vive en su navegador.

## Dónde está
| Qué | Archivo |
|---|---|
| Pantalla (idéntica en los dos) | `components/PendientesMandi.jsx` |
| Reglas y `MARCA` (lo único distinto) | `lib/consultas-mandi.js` |
| Base / API (idénticos) | `lib/consultas-registro.js`, `app/api/consultas/route.js` |
| Extensión → zip descargable | `extension/whatsapp-mandi/` → `scripts/empacar-extension.py` → `public/extension-whatsapp.zip` |
| Ronda MANDI | `~/.claude/skills/ronda-inbox/scripts/consultas.mjs` (VPS) |
| Ronda IND | `ind-inbox-next/public/consultas-loop.js`, desde la pestaña del inbox |

## Trampas
- ☠️ Parche x2: los archivos "idénticos" se copian; `lib/consultas-mandi.js` se edita en cada repo.
- ☠️ Si se toca la extensión: subir la versión en `manifest.json` **y** en `VERSION_EXTENSION`, copiar la
  carpeta al otro repo y empacar en los dos.
- ☠️ La ronda de IND no tiene `INBOX_API_TOKEN` en el VPS: por eso usa el módulo de la pestaña. Si ese
  módulo cambia, hay que recargarle la pestaña.
- ☠️ Los `SKILL.md` de las rondas en el VPS tienen aprendizajes que la laptop NO: insertar líneas, nunca
  copiarlos encima.
- WhatsApp cerrado (24 h): la tarjeta queda, el mensaje no sale; luego `reenviar`.
- Si contesta sin citar ni poner el código, la tarjeta sigue hasta que la ronda la lea y la cierre.

## Probado
Descartar en producción en los dos inbox con tarjetas de prueba (C99901 y C99902, descartadas). En IND,
dos pagos reales (P200 y P201): confirmados por WhatsApp, pedido creado y tarjeta cerrada.

## Falta
- Ver la extensión 1.5.0 y la cajita en el Chrome real de Xavier (Rodrigo le cuenta) y en el de Rodrigo
  (tocar ↻). La versión anterior sí la confirmó Rodrigo.
- Mirar las dos pestañas en un celular real.
- Al 29-dic en la mañana había tarjetas abiertas en las dos cuentas: verlas en la pestaña, cambian a cada rato.
- La ronda de IND tiene 4 preguntas esperando a Rodrigo en su terminal: actualizar respuestas rápidas y
  flujos con la pauta nueva de Xavier, dos carritos sin pagar y confirmar IND-WEB-7594.
