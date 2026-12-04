# Reproductor de voz y recibos de lectura del chat: plan de implementación

> **Para agentes de código:** SUBHABILIDAD OBLIGATORIA: usar `superpowers:subagent-driven-development` (recomendado) o `superpowers:executing-plans` para implementar tarea por tarea. Los pasos usan casillas (`- [ ]`) para seguimiento.

**Objetivo:** Presentar las notas de voz y video con un reproductor compacto inspirado en las imágenes compartidas y mostrar cuándo los mensajes propios siguen pendientes de lectura o ya fueron leídos.

**Arquitectura:** `ChatHub` asigna un ID estable a cada mensaje, captura los destinatarios conectados al enviarlo y conserva en memoria el conjunto de lecturas esperadas. El cliente confirma los mensajes al abrir una conversación visible y actualiza el indicador del emisor. Los reproductores usan metadatos de forma de onda y duración para voz, y la miniatura WebP circular para video.

**Tecnologías:** JavaScript ES modules, Node.js 18+, Express, WebSocket, `MediaRecorder`, Web Audio API y `node:test`.

**Especificación:** `docs/superpowers/specs/2026-12-04-chat-voice-player-read-receipts-design.md`

## Restricciones globales

- La nota de voz muestra avatar, Play/Pausa, forma de onda con progreso, duración y hora en una burbuja compacta.
- La nota de video usa miniatura circular, borde de acento, Play centrado, duración sobre la imagen y hora debajo; el fondo general del chat no cambia.
- Los mensajes propios muestran un punto tenue mientras exista algún destinatario esperado sin leer y usan `--acento` cuando todos los destinatarios previstos lo hayan leído; ofrecer una etiqueta accesible además del color.
- “Abierta” significa vista de Chat activa, conversación seleccionada y pestaña visible; recibir un mensaje mientras esa vista continúa activa lo marca leído inmediatamente.
- Para un grupo, los lectores esperados son los demás miembros conectados al enviar; desconectados al enviar no reciben el mensaje ni bloquean la lectura.
- No añadir cola de mensajes offline ni base de datos. Los recibos viven en memoria y se pierden al reiniciar el proceso.
- Tomar como objetivo el servidor Node.js único documentado con PM2; no prometer consistencia de memoria entre instancias de Vercel Functions.
- Mantener los límites actuales de medios (8 MB por archivo, 200 MB totales y vencimiento de dos horas), referencias por destinatario y revocación existente.
- Conservar el flujo ya aprobado: elegir una nota no solicita permisos; detener muestra una vista previa reproducible antes de enviar.

## Enfoque de revisión

- Ningún miembro distinto del emisor está conectado al enviar: conservar el punto pendiente; no inferir que el mensaje fue leído por un conjunto vacío. Prueba en `chatHub-read-receipts.test.js`.
- Una pestaña con la conversación seleccionada queda oculta y vuelve a primer plano: no confirmar mientras esté oculta y confirmar al volver visible. Verificación de navegador en la Tarea 4.
- Un grupo tiene miembros conectados, desconectados o bloqueados al enviar: el conjunto esperado debe coincidir con los destinatarios reales del servidor. Prueba en `chatHub-read-receipts.test.js`.
- Una confirmación se repite o llega de una persona que no recibió el mensaje: procesar idempotentemente y no alterar el estado de otros. Prueba en `chatHub-read-receipts.test.js`.
- Una persona sale del grupo o supera la gracia de reconexión antes de leer: actualizar los lectores esperados sin dejar el recibo atascado. Prueba en `chatHub-read-receipts.test.js`.

---

### Task 1: Añadir el estado de lectura al protocolo del servidor

**Archivos:**
- Modificar: `src/dto/mensaje.dto.js`
- Modificar: `src/services/chat/chatHub.js`
- Modificar: `src/services/chat/sesionChat.js`
- Crear: `test/services/chat/chatHub-read-receipts.test.js`
- Crear: `test/services/chat/sesionChat-read-receipts.test.js`

