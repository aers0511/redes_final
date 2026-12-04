# NetSuite

Proyecto final de Redes (1145C). Una mini suite tipo Google hecha en Node.js:

| Módulo | Qué hace | Protocolos |
|---|---|---|
| Correo | Enviar y leer correo | SMTP, IMAP, POP3 |
| Drive | Explorar, subir y descargar archivos | FTP |
| Chat | Chat público y privado | TCP, UDP y WebSocket |

## Idea general

El navegador solo habla HTTPS (puerto 443) con el servidor. El servidor es quien usa
los protocolos de red. Así funciona aunque la red de la escuela bloquee puertos raros.

```
Navegador ──HTTPS / WSS (443)──▶ Nginx ──▶ Node.js ──▶ FTP, SMTP, IMAP, POP3
                                              ├──▶ servidor TCP del chat  (5000)
                                              └──▶ servidor UDP de estado (5001)
```

## Estructura

```
src/
  config/       lee el .env
  domain/       reglas: protocolo del chat, validación de nombres, excepciones
  dto/          objetos que solo guardan datos (mensaje, correo, archivo, resultado)
  services/     toda la lógica de red (chat, ftp, smtp, imap, pop3, auth)
  controllers/  reciben la petición, llaman al servicio y regresan un ResultadoDTO
  routes/       tabla de rutas de la API
  server.js     arma todo (inyección de dependencias) y levanta los servidores
public/         la web (HTML, CSS y JS sin frameworks)
```

Flujo: `Ruta → Controller → Service → red`. Los services reciben su configuración por el
constructor, así se pueden cambiar o probar sin tocar lo demás. Para leer correo,
`ImapService` y `Pop3Service` tienen los mismos métodos (`listar`, `leer`), por eso el
controller escoge uno según el parámetro `?protocolo=`.

El POP3 está hecho a mano con sockets TLS (`services/correo/clientePop3.js`).

## Instalación local

```bash
npm install
cp .env.example .env     # y llena tus datos
npm start                # http://localhost:3000
```

Necesitas Node 18 o más nuevo.

**Gmail:** activa la verificación en dos pasos, crea una "contraseña de aplicación" y
ponla en `CORREO_PASSWORD`. En Gmail → Configuración → Reenvío y correo POP/IMAP activa IMAP y POP.

**FTP para el Drive** (en Ubuntu):

```bash
sudo apt install vsftpd
sudo adduser drive
# en /etc/vsftpd.conf: local_enable=YES y write_enable=YES
sudo systemctl restart vsftpd
```

Después pon `FTP_USUARIO` y `FTP_PASSWORD` en el `.env`. En producción, el mismo FTP
configurado para Drive también almacena los adjuntos del chat: NetSuite crea automáticamente
`/NetSuite/Chat` y guarda cada archivo junto con un pequeño JSON de metadatos. No se mezclan
con los archivos que el usuario sube a `/Drive` y no se borran al reiniciar una Function de Vercel.

El usuario FTP debe tener permisos de lectura, escritura y creación de carpetas. No se requieren
variables nuevas: se reutilizan `FTP_HOST`, `FTP_PORT`, `FTP_USUARIO`, `FTP_PASSWORD` y
`FTP_SECURE`, además de `SESSION_SECRET` para firmar referencias de reproducción.

## Probar el chat por TCP y UDP

```bash
nc localhost 5000        # escribe tu nombre y luego tus mensajes
nc -u localhost 5001     # escribe PING o USUARIOS
```

Los mensajes de `nc` aparecen en la página y los de la página aparecen en `nc`.
También se aceptan mensajes en JSON de una línea:
`{"tipo":"privado","destino":"Ana","texto":"hola"}`.

## Publicarlo en tu servidor

1. **DNS:** en Vercel (Domains → DNS Records) agrega un registro **A**: nombre `netsuite`,
   valor la IP de tu servidor.
2. **Node en segundo plano:**
   ```bash
   sudo npm i -g pm2
   pm2 start src/server.js --name netsuite
   pm2 save && pm2 startup
   ```
3. **Nginx** (`/etc/nginx/sites-available/netsuite`):
   ```nginx
   server {
     listen 80;
     server_name netsuite.tudominio.com;
     client_max_body_size 30m;

     location /api/ws {
       proxy_pass http://127.0.0.1:3000;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_read_timeout 3600s;
     }
     location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $remote_addr;
       proxy_set_header X-Forwarded-Proto $scheme;
     }
   }
   ```
   ```bash
   sudo ln -s /etc/nginx/sites-available/netsuite /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d netsuite.tudominio.com
   ```
4. **Firewall:** abre 80 y 443. Los puertos 5000/tcp y 5001/udp solo si quieres que el
   chat por TCP/UDP se use desde afuera (`sudo ufw allow 5000/tcp` y `sudo ufw allow 5001/udp`).

## Seguridad básica

- La página pide una clave (`APP_CLAVE`) y usa una cookie firmada, `HttpOnly` y `SameSite=Strict`.
- Hay un límite de intentos de login por IP.
- Los nombres de archivo y rutas del Drive se limpian para no salirse de la carpeta raíz.
- Todo texto que llega del chat o del correo se muestra como texto, nunca como HTML.
- El chat por TCP/UDP no pide clave; si lo abres a internet, es público.

## Personalización y foto de perfil

- **Foto de perfil**: se elige en la pantalla "Antes de empezar" (tomar foto, elegir imagen, emoji o icono) y se cambia tocando tu avatar en el chat o en *Personalizar → Perfil*. La foto se reduce a 96×96 en el navegador (~5 KB) y el servidor la valida (`src/domain/perfil.js`) y la reparte a los demás conectados.
- **Personalizar** (botón en el menú): tema, color de acento, tamaño de texto, esquinas, densidad y animaciones, más opciones propias de Correo, Drive, Chat y Logs. Se guardan en el navegador (`localStorage`).
- Para agregar una opción nueva basta una línea en `ESQUEMA` de `public/js/preferencias.js` (y su CSS si hace falta).
- **Celular**: los campos de texto usan mínimo 16 px, así Safari de iPhone no hace zoom al tocarlos (el pellizco para acercar sigue funcionando).
