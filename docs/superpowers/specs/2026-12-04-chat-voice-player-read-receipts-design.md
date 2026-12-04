# Reproductor de voz y recibos de lectura del chat

> Estado: diseño aprobado; implementación y pruebas automatizadas completadas.

## Intención

Hacer que las notas de voz sean fáciles de reconocer y reproducir dentro de la conversación, y mostrar claramente si los mensajes enviados siguen sin leerse o ya fueron leídos. En grupos, solo cuentan como lectores quienes estaban conectados al enviarse el mensaje; los desconectados no retrasan el estado leído.

## Decisiones confirmadas por la persona usuaria

- La nota de voz debe seguir como referencia visual la imagen compartida: avatar, Play, forma de onda, duración y hora en una burbuja compacta.
- Un mensaje enviado y aún no leído muestra un punto tenue; al leerse, el punto usa el color de acento elegido en Personalización.
- Un mensaje se marca leído cuando el destinatario abre esa conversación.
- En grupos, el estado cambia a leído cuando todos los demás miembros conectados al enviarse hayan abierto la conversación; los miembros desconectados no cuentan para ese mensaje.
- Es suficiente mantener los mensajes pendientes y recibos en memoria; no se requiere conservarlos tras reiniciar el servidor.

## Propuesta de comportamiento

1. Las notas de voz usan un reproductor integrado en la burbuja con avatar, Play/Pausa, forma de onda con progreso, duración y hora.
2. Las notas de video se presentan como en la referencia compartida: miniatura recortada en un círculo, borde de acento y Play superpuesto al centro. La duración aparece dentro de la parte inferior del círculo; hora e indicador de lectura aparecen debajo. Al reproducir, el video conserva controles accesibles. No se cambia el fondo general del chat.
3. Todas las burbujas de mensajes propios muestran un indicador circular: tenue mientras quede algún destinatario por leer y con `--acento` cuando todos los destinatarios previstos lo hayan leído. El estado se anuncia también con texto accesible, no solo con color.
4. Al abrir una conversación seleccionada en una pestaña visible, el cliente confirma los mensajes recibidos que ya conoce. Los mensajes que llegan mientras esa conversación sigue visible se confirman inmediatamente. Cambiar a otra pestaña no confirma mensajes. El servidor envía actualizaciones de lectura a quien envió el mensaje.
5. El servidor asigna un identificador estable a cada mensaje y determina los lectores a partir de su propia membresía y conexiones, no de una lista enviada por el navegador. En grupos, el conjunto se fija al enviar con los miembros conectados excepto quien lo envió. Se considera a una persona como una sola lectora aunque tenga más de una pestaña o reconexión; cualquier sesión que abra la conversación confirma su lectura.
6. Los miembros desconectados al momento del envío no reciben ese mensaje ni cuentan como lectores esperados, conservando el comportamiento actual de entrega en vivo. Los miembros conectados que reciben el mensaje permanecen como lectores esperados aunque su conexión se interrumpa después; pueden confirmarlo al volver y abrir la conversación desde su historial local. Si un miembro sale o es expulsado del grupo, deja de contar como lector esperado para mensajes anteriores.
7. Un cierre de sesión voluntario conserva la regla existente de revocar los medios de esa persona. Una nota multimedia que venza antes de ser reproducida se muestra como no disponible y no cambia falsamente a leído.
8. La forma de onda se genera en el navegador cuando se pueda decodificar la nota. Si no se puede, se muestra una forma neutral y la nota sigue siendo reproducible; un fallo al dibujarla nunca impide enviar el audio.

La forma de onda se reduce a 48 alturas validadas; la duración se valida según el MIME y los límites actuales de grabación. El reproductor reutiliza el audio original como fuente y no inicia la reproducción hasta que la persona pulsa Play. La miniatura circular de video cambia a un marco apaisado al iniciar la reproducción para mantener visibles los controles nativos accesibles.

## Diseño visual

Se reutilizan los tokens actuales en vez de añadir una paleta paralela: `--acento` (estado leído y progreso), `--suave` (estado pendiente y metadatos), `--superficie` y `--linea`. La forma de onda permanece legible en ambos temas; la selección de progreso y el punto leído heredan la personalización. Se mantiene la tipografía de sistema existente.