**Interfaces:**
- Los DTO de conversación incluyen `mensajeId` estable y `estadoLectura: "pendiente" | "leido"`.
- `ChatHub.marcarLeidos(nombre: string, mensajeIds: string[]) -> void` acepta solo IDs para los que `nombre` es lector esperado; duplicados no cambian el resultado.
- `ChatHub.enviarEstadosLecturaA(nombre: string) -> void` reenvía al emisor conectado los estados en memoria de sus mensajes pendientes o completados.
- `ChatHub` deja de esperar a una persona que sale del grupo o cuya sesión vence después de la gracia de reconexión; si quedan lectores se recalcula el estado, pero una audiencia vacía no convierte un mensaje no leído en leído.
- `SesionChat` acepta `{ tipo: "marcar_leidos", mensajes: string[] }`; una actualización al emisor usa `{ tipo: "estado_lectura", mensajeId, estadoLectura }`.
- Los lectores esperados se capturan desde los destinatarios reales que reciben el mensaje: receptor privado, participantes públicos conectados y no bloqueados, y miembros conectados del grupo excepto el emisor.

- [ ] **Paso 1: Escribir pruebas fallidas del hub**

  En `chatHub-read-receipts.test.js`, agregar pruebas con estos nombres y resultados:
  - `asigna un id y deja pendiente un mensaje público no leído`: el emisor recibe un `mensajeId` y estado `pendiente`.
  - `espera a todos los destinatarios conectados de un grupo`: confirmar a uno de dos lectores mantiene `pendiente`; confirmar al segundo envía `estado_lectura: "leido"` al emisor.
  - `no incluye miembros desconectados ni bloqueados en los lectores esperados`: solo personas que reciben el DTO en vivo pueden confirmar.
  - `mantiene pendiente un mensaje sin destinatarios conectados`: una audiencia vacía no se convierte en lectura completa.
  - `ignora confirmaciones duplicadas y rechaza confirmaciones de no destinatarios`: repetir el mismo ID no duplica cambios y otro usuario no puede marcarlo como leído.
  - `quita del conjunto esperado a quien sale del grupo`: al salir, recalcular el estado sin afectar a los otros miembros; no marcar leído si ya no queda nadie que lo haya leído.
  - `quita del conjunto esperado a quien vence su gracia de reconexión`: retirar a esa persona de los recibos pendientes del chat y del grupo.
  - `reenvía al emisor el estado actualizado al reconectarse`: los recibos en memoria se vuelven a emitir al emisor dentro de la gracia existente.

- [ ] **Paso 2: Ejecutar las pruebas del hub para confirmar que fallan**

  Ejecutar: `node --test test/services/chat/chatHub-read-receipts.test.js`
  Esperado: FALLA porque el hub todavía no genera IDs ni conserva recibos.

- [ ] **Paso 3: Implementar IDs, audiencia conectada y recibos en memoria**

  En `ChatHub`, asignar `mensajeId` en el servidor, registrar lectores esperados antes de distribuir, y mantener conjuntos esperados/leídos por mensaje. No registrar como lector al emisor; si no hay destinatarios, conservar `pendiente`. Al salir o ser retirado alguien del grupo, o al vencer su gracia de reconexión, retirar su obligación y recalcular sin convertir un conjunto vacío en leído. Limitar el historial de estados por conversación a los 200 mensajes que el cliente conserva.

- [ ] **Paso 4: Escribir y ejecutar la prueba fallida del protocolo de sesión**

  En `sesionChat-read-receipts.test.js`, probar que el mensaje `marcar_leidos` invoca el hub con el usuario autenticado, rechaza una carga que no sea una lista de hasta 200 IDs de texto y que `_login` solicita al hub los estados de lectura de mensajes propios.

  Ejecutar: `node --test test/services/chat/sesionChat-read-receipts.test.js`
  Esperado: FALLA porque `SesionChat` no procesa esos mensajes.

