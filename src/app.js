// Crea la aplicación HTTP sin abrir puertos. Se comparte entre el servidor local
// tradicional y la Function de Vercel.
const path = require("path");
const express = require("express");
const settings = require("./config/settings");
const ChatHub = require("./services/chat/chatHub");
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

function cabecerasSeguridad(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; img-src 'self' data: https:; frame-ancestors 'none'");
  next();
}

function crearAplicacion({ servirArchivos = false } = {}) {
  if (!settings.web.clave || !settings.web.secreto) {
    throw new Error("Faltan APP_CLAVE o SESSION_SECRET en las variables de entorno.");
  }

  const hub = new ChatHub();
  const auth = new AuthService(settings.web);
  const ftp = new FtpService(settings.ftp);
  const smtp = new SmtpService(settings.correo);
  const lectores = { imap: new ImapService(settings.correo), pop3: new Pop3Service(settings.correo) };

  const rutas = crearRutas({
    authController: new AuthController(auth),
    correoController: new CorreoController(smtp, lectores),
    driveController: new DriveController(ftp),
    chatController: new ChatController(hub),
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

  app.use("/api", rutas);
  if (servirArchivos) app.use(express.static(path.join(__dirname, "..", "public")));
  app.use(manejadorErrores);
  return { app, hub };
}

module.exports = crearAplicacion;
