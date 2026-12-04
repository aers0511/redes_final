# Notas de voz y video en Chat

> El diseño de los reproductores y los recibos de lectura se rige por la [especificación aprobada del 4 de diciembre](./2026-12-04-chat-voice-player-read-receipts-design.md).

## Intención

Permitir que las personas envíen notas de voz y clips breves de video desde el chat, con controles sencillos para iniciar, detener, enviar o cancelar sin saturar el compositor móvil.

## Decisiones confirmadas por la persona usuaria

- Usar un único botón **“+”** en el compositor. Su menú ofrece **Adjuntar archivo**, **Tomar foto**, **Nota de voz** y **Nota de video**.
- Elegir Nota de voz o Nota de video solo prepara la captura; no solicita permisos ni empieza a grabar automáticamente.
- La grabación inicia únicamente al pulsar **Iniciar grabación**. Al detenerla se muestra una vista previa reproducible con controles Play, Enviar nota, Grabar de nuevo y Cancelar.
- Mostrar el tiempo transcurrido y permitir cancelar la captura o la vista previa sin enviarla.
- Duración máxima: **5 minutos** para audio y **30 segundos** para video.
- Las fotos estáticas enviadas por el chat se convierten a **WebP** con calidad visual alta y tamaño reducido. Los GIF animados conservan su animación y no se convierten. Las notas usan códecs compactos que el navegador soporte.
- Si una persona borra su historial, sale de un grupo o cierra sesión, sus notas desaparecen para esa persona; no se borran a los demás participantes.

## Experiencia propuesta

1. El botón “+” abre un menú compacto con las cuatro acciones. Emojis, texto y envío de texto conservan su ubicación y comportamiento.
2. Elegir Nota de voz o Nota de video abre los controles de preparación sin pedir permisos ni iniciar la captura.
3. Pulsar **Iniciar grabación** pide permiso de micrófono/cámara en ese momento y muestra el contador; **Detener y previsualizar** termina la captura sin enviarla.
4. La vista previa muestra un reproductor con botón Play y las opciones Enviar nota, Grabar de nuevo y Cancelar. El permiso de teclado y tecnologías de asistencia usa los mismos controles explícitos.
5. Cancelar descarta la captura o vista previa localmente y detiene todas las pistas. Cambiar de conversación o cerrar el chat también cancela una captura activa sin enviarla.
6. El emisor puede reproducir la vista previa antes de enviarla. En el chat, las notas de voz usan un reproductor compacto con avatar, Play/Pausa, forma de onda, duración y hora; las notas de video muestran miniatura circular, Play, duración y controles accesibles al reproducir. Ambos participantes reciben sus propios controles y referencias de medio.
7. Si el navegador no ofrece `MediaRecorder` o un formato compatible, el usuario deniega permisos o falla la carga, se muestra un error claro y el resto del chat sigue disponible.

## Ciclo de vida y acceso por participante

El historial actual vive en el navegador; los archivos adjuntos residen en un almacén compartido del servidor. Borrar historial hoy es una acción local, salir de un grupo modifica la membresía del grupo y cerrar sesión borra el estado local. Para respetar la decisión de borrar las notas solo para quien realiza la acción:

- Cada participante que recibe una nota obtiene acceso a su propio historial/referencia de esa nota.
- Borrar el historial de una conversación revoca la referencia de esa persona solamente.
- Salir de un grupo revoca el acceso de quien sale a las notas de ese grupo; los integrantes restantes conservan el suyo.
- Cerrar sesión o salir completamente del chat revoca las referencias de esa persona.
- No borrar una nota compartida mientras otro participante aún la tenga en su historial. Liberar el archivo del servidor cuando ya no existan referencias activas.
- El acceso de lectura del archivo debe comprobar que quien lo solicita conserva una referencia autorizada; conocer un identificador no debe bastar.
- El almacenamiento seguirá siendo temporal y en memoria, como el de los adjuntos actuales; reiniciar el servidor termina la sesión de medios. No se agrega persistencia permanente.

La aplicación no guarda el historial de mensajes en el servidor. El envío solo alcanza a las personas conectadas que reciben el mensaje; esta característica no añade entrega fuera de línea ni sincronización entre dispositivos.