- [ ] **Paso 5: Implementar el protocolo de lectura en `SesionChat`**

  Añadir el caso `marcar_leidos` y reenviar estados propios al completar el login. La identidad del lector siempre viene de `this.nombre`, nunca del payload.

- [ ] **Paso 6: Ejecutar las pruebas de lectura del servidor**

  Ejecutar: `node --test test/services/chat/chatHub-read-receipts.test.js test/services/chat/sesionChat-read-receipts.test.js`
  Esperado: PASS, incluyendo destinatarios desconectados al enviar, audiencia vacía, duplicados, usuario no autorizado y salida del grupo.

- [ ] **Paso 7: Confirmar el cambio del servidor**

  ```bash
  git add src/dto/mensaje.dto.js src/services/chat/chatHub.js src/services/chat/sesionChat.js test/services/chat/chatHub-read-receipts.test.js test/services/chat/sesionChat-read-receipts.test.js
  git commit -m "feat(chat): track connected message readers" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
  ```

### Task 2: Conectar apertura visible y puntos de lectura en el cliente

**Archivos:**
- Modificar: `public/js/chat.js`
- Crear: `public/js/recibos-chat.mjs`
- Crear: `test/public/recibos-chat.test.mjs`
- Modificar: `public/css/app.css`

**Interfaces:**
- `mensajesPorLeer(entradas, lector: string) -> string[]` devuelve IDs únicos de mensajes recibidos en la conversación, excluye mensajes propios/sistema y limita el lote a 200.
- `aplicarEstadoLectura(historial, mensajeId: string, estado: "pendiente" | "leido", lector: string) -> boolean` actualiza solo la entrada propia correspondiente y reporta si hubo cambio.
- `chat.js` envía `{ tipo: "marcar_leidos", mensajes: ids }` al abrir una conversación visible, al volver a hacer visible la pestaña y al recibir un mensaje en la conversación visible.

- [ ] **Paso 1: Escribir pruebas fallidas para los selectores y la actualización local**

  En `recibos-chat.test.mjs`, probar que `mensajesPorLeer` devuelve solo IDs entrantes únicos, excluye entradas de sistema y propias, y limita la carga a 200. Probar que `aplicarEstadoLectura` cambia solo el mensaje del lector autenticado con el mismo ID y devuelve `false` para una entrada recibida, un ID desconocido o estado repetido.

- [ ] **Paso 2: Ejecutar las pruebas para confirmar que fallan**

  Ejecutar: `node --test test/public/recibos-chat.test.mjs`
  Esperado: FALLA porque el módulo de recibos no existe.

- [ ] **Paso 3: Implementar los dos helpers puros**

  Crear `public/js/recibos-chat.mjs` con `mensajesPorLeer` y `aplicarEstadoLectura`, sin dependencias de DOM ni almacenamiento global.

- [ ] **Paso 4: Ejecutar las pruebas de helpers**

  Ejecutar: `node --test test/public/recibos-chat.test.mjs`
  Esperado: PASS para selección de IDs, deduplicación, límite del lote y actualización idempotente.

- [ ] **Paso 5: Integrar recibos en el ciclo de conversación**

  En `chat.js`, conservar `mensajeId` y `estadoLectura` al guardar mensajes; procesar `estado_lectura`, actualizar el historial local y volver a dibujar el mensaje propio abierto. Confirmar mensajes al abrir la conversación solo cuando la vista de Chat está activa y `document.visibilityState === "visible"`; confirmar mensajes entrantes inmediatamente solo bajo esa misma condición y al volver visible. Almacenar el estado en el historial local existente.

- [ ] **Paso 6: Renderizar el punto accesible en mensajes propios**

  Añadir al pie de cada burbuja propia un punto tenue para `pendiente` y un punto con `var(--acento)` para `leido`; etiquetar con texto accesible “Enviado, sin leer” o “Leído por todos”. No mostrar el punto en mensajes recibidos.

