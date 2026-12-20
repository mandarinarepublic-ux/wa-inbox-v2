---
name: inbox-mandarina
description: Se usa al tocar, diagnosticar o auditar los inbox de WhatsApp (wa-inbox-next/wa-inbox-v2 para MANDI, ind-inbox-next/ind-inbox-v2 para IND) — mensajes, bandejas, canales, adjuntos, pauta/referral, webhook de Meta, plantillas y ventana de 24h. También cuando un cliente "no aparece", cuando un mensaje se ve vacío o raro, cuando algo llegó por WhatsApp y no está en la base, o antes de cambiar cómo se leen o se guardan los mensajes.
---

# Los inbox de WhatsApp (IND y MANDI)

> ⚠️ **Este archivo está ESPEJADO en tres lugares** y hay que actualizar los tres:
> `~/.claude/skills/inbox-mandarina/`, `wa-inbox-next/.claude/skills/inbox-mandarina/`
> e `ind-inbox-next/.claude/skills/inbox-mandarina/`. Las copias de los repos viajan
> con el código (celular, otra máquina, el resto del equipo); la de `~` es la que
> funciona cuando la sesión arranca fuera del repo. Mismo trato que un parche: x2, +1.

## Lo primero: son UNA app en DOS repos

`wa-inbox-next` (MANDI) e `ind-inbox-next` (IND) son el mismo producto con dos
caras. Comparten la base (`mandarina-DATA`, schema `inbox`, separados por la
columna `cuenta`) y **divergen en el código**: los archivos no son idénticos, así
que un parche se aplica DOS VECES y a mano.

- **Parches → x2.** Verifica el ancla en cada repo; puede estar en otra línea **o con otro nombre**.
- **Migraciones → x1.** La base es una sola. Registrar en `supabase_migrations.schema_migrations`, nunca en `public`.
- **Paletas distintas:** MANDI usa verde WhatsApp (`#25d366`); IND usa crema/negro (el objeto `C` en `components/Components.jsx`).

⚠️ **Otro que ya divergió (oct-2026):** `lib/grupos-respuestas.js` tiene 3 grupos en MANDI
(Datos · Productos · Tallas) y 4 en IND (+ 📦 Postventa). Mismo archivo, distinto contenido.

☠️ **Ejemplo real de que los nombres divergen:** el filtro de "¿hay algo que
pintar?" se llama **`esPintable` en MANDI** y **`pintable` en IND**. Es la misma
función y es la que más veces ha escondido clientes. Nunca copies un parche entre
repos sin abrir el archivo destino.

> 📍 **En qué punto están HOY: el `docs/HANDOFF-*.md` más reciente del repo.** Esta
> skill explica las trampas permanentes; el handoff dice qué se desplegó, qué
> quedó pendiente y con qué cifras. Léelos juntos.

---

## ☠️ Las trampas que YA volvieron

Cada una de estas costó mensajes de clientes reales. No son hipótesis.

### 1. El filtro que esconde clientes — volvió CUATRO veces

`esPintable` en MANDI / `pintable` en IND (`lib/inbox-supabase.js`) descarta lo que
"no tiene nada que pintar".
Cuatro veces se comió conversaciones enteras: fotos sin caption → notas de voz →
`order`/`unsupported`/`system` → `reaction`/`edit`/`revoke`/`contacts`. Medido:
**126 clientes sin una sola respuesta en un mes.**

**La regla, no la lista.** El `default` de `contenidoTipoEspecial`
(`lib/wa-mensaje.js`) manda cualquier tipo desconocido a `💬 Mensaje (tipo)`:
visible Y diagnosticable. Hay una prueba con un tipo INVENTADO que se cae si
alguien repone una lista blanca.

> **"Sin texto" nunca significa "no pasó nada".** Si vas a escribir una lista de
> tipos permitidos, para: la pregunta correcta es cuál es el default seguro.

### 2. PostgREST corta en 1000 filas — y no avisa

**Ignora un `.limit()` mayor en silencio.** Mordió dos veces el mismo archivo;
la segunda dejó **1.391 conversaciones invisibles** (la cabecera decía 113 y la
bandeja mostraba 34).

Usa `paginarLimite` (`lib/inbox-supabase.js`). Al paginar, **ordena por algo
TOTAL**: `fecha` empata y se pierden filas.