## Límites y decisiones de implementación

- Reutilizar la carga HTTP de adjuntos y el envío de metadatos por el WebSocket del chat para conservar público/privado/grupo.
- El límite actual es **8 MB por archivo** y **200 MB totales** en memoria. Mantener 8 MB por nota; limitar el bitrate/resolución de video para que 30 segundos quepan normalmente. Si una grabación llega al límite, detenerla y explicar que debe intentarse una nota más corta; no enviar un archivo parcial de forma silenciosa.
- No desalojar silenciosamente notas que todavía tengan referencias activas. Si se agota el presupuesto total, rechazar la nueva nota con un aviso claro y mantener las anteriores.
- Convertir a WebP las fotos estáticas tomadas o adjuntadas en el chat con calidad 0.82, conservando sus dimensiones. Si el navegador no puede producir WebP, mostrar un error claro en vez de enviar la foto en otro formato. Conservar GIF animados sin convertir para no perder la animación. Esta conversión no cambia las fotos de perfil.
- Para audio, preferir WebM/Opus; para video, WebM/VP8 con Opus. Si el navegador no los soporta, elegir un formato compacto alternativo solo si `MediaRecorder.isTypeSupported()` lo confirma (MP4/AAC para audio y MP4/H.264/AAC para video). Establecer bitrate de audio de 64 kbps y, para video, bitrate de video de 500 kbps con captura ideal de 640×480; mantener la relación de aspecto que entregue la cámara.
- Usar extensiones y MIME coherentes con el formato elegido. Solo permitir tipos explícitos de imagen, audio y video para reproducción en línea; los demás adjuntos conservan su tratamiento actual.
- El video usa la cámara frontal por defecto, igual que la acción actual de tomar foto. No se incluye selector de cámara ni edición/recorte.
- Mantener los permisos de medios bajo acción explícita del usuario y detener micrófono/cámara al enviar, cancelar, fallar o salir de la vista.
- El umbral para diferenciar una pulsación corta de una pulsación prolongada queda como decisión de implementación; debe sentirse confiable en toque, mouse y teclado.

## Fuera de alcance

- Llamadas en vivo, transcripción, edición de audio/video, mensajes programados y entrega a participantes desconectados.
- Cambiar la duración o persistencia del texto, fotos y otros archivos.
- Conservar medios después de reiniciar el proceso del servidor o convertir el almacén temporal en almacenamiento permanente.

## Criterios de aceptación

1. En móvil, el botón “+” ofrece las acciones de archivo, foto, nota de voz y nota de video sin comprimir el campo de texto; las acciones actuales siguen funcionando.
2. Elegir Nota de voz o Nota de video no inicia la grabación; se requiere pulsar Iniciar grabación. Detener abre una vista previa con Play y las acciones Enviar, Grabar de nuevo y Cancelar; cancelar no envía contenido.
3. Los límites de cinco minutos de audio y treinta segundos de video se aplican. Un límite de tamaño o una falla muestra un error y no produce un mensaje roto.
4. Las fotos estáticas enviadas por el chat son WebP con calidad 0.82; los GIF animados conservan su animación. Audio y video usan los códecs compactos preferidos o un formato alternativo soportado por el navegador. Si WebP no está disponible, la foto no se envía en otro formato.
5. Tanto el emisor como los destinatarios conectados pueden reproducir audio/video dentro de sus burbujas, en claro y oscuro. Las notas de voz muestran forma de onda y duración; las notas de video usan miniatura circular con Play y duración. El estado leído de los mensajes propios sigue la especificación enlazada.
6. Mensajes y notas respetan la conversación pública, privada o grupal abierta; no se envía una nota a otro destino por un cambio de vista durante la grabación.
7. Borrar historial, salir de un grupo o cerrar sesión revoca las notas solo para esa persona; las referencias de otros participantes siguen reproduciéndose.
8. Permisos denegados, dispositivos ausentes, formato no soportado, WebSocket desconectado y errores de carga se reportan claramente; las pistas de medios siempre se detienen.
9. La reproducción solo acepta MIME de medios permitidos y el servidor verifica los permisos de acceso antes de entregar el archivo.