- [ ] **Paso 7: Ejecutar pruebas de recibos**

  Ejecutar: `node --test test/public/recibos-chat.test.mjs test/services/chat/chatHub-read-receipts.test.js test/services/chat/sesionChat-read-receipts.test.js`
  Esperado: PASS para selección local, cambios de estado y autorización de servidor.

- [ ] **Paso 8: Confirmar el cambio del cliente de recibos**

  ```bash
  git add public/js/chat.js public/js/recibos-chat.mjs public/css/app.css test/public/recibos-chat.test.mjs
  git commit -m "feat(chat): show message read state" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
  ```

### Task 3: Diseñar reproductores compactos de voz y video

**Archivos:**
- Modificar: `public/js/notas-multimedia.mjs`
- Modificar: `public/js/chat.js`
- Modificar: `src/services/chat/sesionChat.js`
- Modificar: `src/services/chat/chatHub.js`
- Modificar: `test/public/notas-multimedia.test.mjs`
- Modificar: `test/services/chat/chatHub-media.test.js`
- Modificar: `test/services/chat/sesionChat-media.test.js`
- Modificar: `public/css/app.css`

**Interfaces:**
- `crearFormaOnda(blob: Blob) -> Promise<number[]>` entrega 48 alturas enteras entre 0 y 100; si la decodificación no está disponible, entrega una forma neutral y no impide enviar la nota.
- El metadato opcional de audio es `adjunto.formaOnda: number[]`; el de nota grabada es `adjunto.duracionMs: number` entero. `SesionChat` valida ambos según MIME: audio hasta 300 000 ms, video hasta 30 000 ms; cada forma contiene exactamente 48 enteros en rango.
- `ChatHub._adjuntoPara` conserva `formaOnda`/`duracionMs` solo para audio y `miniatura`/`duracionMs` solo para video, además de la referencia individual existente.

- [ ] **Paso 1: Escribir pruebas fallidas de forma de onda y metadatos**

  En `notas-multimedia.test.mjs`, probar que una forma de onda real se reduce a 48 enteros entre 0 y 100 y que la ruta de decodificación no disponible produce la forma neutral. En `chatHub-media.test.js`, probar que forma de onda/duración de audio y miniatura/duración de video llegan a cada participante junto con su referencia. En `sesionChat-media.test.js`, probar el rechazo de forma mal formada, duración fuera de límite o metadatos de audio/video en MIME incompatible.

- [ ] **Paso 2: Ejecutar los tests enfocados para confirmar que fallan**

  Ejecutar: `node --test test/public/notas-multimedia.test.mjs test/services/chat/chatHub-media.test.js test/services/chat/sesionChat-media.test.js`
  Esperado: FALLA porque aún no existe forma de onda ni validación de sus metadatos.

- [ ] **Paso 3: Implementar creación y transporte validado de forma de onda**

  Analizar el audio de la nota en el navegador y producir 48 picos normalizados; si no se puede decodificar, entregar la forma neutral. Adjuntar la forma y duración al mensaje. Validar en `SesionChat` el MIME, forma y duración; preservar únicamente los metadatos que correspondan en la entrega individual del hub.

- [ ] **Paso 4: Ejecutar las pruebas de metadatos**

  Ejecutar: `node --test test/public/notas-multimedia.test.mjs test/services/chat/chatHub-media.test.js test/services/chat/sesionChat-media.test.js`
  Esperado: PASS para creación/fallback de forma de onda, límites, referencias y miniaturas por destinatario.

- [ ] **Paso 5: Implementar el reproductor de voz en vista previa y mensaje**

  Reutilizar un único renderizador de voz en la vista previa y en la conversación: avatar, botón accesible Play/Pausa, forma de onda con progreso, duración y hora. Mantener el audio nativo como fuente de reproducción y permitir pausar/reanudar desde el botón.