⚠️ Al encontrar uno, **revisa TODOS los lectores del archivo** — la primera vez
solo se arregló uno y el otro siguió roto meses.

### 3. Lecturas de Supabase congeladas en Next

Sin `cache: 'no-store'`, el cliente devuelve siempre la primera respuesta GET.
Costó **7 diagnósticos equivocados**.

> Si una lectura no cuadra con la base **pero los updates sí llegan**, sospecha
> del transporte antes que de la lógica.

### 4. La regla de canal

**El canal sale de la CONVERSACIÓN ABIERTA, jamás de la pestaña.** Y el filtro por
número es de los **MENSAJES**, nunca de la **AGENDA**.

**Solo un ENTRANTE dice por dónde habla el cliente** (`lib/bandeja.js`); un
saliente dice por dónde hablamos nosotros, que no sirve para decidir por dónde
responder.

⚠️ El primer intento de esto se revirtió: degradó el inbox a 3 lecturas de 1.642
filas por ciclo y mandaba a otra pestaña en cada clic.

### 5. Meta manda el mismo mensaje DOS veces (sep-2026)

Mismo wamid: primero un placeholder `unsupported`, **~0,4 s después** el mensaje
real con su texto y su referral de pauta. Con `ignoreDuplicates: true` **ganaba el
que llegaba primero**, que es el peor: 135 mensajes quedaron como "no podemos
mostrar" y 128 perdieron el anuncio del que venía el cliente.

⚠️ **Quitar `ignoreDuplicates` crea el bug al revés** (un placeholder tardío
pisando el bueno) — ese camino existe: en IND el real llegó primero en 20 de 139.
**La regla no es "gana el último", es "gana el que tiene contenido"**
(`lib/reentrega.js`).

☠️ Y un parche de reentrega **nunca** toca `telefono`, `conversacion_id`, `fecha`
ni `direccion`: arrastrarlos mueve el mensaje de chat o de bandeja.

### 6. La bandeja se arma de TRES fuentes y una no pasa por el backend (sep-2026)

En la pestaña de REPUBLIC aparecía el chat de una clienta que **solo había
escrito a MANDI**. Cero mensajes suyos por ese número, en `mensajes`, en
`bandeja` y en `lista_bandeja`. Y el backend filtra bien: `.eq('phone_id', canal)`.

`load()` mezcla **`rows` + `hilos` + `lista`**. El backend filtra `rows` y
`lista` por `phone_id`; **`hilos` —el caché de historiales— vive en el navegador
y no pasa por ningún filtro.** `buildConvs` crea fila para CUALQUIER teléfono que
reciba, así que un hilo viejo se convertía en una conversación de pleno derecho
en la pestaña equivocada.

> ☠️ **El pintado NO filtra por canal en ninguna parte.** `filtered` solo filtra
> por estado, temperatura o venta: confía en que el backend ya filtró. Si metes
> una fuente que el backend no vio, **el filtro sencillamente no existe**.

Y no se veía rara: la fila colada no trae `estadoBandeja` (eso solo lo da
`lista_bandeja`), así que `estadoFila` cae al estado **POR PERSONA** —que viaja
sin filtro de canal a propósito— y la conversación se sienta en una bandeja como
una más.

**El discriminador que ahorra horas:**

| Lo que ves | Dónde está |
|---|---|
| **UNA** conversación colada | el caché de hilos (guarda 5) |
| La columna **ENTERA** del otro número | el canal (`CANAL_ACTIVO`, la pestaña) |

La primera sesión persiguió `CANAL_ACTIVO` y no encontró disparador, porque no
era ahí: un canal equivocado te trae la lista completa del otro número, no una fila.

**Arreglado en el punto donde el dato SE USA**, no tapando rutas: el canal viaja
**pegado a la respuesta** del sync (`canalPedido`) en vez de releer `CANAL_ACTIVO`
después del `await`, que pudo moverse. Tapar rutas no servía — el caché se
limpiaba en UNA de las cuatro ramas de `cambiarLinea`, y además `cargarHilo`
escribe **después** de su `await`, así que un hilo en vuelo repuebla el caché ya
estando en la otra pestaña.

⚠️ **Y acá el parche NO es el mismo en los dos repos** (el ejemplo vivo de por qué
nunca se copia):

