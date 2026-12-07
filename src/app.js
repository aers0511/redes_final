// Crea la aplicación HTTP sin abrir puertos. Se comparte entre el servidor local
// tradicional y la Function de Vercel.
const path = require("path");
const express = require("express");
const settings = require("./config/settings");
const ChatHub = require("./services/chat/chatHub");
const AlmacenArchivos = require("./services/chat/almacenArchivos");
const AlmacenStickers = require("./services/chat/almacenStickers");
const { AuthService } = require("./services/auth/authService");
const FtpService = require("./services/drive/ftpService");
const SmtpService = require("./services/correo/smtpService");
const ImapService = require("./services/correo/imapService");
const Pop3Service = require("./services/correo/pop3Service");
const AuthController = require("./controllers/authController");
const CorreoController = require("./controllers/correoController");
const DriveController = require("./controllers/driveController");
const ChatController = require("./controllers/chatController");
const LogsController = require("./controllers/logsController");
const LogService = require("./services/logs/logService");
const AlmacenLogsFtp = require("./services/logs/almacenLogsFtp");
const crearLlamadasController = require("./controllers/llamadasController");
const { ipDeReq } = require("./domain/ip");
const { manejadorErrores } = require("./controllers/base");
const crearRutas = require("./routes");

function cabecerasSeguridad(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; img-src 'self' data: blob: https:; media-src 'self' blob:; frame-ancestors 'none'");
  next();
}

// persistirLogs: guarda el historial de logs en el FTP. Solo tiene sentido en un servidor de larga
// duracion (server.js); en Vercel, cada Function vive poco y no se activa.
function crearAplicacion({ servirArchivos = false, persistirLogs = false } = {}) {
  if (!settings.web.clave || !settings.web.secreto) {
    throw new Error("Faltan APP_CLAVE o SESSION_SECRET en las variables de entorno.");
  }

  const logs = new LogService();
  // tercer cliente FTP, confinado a su propia raíz (FTP_LOGS_ROOT)
  const almacenLogs = persistirLogs
    ? new AlmacenLogsFtp(new FtpService(settings.ftp, settings.ftp.logsRoot), { zonaHoraria: settings.logs.zonaHoraria, retencionDias: settings.logs.retencionDias })
    : null;
  if (almacenLogs) logs.conectarAlmacen(almacenLogs);
  const auth = new AuthService(settings.web);
  // Dos clientes FTP independientes: cada uno queda confinado a su propia raíz.
  const ftpDrive = new FtpService(settings.ftp, settings.ftp.driveRoot);
  const ftpChat = new FtpService(settings.ftp, settings.ftp.chatRoot);
  const almacenChat = new AlmacenArchivos(ftpChat, settings.web.secreto);
  const hub = new ChatHub(logs, almacenChat);
  const smtp = new SmtpService(settings.correo);
  const lectores = { imap: new ImapService(settings.correo), pop3: new Pop3Service(settings.correo) };

  const rutas = crearRutas({
    authController: new AuthController(auth),
    correoController: new CorreoController(smtp, lectores, settings.correo),
    driveController: new DriveController(ftpDrive),
    chatController: new ChatController(hub, ftpChat, new AlmacenStickers(ftpChat)),
    logsController: new LogsController(logs, almacenLogs),
    llamadasController: crearLlamadasController(settings.turn),
    logs,
  });

  const app = express();
  // Vercel termina TLS delante de la Function; también funciona detrás de Nginx.
  app.set("trust proxy", true);
  app.disable("x-powered-by");
  // Las rutas de API contienen información de sesión y datos dinámicos.
  // Evitar respuestas 304 y reutilización de respuestas almacenadas.
  app.set("etag", false);

  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    next();
  });
  app.use(cabecerasSeguridad);
  app.use(express.json({ limit: "100kb" }));

  // Diagnóstico temporal de Vercel
  app.get("/api/health", (req, res) => {
    res.status(200).json({
      ok: true,
      mensaje: "Express está funcionando",
      metodo: req.method,
      url: req.url,
      originalUrl: req.originalUrl,
      entorno: process.env.VERCEL ? "Vercel" : "Local"
    });
  });

  // registro HTTP general (las operaciones SMTP/IMAP/POP3/FTP se registran aparte, con su protocolo)
  app.use("/api", (req, res, next) => {
    if (req.path === "/logs/flujo") return next();
    const inicio = Date.now();
    res.on("finish", () => {
      if (res.locals.trazado) return;
      logs.registrar({
        protocolo: "HTTP",
        evento: `${req.method} ${req.originalUrl.split("?")[0]}`,
        ip: ipDeReq(req),
        detalle: `${res.statusCode} · ${Date.now() - inicio} ms`,
        nivel: res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
      });
    });
    next();
  });

  app.use("/api", rutas);
  if (servirArchivos) app.use(express.static(path.join(__dirname, "..", "public"), { etag: true, setHeaders: (res) => res.setHeader("Cache-Control", "no-cache") })); // siempre revalida: así nadie mezcla HTML y JS de versiones distintas
  app.use(manejadorErrores);
  return { app, hub, almacenLogs };
}

module.exports = crearAplicacion;