- [ ] **Paso 6: Implementar la nota de video circular**

  Mostrar la miniatura WebP en un recorte circular con borde `var(--acento)`, botón Play superpuesto al centro, duración sobre la imagen y hora/estado debajo. Mantener controles accesibles tras iniciar reproducción y mostrar un estado claro si el medio venció o no tiene miniatura.

- [ ] **Paso 7: Añadir estilos responsivos y comprobar ambos temas**

  En `app.css`, adaptar reproductores a ancho móvil, respetar `--acento`, `--suave`, `--burbuja` y las variables de tema existentes, y conservar foco de teclado visible. No añadir fondos globales ni estilos ajenos a las burbujas.

- [ ] **Paso 8: Ejecutar pruebas enfocadas de reproductores**

  Ejecutar: `node --test test/public/notas-multimedia.test.mjs test/services/chat/chatHub-media.test.js test/services/chat/sesionChat-media.test.js`
  Esperado: PASS sin cambios en WebP, GIF, grabación explícita, tamaños, referencias ni revocación.

- [ ] **Paso 9: Confirmar el cambio de reproductores**

  ```bash
  git add public/js/notas-multimedia.mjs public/js/chat.js src/services/chat/sesionChat.js src/services/chat/chatHub.js public/css/app.css test/public/notas-multimedia.test.mjs test/services/chat/chatHub-media.test.js test/services/chat/sesionChat-media.test.js
  git commit -m "feat(chat): style voice and video notes" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
  ```

### Task 4: Verificar el flujo visual y actualizar la especificación existente

**Archivos:**
- Modificar: `docs/superpowers/specs/2026-12-03-chat-audio-video-notes-design.md`
- Test: suite `node --test`
- Verificación: navegador local con dos usuarios conectados al mismo servidor Node.

**Interfaces:**
- Esta tarea consume los eventos `marcar_leidos`/`estado_lectura`, los metadatos acotados de reproductor y los renderizadores añadidos en Tareas 1–3.
- La especificación de audio/video anterior debe indicar que el diseño visual y los recibos de lectura se rigen por `docs/superpowers/specs/2026-12-04-chat-voice-player-read-receipts-design.md`.

- [ ] **Paso 1: Actualizar la especificación anterior**

  Reemplazar la descripción de reproductores nativos genéricos por el reproductor compacto de voz y la nota de video circular; eliminar cualquier contradicción sobre recibos de lectura y vincular la especificación aprobada del 4 de diciembre. Mantener el ciclo de vida temporal y la ausencia de entrega a desconectados.

- [ ] **Paso 2: Ejecutar la suite completa**

  Ejecutar: `node --test`
  Esperado: todos los tests existentes y nuevos pasan.

- [ ] **Paso 3: Verificar el flujo de navegador con dos participantes**

  En móvil y escritorio, tema claro/oscuro y un color de acento personalizado, comprobar: selección de nota no inicia captura; la vista previa reproduce antes del envío; voz muestra avatar/onda/duración; video muestra miniatura circular/Play/duración; el receptor recibe sus propios controles; el emisor permanece pendiente hasta que todos los destinatarios conectados al enviar abran la conversación; un miembro desconectado al enviar no retrasa el estado; repetir la confirmación no cambia el resultado. Verificar pestaña oculta/visible y salida de grupo.

- [ ] **Paso 4: Ejecutar comprobaciones finales**

  Ejecutar: `node --check public/js/chat.js; node --check public/js/notas-multimedia.mjs; node --check public/js/recibos-chat.mjs; node --check src/services/chat/chatHub.js; node --check src/services/chat/sesionChat.js; node --check src/dto/mensaje.dto.js` y `git diff --check`.
  Esperado: todos los módulos son sintácticamente válidos y no hay errores de whitespace.

- [ ] **Paso 5: Confirmar documentación y verificación**

  ```bash
  git add docs/superpowers/specs/2026-12-03-chat-audio-video-notes-design.md
  git commit -m "docs(chat): document voice player and read receipts" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
  ```