- **MANDI** — clave `${telefono}|${phoneId}` → se filtra por clave (`lib/hilos.js`).
- **IND** — clave **solo el teléfono** → `lib/hilos.js` no aplica; va guardia de
  canal en `cargarHilo` y `cargarMasHistorial`. Su `cambiarCanal` es una sola
  rama y siempre limpia, así que allá solo existía la carrera.

⚠️ **Por qué acá SÍ se puede filtrar fuerte, al revés que en `esPintable`:**
dejar un hilo afuera **nunca esconde una conversación**, porque `lista` trae todas
las del canal sobre todo el historial; lo único que se pierde es el historial ya
descargado, que se vuelve a bajar al abrir el chat. La pregunta de siempre —
**cuál es el default seguro en ESTA dirección**— acá se responde al revés.


### 7. Todo chat nuevo nacía con la IA PRENDIDA (sep-2026)

La regla "la IA arranca apagada" vivía en `registrarContactoEntrante`
(`modo_ia:'HUMANO'`)… pero el webhook **guarda el mensaje ANTES de registrar el
contacto**, y `getConvId` crea la fila solo con `cuenta + telefono`. La fila nacía
con el **default de la columna** (`'IA'`) y el registro posterior ya no la tocaba.
Medido en 14 días: MANDI 406/406, IND 1.048/1.055 nacidos en IA.

Arreglado con **migración** (default `'HUMANO'`), no en el webhook. Tres caminos
crean conversaciones (`getConvId`, `registrarContactoEntrante`,
`asegurarConversacionSaliente`): **el que gana es el primero que corre**, y ese
solo pone cuenta y teléfono. Cualquier regla de "cómo nace un chat" tiene que
estar en el default de la tabla o en `getConvId`, no en un paso posterior.

> Corolario para el cron de seguimientos: decidir por el **cortafuegos del
> NÚMERO + el chat** (`decidirIA`), nunca solo por `modoIA` del chat.

### 8. Un botón tocado parece un texto (sep-2026)

`extraer()` (`lib/wa-mensaje.js`) convierte un botón tocado (`interactive.button_reply`),
una respuesta de plantilla (`button`) y una ubicación en **`tipo:'texto'`**, con el
título o la dirección en `contenido`. Quien decide por `m.tipo === 'texto'` trata
"Sí, quiero" como si el cliente lo hubiera escrito.

- Para saber si ESCRIBIÓ, mirar el crudo: `m.raw?.type === 'text'`. Así se protege
  el disparador por palabra clave de FLUJOS.
- Para saber QUÉ botón tocó, el id está en `m.raw.interactive.button_reply.id`. Los
  botones que salen del inbox llevan ids `rc_1..rc_3` (`normalizarBotones`), que en
  el lienzo son los puertos `btn_1..btn_3`, con el mismo índice.

> `flujoEnCursoSiCorresponde` (webhook) es quien lee ese id para avanzar el flujo, en
> los DOS repos (IND lo recibió el 15-sep-2026). ⚠️ En IND corre en background y EN
> COLA POR CLIENTE (`colasAutomaticos`): su loop es el camino síncrono del 200 a Meta.

---

### 9. Meta no deja editar ni borrar lo ya enviado (sep-2026)

Verificado contra la documentación de la Cloud API antes de prometer nada:

