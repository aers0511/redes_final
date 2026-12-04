# Notas de voz y video en Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Añadir al chat fotos WebP y notas de voz/video compactas, reproducibles en línea y con acceso revocable por participante.

**Architecture:** El navegador convierte imágenes del chat a WebP y graba con `MediaRecorder` usando el formato compacto disponible; el servidor conserva archivos temporales, entrega una referencia aleatoria distinta a cada participante y la valida al reproducir. El compositor añade un menú “+”, controles de grabación y reproductores dentro de los mensajes existentes.

**Tech Stack:** JavaScript ES modules en navegador, Node.js 18+, Express, WebSocket, `MediaRecorder`, `canvas.toBlob`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-03-chat-audio-video-notes-design.md`

## Global Constraints

- Fotos estáticas del chat: WebP, calidad 0.82, dimensiones originales; conservar GIF animados y no cambiar el formato de fotos de perfil.
- Audio: preferir WebM/Opus; usar MP4/AAC solo si `MediaRecorder.isTypeSupported()` lo confirma.
- Video: preferir WebM/VP8 con Opus; usar MP4/H.264/AAC solo si `MediaRecorder.isTypeSupported()` lo confirma.
- Bitrate objetivo: audio 64 kbps; video 500 kbps con captura ideal de 640×480, conservando la relación de aspecto que entregue la cámara.
- Máximo 5 minutos de audio, 30 segundos de video y 8 MB por archivo; rechazar nuevos archivos al llegar a 200 MB totales sin desalojar notas con referencias activas.
- Permisos se solicitan por acción explícita; detener todas las pistas al enviar, cancelar, fallar o salir de la vista.
- No agregar persistencia después de reiniciar el servidor ni entrega a participantes desconectados.
- Mantener intactos el envío de texto, adjuntos existentes, fotos de perfil y llamadas.

## Review Focus

- Foto ilegible, conversión WebP no soportada o `toBlob` nulo: error visible y no se envía en otro formato.
- Navegador que solo soporte MP4 o que no soporte los formatos de grabación: seleccionar solo un MIME reportado como compatible o avisar sin abrir una grabación inutilizable.
- Cambio de conversación, cierre de vista o desconexión durante la grabación/carga: no enviar al destino nuevo, liberar pistas y mostrar el fallo.
- Revocación o salida de grupo: el token de una persona deja de funcionar, mientras los tokens de otros participantes siguen válidos.
- Almacenamiento lleno o carga superior a 8 MB: rechazar la nueva nota sin perder archivos existentes ni dejar un mensaje con referencia rota.

---

### Task 1: Almacenamiento de medios y referencias revocables

**Files:**
- Modify: `src/services/chat/almacenArchivos.js`
- Test: `test/services/chat/almacenArchivos.test.js`

**Interfaces:**
- Keep: `guardar({ buffer, nombre, mime }) -> meta`
- Add: `crearReferencia(id, participante, conversacion) -> token`
- Add: `autorizar(id, token) -> boolean`
- Add: `revocarReferencia(id, token) -> boolean`
- Add: `revocarParticipante(participante, conversacion?) -> number`
- Keep stored MIME for existing `image/png`, `image/jpeg`, and `image/gif`, plus `image/webp`, `audio/webm;codecs=opus`, `audio/mp4;codecs=mp4a.40.2`, `audio/mp4`, `video/webm;codecs=vp8,opus`, `video/mp4;codecs=avc1.42E01E,mp4a.40.2`, and `video/mp4`; unknown MIME types remain downloads.
- Keep: `meta(id)` and `obtener(id)` for existing non-media attachments.

- [ ] **Step 1: Write failing storage tests**

  Add `node:test` cases asserting allowed MIME values are retained and unknown values are not served inline; a created token authorizes only its file; revocation invalidates it; revoking one participant/conversation leaves another participant's token active; expired files invalidate all tokens; and exceeding 200 MB rejects the new file without deleting older referenced files.

- [ ] **Step 2: Run the focused tests and verify failure**

  Run: `node --test test/services/chat/almacenArchivos.test.js`
  Expected: FAIL because reference methods and non-evicting capacity handling do not exist.

- [ ] **Step 3: Implement reference lifecycle and capacity handling**

  Add cryptographically random 24-byte hex reference tokens per participant and conversation. Store references on the file record; remove a media file only after TTL expiry or when its last reference is revoked. Do not evict referenced media to make room; reject new uploads that would exceed the 200 MB cap with `ValidacionError`.

- [ ] **Step 4: Run the focused tests**

  Run: `node --test test/services/chat/almacenArchivos.test.js`
  Expected: PASS; existing attachment metadata and TTL behavior remain covered.

- [ ] **Step 5: Commit the storage change**

  ```bash
  git add src/services/chat/almacenArchivos.js test/services/chat/almacenArchivos.test.js
  git commit -m "feat(chat): add revocable media references"
  ```

### Task 2: Distribución, autorización HTTP y revocación por conversación

**Files:**
- Modify: `src/services/chat/chatHub.js`
- Modify: `src/controllers/chatController.js`
- Modify: `src/routes/index.js`
- Test: `test/services/chat/chatHub-media.test.js`
- Test: `test/controllers/chatController-media.test.js`

**Interfaces:**
- Consumes Task 1: `crearReferencia`, `autorizar`, `revocarReferencia`, `revocarParticipante`.
- Add to `ChatController`: `descargarArchivo(req, res)` requires `?referencia=<token>` for audio/video MIME; non-media attachments keep current behavior.
- Add route: `DELETE /api/chat/archivo/:id/referencia/:referencia` revokes only that reference.
- Add to message delivery: each connected recipient, including sender, receives an attachment DTO with their own `referencia`; public/private/group delivery recipients retain existing membership and blocking rules.

- [ ] **Step 1: Write failing hub tests**

  Add cases for public, private, and group media messages asserting that each recipient gets a distinct reference, unrelated users get none, a group leaver loses only that group's references, and a participant who disconnects beyond the existing reconnect grace loses their references.

- [ ] **Step 2: Run the focused tests and verify failure**

  Run: `node --test test/services/chat/chatHub-media.test.js`
  Expected: FAIL because media messages currently share the same attachment metadata and do not register recipient references.

- [ ] **Step 3: Implement per-recipient media delivery and lifecycle**

  In `ChatHub`, create references only for audio/video media as each actual recipient is selected; copy the DTO attachment for that recipient instead of sharing one mutable token. Revoke a participant's group references in `salirGrupo` and `_quitarDeGrupos`; revoke all their references when the existing reconnect grace expires.

- [ ] **Step 4: Write failing controller/route tests**

  Assert that an authorized media token serves inline with its stored MIME, a missing/invalid/revoked token is rejected, the revoke route cannot revoke a different token, and ordinary attachment downloads preserve current behavior.

- [ ] **Step 5: Run the focused controller tests and verify failure**

  Run: `node --test test/controllers/chatController-media.test.js`
  Expected: FAIL because media reads currently accept an ID without a recipient reference.

- [ ] **Step 6: Implement protected inline delivery and reference deletion**

  Validate the token before returning audio/video bytes; allow only explicit supported audio/video MIME types for inline playback, set `X-Content-Type-Options: nosniff`, and preserve the existing attachment/download path for non-media files. Register the authenticated DELETE route and return a clear validation error for an unknown or already revoked token.

- [ ] **Step 7: Run focused backend tests**

  Run: `node --test test/services/chat/almacenArchivos.test.js test/services/chat/chatHub-media.test.js test/controllers/chatController-media.test.js`
  Expected: PASS for storage, recipient isolation, HTTP access control and legacy attachment behavior.

- [ ] **Step 8: Commit the backend change**

  ```bash
  git add src/services/chat/almacenArchivos.js src/services/chat/chatHub.js src/controllers/chatController.js src/routes/index.js test/services/chat/almacenArchivos.test.js test/services/chat/chatHub-media.test.js test/controllers/chatController-media.test.js
  git commit -m "feat(chat): authorize media per recipient"
  ```

### Task 3: Compresión WebP y captura compacta de notas

**Files:**
- Create: `public/js/notas-multimedia.mjs`
- Modify: `public/js/chat.js`
- Modify: `public/index.html`
- Modify: `public/css/app.css`
- Test: `test/public/notas-multimedia.test.mjs` (only pure format-selection and duration helpers; browser APIs are verified in the UI check)

**Interfaces:**
- Add to `public/js/notas-multimedia.mjs`: `convertirFotoWebp(archivo) -> Promise<File>`; output must be `image/webp`, preserve dimensions, and use quality `0.82`, otherwise reject with a user-displayable error.
- Add to `public/js/notas-multimedia.mjs`: `crearGrabacion(tipo, { onTiempo, onCompleta, onError }) -> controlador`, where `tipo` is `"audio"` or `"video"` and the controller exposes `detener()`, `cancelar()` and `liberar()`.
- Task 2 supplies recipient-specific `adjunto.referencia`; the client appends it to media playback URLs and calls the reference DELETE route when clearing local media history.

- [ ] **Step 1: Write failing helper tests**

  Test MIME candidate selection prefers WebM/Opus for audio and WebM/VP8/Opus for video, falls back only to a supported MP4 candidate, and refuses when no candidate is supported. Test that the duration limits are 300,000 ms and 30,000 ms.

- [ ] **Step 2: Run helper tests and verify failure**

  Run: `node --test test/public/notas-multimedia.test.mjs`
  Expected: FAIL because the helper module and format selection do not exist.

- [ ] **Step 3: Implement pure codec and duration helpers**

  Export `seleccionarMime(tipo, isTypeSupported)` and fixed duration constants from `public/js/notas-multimedia.mjs`; use ordered candidates `audio/webm;codecs=opus`, `audio/mp4;codecs=mp4a.40.2`, `audio/mp4`, and `video/webm;codecs=vp8,opus`, `video/mp4;codecs=avc1.42E01E,mp4a.40.2`, `video/mp4`.

- [ ] **Step 4: Run helper tests**

  Run: `node --test test/public/notas-multimedia.test.mjs`
  Expected: PASS for preferred, fallback and unsupported MIME cases.

- [ ] **Step 5: Implement WebP conversion and recorder lifecycle**

  Convert static chat photo uploads before the 8 MB final-file check; reject a missing/non-WebP `canvas.toBlob` result rather than uploading the original, and leave animated GIFs unchanged. Configure `MediaRecorder` at 64 kbps audio and 500 kbps video with ideal 640×480 camera capture; enforce the exact duration limits, stop all tracks on every terminal/error path, and return meaningful permission/device/format errors.

- [ ] **Step 6: Add the “+” actions and recording controls**

  Replace separate attach/photo actions in the chat composer with one accessible “+” menu containing **Adjuntar archivo**, **Tomar foto**, **Nota de voz**, and **Nota de video**. Preserve existing file selection and camera behavior; route chat photos through WebP conversion while leaving profile photos unchanged. Selecting a note only prepares the controls; **Iniciar grabación** explicitly requests permission and starts capture. Stopping opens an inline Play preview with **Enviar nota**, **Grabar de nuevo**, and **Cancelar**. Capture the conversation destination at preparation and refuse to upload if it changes or the socket is no longer open.

- [ ] **Step 7: Run helper tests**

  Run: `node --test test/public/notas-multimedia.test.mjs`
  Expected: PASS for format-selection and duration helpers.

- [ ] **Step 8: Commit the browser capture change**

  ```bash
  git add public/js/notas-multimedia.mjs public/js/chat.js public/index.html public/css/app.css test/public/notas-multimedia.test.mjs
  git commit -m "feat(chat): capture compact voice and video notes"
  ```

### Task 4: Reproducción en línea y ciclo de vida visible

**Files:**
- Modify: `public/js/chat.js`
- Modify: `public/js/app.js`
- Test: `test/services/chat/chatHub-media.test.js` (revocation and group-member cases)
- Test: `test/controllers/chatController-media.test.js` (inline MIME and revoked-token cases)

**Interfaces:**
- Consumes Task 2: attachment metadata `{ id, nombre, mime, tamano, referencia }` for each recipient.
- Consumes Task 3: recorder controller and WebP converter.
- Add: client helper to revoke a stored media reference using `DELETE /api/chat/archivo/:id/referencia/:referencia`.
- Modify `cerrarSesion()` to revoke saved chat-media references before the authenticated web session is logged out.

- [ ] **Step 1: Add failing lifecycle tests**

  Verify that leaving a group and an explicit chat exit invalidate only the participant's tokens, and that deleting a single conversation invalidates its local media references without affecting another participant's token for the same file.

- [ ] **Step 2: Run the focused tests and verify failure**

  Run: `node --test test/services/chat/chatHub-media.test.js test/controllers/chatController-media.test.js`
  Expected: FAIL for any missing exit/revoke behavior.

- [ ] **Step 3: Implement client revocation and inline players**

  Revoke the current participant's references when clearing a conversation or explicitly exiting chat; report partial network failures instead of claiming successful revocation. Group-leave revocation is handled by Task 2; remove the now-inaccessible audio/video attachments from that participant's local group history while preserving text. Revoke saved chat references before `app.js` calls `/api/logout`; if revocation fails, still complete logout but clearly warn that temporary files may remain accessible until expiration. Render permitted `audio/*` with native controls and `video/*` with native controls plus `playsinline`; append the per-recipient token to the protected media URL. Existing image and generic-file rendering remains unchanged.

- [ ] **Step 4: Run the focused backend and helper tests**

  Run: `node --test test/services/chat/almacenArchivos.test.js test/services/chat/chatHub-media.test.js test/controllers/chatController-media.test.js test/public/notas-multimedia.test.mjs`
  Expected: PASS; no media is replayable after its reference is revoked.

- [ ] **Step 5: Verify the browser flows with real media permissions**

  Using the local app over `localhost`, verify in light and dark themes: send WebP photo; preserve an animated GIF; report WebP conversion failure; selecting a note does not request permissions or start capture; explicit start, stop, Play preview, send, re-record, and cancel; play audio/video after sending; permission denied; unsupported MIME; switch destinations mid-recording; exactly 5-minute/30-second caps; 8 MB and total-cap errors; delete history, leave group, exit chat, and log out while confirming another participant's reference remains playable. Confirm all tracks stop after success, cancellation, failure, and view exit.

- [ ] **Step 6: Commit the playback and revocation change**

  ```bash
  git add public/js/chat.js public/js/app.js test/services/chat/chatHub-media.test.js test/controllers/chatController-media.test.js
  git commit -m "feat(chat): play and revoke shared media notes"
  ```
