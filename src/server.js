// server.js - aqui se arma todo: se crean los servicios, se pasan a los controladores
// y se levantan los servidores (HTTP, WebSocket, TCP y UDP).
const http = require("http");
const path = require("path");
const express = require("express");

const settings = require("./config/settings");
const ChatHub = require("./services/chat/chatHub");
const PuenteWebSocket = require("./services/chat/puenteWebSocket");
const ServidorTcp = require("./services/chat/servidorTcp");
const ServidorUdp = require("./services/chat/servidorUdp");
const { AuthService } = require("./services/auth/authService");
const FtpService = require("./services/drive/ftpService");
const SmtpService = require("./services/correo/smtpService");
const ImapService = require("./services/correo/imapService");
const Pop3Service = require("./services/correo/pop3Service");
const AuthController = require("./controllers/authController");
const CorreoController = require("./controllers/correoController");
const DriveController = require("./controllers/driveController");
const ChatController = require("./controllers/chatController");
const { manejadorErrores } = require("./controllers/base");
const crearRutas = require("./routes");

function validarConfiguracion() {
  if (!settings.web.clave || !settings.web.secreto) {
    throw new Error("Falta APP_CLAVE o SESSION_SECRET (en .env, o en Environment Variables si es Vercel)");
  }
}

function cabecerasSeguridad(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: https:; frame-ancestors 'none'"
  );
  next();
}

// arma la app de Express (sin abrir puertos). Vercel usa esto directamente.
function crearApp() {
  validarConfiguracion();

  // servicios
  const hub = new ChatHub();
  const auth = new AuthService(settings.web);
  const ftp = new FtpService(settings.ftp);
  const smtp = new SmtpService(settings.correo);
  const lectores = { imap: new ImapService(settings.correo), pop3: new Pop3Service(settings.correo) };

  // controladores
  const rutas = crearRutas({
    authController: new AuthController(auth),
    correoController: new CorreoController(smtp, lectores),
    driveController: new DriveController(ftp),
    chatController: new ChatController(hub),
  });

  // web
  const app = express();
  app.set("trust proxy", 1); // estamos detras de nginx
  app.disable("x-powered-by");
  app.use(cabecerasSeguridad);
  app.use(express.json({ limit: "100kb" }));
  app.use("/api", rutas);
  app.use(express.static(path.join(__dirname, "..", "public")));
  app.use(manejadorErrores);
  return { app, hub };
}

// servidor tradicional (VPS): HTTP + WebSocket + TCP + UDP. En Vercel esto no se usa.
function iniciarServidor() {
  const { app, hub } = crearApp();
  const servidorHttp = http.createServer(app);
  new PuenteWebSocket(hub).adjuntar(servidorHttp);
  new ServidorTcp(hub, settings.chat.puertoTcp).iniciar();
  new ServidorUdp(hub, settings.chat.puertoUdp).iniciar();

  servidorHttp.listen(settings.web.puerto, () => {
    console.log(`[web] NetSuite en http://localhost:${settings.web.puerto}`);
  });
}

process.on("unhandledRejection", (error) => console.error("[error] promesa sin manejar:", error));

if (require.main === module) {
  try {
    iniciarServidor();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

// Vercel importa este archivo y usa la app exportada (sin puertos, sin WebSocket/TCP/UDP)
module.exports = require.main === module ? {} : crearApp().app;
