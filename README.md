# NetSuite

Proyecto de Redes (1145C): correo (SMTP/IMAP/POP3), Drive (FTP) y chat (WebSocket, TCP y UDP).

## Despliegue en Vercel

El proyecto incluye una adaptación para Vercel:

- `public/` se publica como sitio estático.
- `api/[...path].js` atiende la API Express y el endpoint WebSocket `/api/ws`.
- `src/server.js` conserva el modo local tradicional y abre los listeners TCP/UDP reales.
- Los servicios SMTP, IMAP, POP3 y FTP se ejecutan como conexiones salientes desde la Function.

### Limitación importante: TCP y UDP entrantes

Vercel Functions no son servidores persistentes donde puedas ejecutar `net.createServer().listen(5000)` o `dgram.bind(5001)` para recibir conexiones externas. Por eso, en el despliegue de Vercel:

- El chat web funciona por WebSocket sobre HTTPS (WSS), en `/api/ws`.
- Los módulos de servidor TCP y UDP se conservan en `src/services/chat/` y siguen funcionando en el modo local/tradicional.
- Los listeners TCP y UDP no se inician en Vercel. No es posible usar `nc dominio 5000` ni `nc -u dominio 5001` contra el despliegue de Vercel.

Si la evaluación exige conexiones TCP y UDP reales desde clientes externos, ese requisito no puede cumplirse alojando exclusivamente en Vercel. Se necesitaría un host que permita listeners TCP/UDP entrantes. No se debe presentar el WebSocket como si fuera TCP/UDP crudo: son protocolos distintos.

### WebSocket en Vercel

Vercel admite WebSockets en Functions. Cada conexión queda asociada a una instancia y termina cuando se alcanza la duración máxima de la Function. El cliente intenta reconectarse automáticamente. El `ChatHub` actual mantiene usuarios en memoria; por tanto, distintas instancias de Functions no comparten automáticamente la misma sala. Para una sala consistente entre instancias se necesita almacenamiento/pub-sub compartido (por ejemplo Redis) y adaptar el hub.

### Pasos para publicar

1. Rota cualquier contraseña o secreto que haya estado en un `.env` compartido. Nunca subas `.env` al repositorio.
2. Sube el contenido del proyecto a un repositorio Git. El `.gitignore` excluye `.env`, `node_modules/` y `.vercel/`.
3. En Vercel selecciona **Add New → Project** y conecta el repositorio.
4. Framework Preset: **Other**. Build Command: vacío. Output Directory: `public` (también está indicado en `vercel.json`). Install Command: `npm install`.
5. En **Settings → Environment Variables**, configura las variables descritas abajo para Production (y Preview si las necesitas).
6. Activa Fluid Compute si el proyecto existente no lo tiene habilitado; es necesario para WebSockets.
7. Despliega y prueba primero login, correo, Drive y chat WebSocket.

### Variables de entorno en Vercel

Configura estas variables en el panel de Vercel. No uses el `.env` local para producción.

| Variable | Uso |
|---|---|
| `APP_CLAVE` | Clave de acceso a NetSuite |
| `SESSION_SECRET` | Secreto aleatorio largo para firmar cookies |
| `FTP_HOST` | Host público del servidor FTP (no `127.0.0.1`) |
| `FTP_PORT` | Puerto de control FTP, normalmente 21 |
| `FTP_USUARIO` | Usuario FTP |
| `FTP_PASSWORD` | Contraseña FTP |
| `FTP_SECURE` | `true` si el servidor usa FTPS explícito compatible |
| `CORREO_USUARIO` | Cuenta de correo |
| `CORREO_PASSWORD` | Contraseña de aplicación o credencial del proveedor |
| `SMTP_HOST` / `SMTP_PORT` | Servidor y puerto SMTP |
| `IMAP_HOST` / `IMAP_PORT` | Servidor y puerto IMAP |
| `POP3_HOST` / `POP3_PORT` | Servidor y puerto POP3 |
| `POP3_USUARIO` | Usuario POP3; si está vacío se usa `CORREO_USUARIO` |

`CHAT_TCP_PORT` y `CHAT_UDP_PORT` solo se usan al ejecutar el servidor tradicional fuera de Vercel.

### Restricciones de archivos

Vercel limita el cuerpo de una petición a 4.5 MB. Por eso, las cargas y adjuntos deben mantenerse por debajo de ese límite total. El límite individual configurado por Multer es 4 MB. Para archivos más grandes, se debe subir directamente a un almacenamiento externo mediante URL firmada o un flujo de carga dedicado.

El sistema de archivos de una Function no es almacenamiento permanente. El Drive sigue usando FTP; el servidor FTP debe ser accesible públicamente desde Vercel, aceptar conexiones de datos en modo pasivo y tener abierto su rango de puertos pasivos. Un FTP en `localhost` de Vercel no apunta a tu computadora ni a tu servidor FTP local.

### Comprobar el despliegue

- `https://TU-DOMINIO/` debe mostrar la interfaz.
- `https://TU-DOMINIO/api/sesion` debe responder `401` si no has iniciado sesión.
- Inicia sesión y prueba lectura/envío de correo y operaciones FTP.
- Abre dos navegadores y prueba el chat. Ten presente la limitación de estado en memoria entre instancias indicada arriba.
- No pruebes TCP/UDP crudo contra Vercel: esos listeners solo se abren con el servidor local/tradicional.

## Ejecución local completa (incluye TCP y UDP)

Requiere Node.js 22 o superior y un `.env` local:

```bash
npm install
cp .env.example .env
# Edita .env con tus credenciales
npm start
```

Abre `http://localhost:3000`.

Pruebas de sockets reales:

```bash
nc localhost 5000
nc -u localhost 5001
```

TCP acepta el protocolo de texto del proyecto. UDP responde a `PING` y `USUARIOS`.

## Seguridad

- Usa secretos distintos y largos para cada entorno.
- No guardes credenciales en Git ni en el frontend.
- Cambia inmediatamente las credenciales si un `.env` real fue compartido o publicado.
- El FTP sin TLS transmite credenciales sin cifrar; usa FTPS si tu servidor lo soporta.
- El límite de intentos de login actual está en memoria y no es un limitador distribuido entre instancias.