```text
Nota propia
┌──────────────────────────────────────────────────────────┐
│ (avatar)  ▶  ▁▂▅▆▃▂▅▇▅▃▂▁      0:02      12:21   ●     │
└──────────────────────────────────────────────────────────┘
                                                      tenue / acento

Nota recibida
┌──────────────────────────────────────────────────────────┐
│ (avatar)  ▶  ▂▅▇▅▃▂▁▃▅▆▃▂      0:02      12:21          │
└──────────────────────────────────────────────────────────┘
```

La barra se adapta al ancho disponible en móvil; los controles conservan objetivos táctiles y foco de teclado visibles. No se añade animación decorativa: solo cambia el progreso durante la reproducción.

## Persistencia y despliegue

- No se añade una base de datos. Los recibos de lectura viven en el `ChatHub` en memoria y se liberan cuando se completa la lectura, se elimina la obligación de leer o expiran los medios existentes.
- La disponibilidad de medios conserva el límite actual de 8 MB por archivo y su vencimiento actual de dos horas. Un reinicio del proceso pierde la cola y los recibos pendientes.
- El README documenta Node.js con PM2 en un VPS y el repositorio también incluye una Function de Vercel. Como no se confirmó cuál está activo, esta propuesta toma como base el despliegue principal documentado: un único proceso Node.js de larga duración. Las instancias de Vercel no comparten la memoria del `ChatHub`, por lo que este diseño no garantiza recibos ni colas consistentes si el chat se sirve desde varias Functions.
- Los mensajes públicos y grupales esperan lectura solo de las personas conectadas cuando se envían; no se agrega entrega de mensajes a usuarios desconectados. Los mensajes privados conservan el requisito actual de que su destinatario esté conectado.

## Fuera de alcance

- Persistencia de recibos entre reinicios, sincronización entre dispositivos y almacenamiento permanente de medios.
- Entrega de mensajes a miembros desconectados; no se mantiene una cola de mensajes fuera de línea.
- Cambiar los límites o el ciclo de vida de los medios existentes.
- Mostrar una lista de quién leyó el mensaje o la hora exacta de lectura; solo se solicita el estado agregado mediante el punto.
- Cambiar el comportamiento actual de envío privado a usuarios desconectados.

## Criterios de aceptación

1. Las notas de voz se pueden reproducir desde la burbuja y muestran avatar, controles, forma de onda, duración y hora; las notas de video usan miniatura circular, borde de acento, Play centrado, duración sobre la imagen y hora debajo tanto al emisor como a los destinatarios.
2. Seleccionar una nota no inicia la grabación. La vista previa previa al envío conserva controles Play y el envío solo ocurre al confirmar.
3. Los mensajes enviados muestran el punto pendiente hasta que todos los destinatarios previstos abran la conversación; después usan el color configurado en Personalización.
4. Abrir una conversación visible marca como leídos sus mensajes recibidos; abrir un grupo no marca como leído un mensaje hasta que todos los miembros restantes lo hayan abierto.
5. Los miembros desconectados al enviarse un mensaje grupal no bloquean su recibo de lectura; solo se espera confirmación de quienes recibieron el mensaje en vivo.
6. Salir o ser retirado de un grupo, cerrar sesión, expirar medios o reiniciar el proceso no deja recibos permanentemente bloqueados; los casos que revocan medios respetan la regla existente de revocación por participante.
7. El estado se distingue sin depender únicamente del color y funciona con teclado, lectores de pantalla, tema claro/oscuro y diseño móvil.

## Supuesto de despliegue

La persona usuaria no sabe si el despliegue activo usa PM2 o Vercel Functions y pidió adaptar la solución a lo que ya existe. Se propone implementar contra el `ChatHub` del servidor Node.js documentado con PM2, sin añadir almacenamiento compartido. Si el despliegue real es Vercel Functions, se necesitaría un almacén compartido para cumplir la entrega a miembros desconectados; eso no está incluido y requiere cambiar la decisión de memoria solamente.