- **No hay endpoint para editar** un mensaje que enviamos, ni para **borrarlo** ("eliminar para
  todos"). Solo enviar, reaccionar, marcar leído y el indicador de escribiendo.
- **Tampoco existe "reenviar"**: no hay bandera `forwarded`. Reenviar es mandar el MISMO contenido
  otra vez, como mensaje nuevo (`lib/reenvio.js`, 18-sep-2026).

⚠️ **Pero editar y borrar SÍ pasan del lado del cliente** y Meta los manda por webhook, solo en
coexistencia: editar hasta 15 min después, borrar hasta 2 días después. Medido en 60 días: IND
recibió **242 ediciones y 112 borrados**, y 35 ediciones salieron desde el celular. Hoy cada uno
entra como fila nueva ("✏️ Editó un mensaje" / "🚫 Eliminó un mensaje") y **el mensaje original se
queda con el texto viejo**: el inbox muestra algo que el cliente ya cambió.

> Al reenviar, el canal es el del chat DESTINO, nunca el de la pestaña ni el del chat de origen. Y un
> medio sin `mediaUrl` no se reenvía: su `mediaId` es de NUESTRO número.

### 10. Un cron que se llama a sí mismo por `req.url` rebota con 401 (sep-2026)

Vercel Cron invoca la dirección INTERNA del despliegue (`ind-inbox-v2-xxxx….vercel.app`),
que tiene la protección de Vercel prendida. Todo `fetch(`${new URL(req.url).origin}/api/saliente`)`
rebotaba con `401 Protected deployment` **antes de llegar a nuestro código**, y el cron
devolvía 200 igual. Resultado en IND: **cero seguimientos en toda la historia** (~40
rechazos por hora). MANDI tenía el mismo síntoma.

**Arreglo (IND, 22-sep-2026):** `lib/url-propia.js` → dominio de producción (o `INBOX_URL`),
con prueba que prohíbe volver a `req.url` en los crons. El webhook NO lo necesita: a él lo
llama Meta por el dominio público.

> Un 200 del cron no prueba que salió nada: mirar el CUERPO de la respuesta y los logs.

### 11. Dos cuentas de API no se pueden hablar: llega `unsupported` vacío (oct-2026)

Servientrega (593985009414) le escribe a MANDI y a IND desde un número de **API**. Los
107 mensajes que mandó entre jul y oct llegaron así, todos:

```
"type": "unsupported", "unsupported": { "type": "unknown", "raw_type": "unknown" },
"errors": [{ "code": 131051, "title": "Message type unknown" }]
```

Sin texto, sin foto, sin media id. **Meta no deja que una cuenta de API le escriba a
otra** (lo documentan HighLevel y DoubleTick: "API-to-API" → 131051), y **no hay
endpoint para pedir el contenido después**: lo único que existe es lo que Meta empuja
en el webhook. Prueba en casa: el número de MANDI le mandó 13 mensajes al 9804 de IND
y llegaron igual de vacíos.

- **No es un bug nuestro ni se arregla con código.** No gastar tiempo buscándolo.
- `raw_type: unknown` (no `image`) es la firma: si fuera una foto que no se pudo
  procesar, diría el tipo.
- Lo que SÍ llega bien es el **reenvío** desde un celular normal: la guía reenviada por
  Rodri VIP entra como foto + pie completo. Sobre eso está la sección 🚚 GUÍAS de MANDI
  (`docs/HANDOFF-2026-10-09-guias-servientrega.md`).
- La "prueba de los mensajes temporales" no aplica: un número de API no tiene esa opción.

> Antes de afirmar "Meta nos manda vacío", mirar el payload CRUDO en
> `inbox.webhook_eventos` (no lo guardado en `mensajes`) y confirmar que no llegó una
> segunda entrega con contenido (trampa #5).

### 12. Guías → CRM: en caso de duda NO se registra (oct-2026)

La sección 🚚 GUÍAS anota la guía en el pedido **y lo pasa a COMPLETADO**: un error se
paga caro. Regla de Rodrigo: *"en caso de duda no registres la guía, prefiero hacerlo
a mano"*. Solo se registra sola con celular exacto de UN cliente + nombre que no lo
contradice + UN pedido posible. Todo lo demás queda con pedido propuesto y botón
✅ Confirmar. **No relajar esta regla para "registrar más"** sin que Rodrigo lo pida.

- La guía **no imprime la cédula** (la llave real con el CRM): `cedulaValida` está lista
  por si un día aparece.
- `fecha_despacho` = la fecha IMPRESA en la guía (OCR). ☠️ Si no se pasa, la base pone
  `now()` = la hora del clic (pasó con las primeras 23).
- El CRM tiene celulares con un dígito cambiado respecto a la guía: el emparejado por
  nombre los encuentra, pero eso es justamente lo que queda "en duda".
- **19-dic-2026, reglas nuevas** (`lib/guias-lector.js`, `tests/guias-reglas-19dic.test.js`):
  el lector confundía el 9 con el 0; se relee SOLO el renglón del celular con el modelo
  `eng` y solo dígitos (de 52 a 85 aciertos en 90 fotos; con `spa` no sirve). Orden: cédula →
  celular exacto → celular 9/0 con nombre compatible → nombre (desempatan celular y
  dirección) → dirección. Desde el 9/0 en adelante, solo propone.
- Los pedidos se juzgan a la fecha de la GUÍA: nunca uno posterior, primero DESPACHO.
- ☠️ Con prendas sin terminar no se registra sola y, si se asigna a mano, el pedido **no**
  pasa a COMPLETADO (bitácora `ENVIO_PARCIAL`).
- Para releer una foto: `celular` y `destinatario` a null en `inbox.guias_servientrega` y
  «Procesar guías» (8 por vuelta).
- El check de las sin asignar (nombre n de m, celular, cédula, % de dirección) sale de
  `lib/guias-pruebas.js` y se guarda en `pruebas` (jsonb); el CRM solo lo pinta. Explica, no decide.
- **Una guía nunca va a un pedido creado DESPUÉS** (regla de Rodrigo, 19-dic-2026):
  `guiaAntesDelPedido`, por día de Ecuador (el mismo día vale). Bloquea la automática, la
  propuesta y la manual (`asignarGuia` responde con las dos fechas).
- ☠️ El lector leyó "01-Nov" donde decía "11-Nov" en 6 guías. `fechaCreible` contrasta con la
  guía del número anterior y la fecha del mensaje: los números de guía van en orden.
- La línea "ENVIO" del pedido nunca pasa a LISTO y **no es una prenda** (`esLineaDeEnvio`):
  hacía creer que faltaba algo por terminar.

### 13. Lo que se resuelve AL LEER solo existe en el HILO, no en el poll (oct-2026)

El nombre y la foto de un pedido del catálogo (`conPedidosResueltos`, `lib/inbox-supabase.js`)
y el producto de `referred_product` se resuelven al leer el **hilo**, que trae el crudo
(`raw`). El poll (`inbox-sync`, `COLS_MSG` sin `raw`) no puede. Y el hilo solo se leía **al
abrir el chat**: un pedido que llegaba con el chat ABIERTO se quedaba como
`1 × $35.00 (8063557763165)` hasta refrescar (20-oct, prueba de Rodrigo).

- Arreglado en los dos: un efecto en `App.jsx` relee el hilo **una vez por pedido** sin
  resolver (`pedidosPorResolver`: `lib/hilos.js` en MANDI, `lib/pedido-en-vivo.js` en IND).
  El `Set` evita releer en cada poll cuando un id no resuelve nunca (catálogos de IND).
- Diagnóstico rápido: si `inbox.catalogo_cache` no tiene ese `retailer_id`, el servidor **ni
  lo intentó** (el salto por `crm.productos_shopify` siempre guarda en la caché).
- ⚠️ `referred_product` que llega en vivo **sigue sin releer**: el poll no trae `raw`, así que
  el navegador no puede saber que el mensaje venía de una tarjeta. Se ve al reabrir el chat.
- Cualquier campo nuevo "resuelto al leer" tiene el mismo hueco: pensar cómo llega en vivo.

### 14. Hilo plegado por MES (oct-2026)

`lib/meses-chat.js` (`tramosPorMes`, idéntico en los dos repos) parte el hilo por mes: el
mes en curso **y el último con mensajes** van siempre abiertos (si no, un chat sin
movimiento este mes se abría vacío y parecía borrado). Los demás: línea
"▾ Mostrar septiembre 2026 · N mensajes". Estado en `mesesAbiertos` (clave
`tel|canal|AAAA-MM`, no se guarda: al refrescar todo vuelve a plegarse).

- Abrir/cerrar un mes usa el MISMO `anclaScrollRef` que el historial infinito, y el efecto
  que restaura el scroll depende de `[convs, mesesAbiertos]`. Sin eso la pantalla salta.
- ☠️ Mientras el mes más viejo está plegado, `handleMsgsScroll` **no** llama a
  `cargarMasHistorial` (`primerMesPlegadoRef`): con todo plegado el scroll queda siempre
  cerca del tope y se descargaría el chat entero, página tras página.
- Un mensaje sin fecha legible va con el tramo anterior: nunca se esconde solo.

### 15. `direccion='INTERNO'`: avisos que NO son del cliente ni nuestros (oct-2026)

El CRM (webhook de Shopify, `MANDARINACRM/lib/pedidoWebPendiente.js` +
`avisarPedidoEnInbox`) escribe DIRECTO en `inbox.mensajes` un aviso con
`direccion='INTERNO'`, `tipo='pedido_web'`, `wa_message_id='pedido_web_<order.id>'`
cuando entra un pedido web SIN PAGAR. Pone la bandeja en PENDIENTE a mano.

- ☠️ **Un mensaje sintético NUNCA va como ENTRANTE** si no lo escribió el cliente
  (`cambio-numero.js` sí lo hace, y es la excepción): `ultimo_entrante_at` abre una
  ventana de 24 h falsa → texto libre que Meta rechaza (131047) y sin botón de plantilla.
- Toda la base compara `= 'ENTRANTE'` / `= 'SALIENTE'`, así que un tercer valor queda
  fuera de conteos, embudo y `pagos_sin_pedido`. En el código, **cuidado con los
  ternarios** `=== 'SALIENTE' ? 'assistant' : 'user'`: tratan cualquier otra cosa como
  del cliente. Los del historial de la IA ya saltan INTERNO (`lib/inbox-supabase.js`,
  `app/api/conversacion/route.js`); uno nuevo tiene que hacer lo mismo.
- Se pinta con `AvisoInterno` (`components/Components.jsx`), devuelto por
  `MessageBubble` DESPUÉS de sus `useState`.
- IND: el botón «📋 Enviar plantilla» pedía `lastIncoming`; un chat creado por el CRM
  no tiene ninguno → ahora basta cualquier mensaje. MANDI ya usaba `lastMsg`.

---

### 16. La bandeja se escribe con `inbox.aplicar_mensaje`, no con update/upsert sueltos (nov-2026)

Desde el 20-nov-2026 `guardarMensajeSupabase` (los dos repos) aplica conversación +
bandeja con **una** RPC, `inbox.aplicar_mensaje`. `patchesDeMensaje` sigue decidiendo
QUÉ cambia (con pruebas); la base solo lo aplica. Lo que da la RPC y un upsert no:

- **Las horas no retroceden** (`greatest`): un mensaje tardío o una reentrega de Meta
  ya no baja el chat en la lista ni corre la ventana de 24 h.
- `conversaciones.phone_id` solo lo cambia un entrante **igual o más nuevo**.
- **El aviso de cambio de número archiva pero NUNCA saca de PENDIENTE**
  (`p_no_sacar_de_pendiente`, en el mismo UPDATE). Antes archivaba a ciegas y
  escondía a un cliente que ya había escrito.
- El aviso **no cuenta como entrante**: no abre la ventana (antes un vendedor podía
  mandar texto libre a un número abandonado → 131047 o a un desconocido).
- En el webhook el aviso se corta **antes** de `registrarContactoEntrante`, que pone
  `conversaciones.estado='PENDIENTE'`.

☠️ Si vuelves a escribir la bandeja de un mensaje con `upsert`, vuelven los cuatro.
Hay pruebas guardia en `tests/bandeja.test.js`.

---

## Reglas que ya se pagaron

- **Ningún automatismo saca un chat de Pendientes.** *"Si esa bandeja está vacía,
  contesté a todos."* Un entrante lo devuelve a PENDIENTE **siempre**.
- **Un `200` de la Graph API no es prueba de entrega.** El estado real vive en
  `inbox.webhook_eventos`. Meta da 200 al aceptar y el `failed` llega después.
- **`fetch` no lanza con 4xx/5xx.** Mirar `res.ok` siempre. Un 401 no es un error
  de red: un `.catch` que solo miraba errores de red dejó LINKPAGO **7 días muerto**.
- **El orden de los adjuntos es el que ve el cliente.** Los documentos entran
  ÚLTIMOS, después de las fotos.
- **Los crons se autorizan en UN solo lugar: `lib/cron-auth.js`.** Con `CRON_SECRET`
  (está en producción en los dos) solo vale el Bearer que Vercel manda solo, o `?key=`.
  ☠️ Nunca decidir con la cabecera `x-vercel-cron`: la manda cualquiera (24-sep-2026,
  seguimientos y flujos se podían disparar desde afuera). Hay prueba guardia.
- **Las plantillas son de la WABA, no de la marca.** Mover un número reinicia la
  ventana de 24h y hay que migrar `phone_id` en Supabase.

---

## ⚠️ La ruta caliente: mirar sin tocar

`/api/inbox-sync` es cerca de la mitad del gasto de Vercel, e `/api/webhook` es la
ruta #1 de invocaciones de IND.

- **`COLS_MSG` (`lib/inbox-supabase.js`) NO lleva `raw`** a propósito: son ~539 kB
  extra por ventana de 3.000 mensajes. `COLS_MSG_RAW` es solo para consultas POR
  CONVERSACIÓN (el hilo y la búsqueda), que son baratas.
- ☠️ **`COLS_MSG` sin `phone_id` rompe el canal.**
- **No hay cursor para un sync incremental**: `fecha` es de Meta y en IND llega
  hasta 2h38 tarde; un delta perdería ~780 mensajes/año en silencio.
- Antes de "optimizar" acá, lee la auditoría: el ahorro tope medido era ~$15/mes
  contra el canal de ventas. Lo que sí conviene es **bajar la frecuencia de deploys**.

---

## Cómo auditar sin suponer

**El método que más ha rendido: cruzar el crudo de Meta contra lo guardado.**

`inbox.webhook_eventos` guarda el payload entero, sin límite de retención. Todo lo
que Meta mandó está ahí, aunque nosotros lo hayamos perdido.

```sql
-- Patrón: ¿qué mandó Meta que no quedó guardado?
with crudos as (
  select msg->>'id' as wamid, msg->'referral' as ref
  from inbox.webhook_eventos e
       cross join lateral jsonb_array_elements(e.payload->'entry')            ent
       cross join lateral jsonb_array_elements(ent->'changes')                ch
       cross join lateral jsonb_array_elements(ch->'value'->'messages')       msg
  where e.cuenta='MANDI' and e.recibido_en > now() - interval '10 days'
    and msg ? 'referral'
)
select count(*) filter (where m.referral is null) as se_perdieron
from crudos c left join inbox.mensajes m on m.wa_message_id = c.wamid;
```

Así apareció el bug de las reentregas: **275 referrals mandados, 274 guardados**.
Ese 1 era la punta.

⚠️ **Trampa de rendimiento:** expandir 60-90 días de `webhook_eventos` con
`jsonb_array_elements` **se pasa de tiempo**. Para volúmenes grandes: aísla primero
los wamids en una tabla de trabajo y usa `cross join lateral` con
`e.wamids @> array[wamid]` — así el planificador usa el índice GIN
`webhook_eventos_wamids_idx`. Con el array armado en un CTE (`&& (select
array_agg(...))`) **no lo usa**.

☠️ `inbox.mensajes.direccion` va en **MAYÚSCULAS** (`ENTRANTE`/`SALIENTE`): una
consulta con minúsculas devuelve ceros sin quejarse.

**Otros dos controles que ya sirvieron:**

- **Reentregas vs doble disparo:** contar wamids repetidos en `webhook_eventos` da
  las reentregas; la **separación en el tiempo** distingue un doble disparo de un timeout.
- **Un contador monótono** (el secuencial de una factura, un id incremental) prueba
  que entre dos lecturas no pasó nada por ningún medio.

---

## Antes de afirmar que algo funciona

- **Un despliegue verde y reciente NO prueba que tu código esté arriba.** Correr
  `git status -sb`; un push a main **no siempre dispara build** (se destraba con un
  commit vacío, no con "redeploy"). Confirmar que el ID del despliegue sea el que
  arrancó después de tu push.
- **Ausencia de casos ≠ arreglado.** Comprueba que el flujo siga vivo: cuando el
  emparejado de Meta cayó a cero, el control fue ver que los `unsupported`
  **siguieran llegando**. Lo que paró fue otra cosa.
- **Probá con datos REALES de producción, no solo con casos inventados.** Las
  pruebas escritas a mano pasaron el 100% dos veces esta semana y fueron los
  strings reales los que destaparon los casos raros.
- **Guarda el dato en la MISMA forma que la app.** El `referral` se guarda
  normalizado (`normalizarReferral`, 10 claves fijas, siempre string), no crudo. Al
  reparar datos, valida la transformación contra filas sanas ANTES de escribir.
- **Todo UPDATE de rescate lleva guardia en el WHERE** → idempotente. Y córrelo dos
  veces: la segunda debe tocar 0 filas.

---

## Idioma

Todo en **español ecuatoriano con tuteo** — commits, comentarios y textos de la
app. Nada de voseo argentino: se dice `tú`, `puedes`, `dime`, `ve`.
