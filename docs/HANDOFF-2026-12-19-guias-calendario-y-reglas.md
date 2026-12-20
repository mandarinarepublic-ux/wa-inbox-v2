# HANDOFF 19-dic-2026 — 🚚 GUÍAS: calendario en el CRM, reglas nuevas y revisión de pendientes

Continúa `HANDOFF-2026-10-09-guias-servientrega.md`. Sin nombres ni celulares a propósito:
se buscan por el número de guía o de pedido.

## Hecho (todo en producción)

**CRM** (`/dashboard/guias`, hasta `3ed341ef`)
- Calendario del mes con resumen por día y filtro de mes; la foto se carga solo al abrir la guía.
  Colores: Mandarina, IND y sin asignar.
- Botón **WhatsApp**: muestra el mensaje y luego lo envía. Plantilla `guia_enviada` aprobada por
  Meta en MANDI y en IND.
- Sin asignar: motivo claro + check (nombre n de m, celular, cédula, % de dirección) + buscador.

**Inbox MANDI** (hasta `3264b36`; aquí viven las reglas: `lib/guias-servientrega.js`,
`lib/guias-registro.js`, `lib/guias-pruebas.js`)
- Lector de fotos nuevo: celular correcto en 85 de 90 fotos (antes 52).
- **Una guía no puede ir a un pedido creado después** (regla de Rodrigo). Automática, propuesta y
  manual. Se compara por día de Ecuador: el mismo día vale.
- `fechaCreible`: el lector leía "01-Nov" por "11-Nov". 6 guías corregidas en la base.
- La línea ENVIO del pedido ya no cuenta como prenda sin terminar (`esLineaDeEnvio`).
- Con prendas de verdad sin terminar, asignar la guía no cierra el pedido.

**Datos de hoy:** 23 guías asignadas (14 + 6 + 3) y 6 pedidos ya despachados pasados a COMPLETADO
(IND-XAV-6973, 6878, 6893, 6582, 6590, 6821). Quedan **29 sin asignar**.

## Pendiente (lo decide Rodrigo)
1. **9037663773**: parece de un pedido de ~32 prendas cerrado por chat el 6-nov que no aparece en el
   CRM. Preguntar a Xavier. No es IND-XAV-6183 (ese se recibió en octubre).
2. **9038110090** → cuadra con IND-WEB-6900, retenido porque el pago no está confirmado.
3. **9038029093 → IND-XAV-6731 y 9038068824 → IND-XAV-6940**: propuesta, falta su sí. Y ver si
   IND-XAV-6934 duplica al 6731 (mismas 10 prendas, las dos tandas marcadas LISTO).
4. **16** cuyo pedido ya tiene otra guía (reenvío, cambio o segundo paquete): no tocar sin preguntar.
5. **9 sin cliente en el CRM**: 9037627709, 9037592418, 9037485951, 9037482057, 9037448911,
   9037328469, 9037328406, 9037166286, 9036835670.
6. **5 ya asignadas que incumplen la regla de fecha**, sin tocar: 9037498524 → MAN-AND-7333 (un mes
   de diferencia, la más rara), 9037166317 → IND-CLV-6566, 9037549282 → MAN-AND-6802,
   9036931680 → IND-CLV-6430, 9036612527 → MAN-AND-6284.

## Sin probar
- Envío real del WhatsApp de la guía a un cliente.
- El bloqueo por fecha al asignar a mano, en vivo (sí en pruebas automáticas).
- La pantalla de Guías en celular.

## Ojo
- El CRM no asigna por su cuenta: `POST /api/guias {accion:'asignar'}` le pasa la orden al inbox.
- Nada corre solo: los pendientes se repasan al tocar «Procesar guías».
- La línea ENVIO tampoco frena ya el paso a DESPACHO en el CRM (`lib/todosListos.js`, `5e886ed7`). De los
  21 pedidos trabados, 2 pasaron a COMPLETADO y 17 a DESPACHO; faltan IND-XAV-6731 y 6934 (punto 3).
  Erika debe decir cuáles de los 17 ya se entregaron: 9 estaban listos hace más de dos semanas.
