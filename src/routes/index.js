// routes/index.js - tabla de rutas de la API
const express = require("express");
const multer = require("multer");
const { manejar, trazar } = require("../controllers/base");

const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
const subidaChat = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

const nombreDe = (req) => String(req.query.ruta ?? req.body?.ruta ?? "/").split("/").pop() || "/";

function crearRutas({ authController, correoController, driveController, chatController, logsController, llamadasController, logs }) {
  const router = express.Router();

  // publicas
  router.post("/login", manejar(authController.login));
  router.post("/logout", manejar(authController.logout));

  // todo lo que sigue necesita sesion
  router.use(authController.requiereSesion);
  router.get("/sesion", manejar(authController.sesion));
  router.get(
    "/llamadas/turn-credentials",
    manejar(llamadasController.credenciales)
  );

  const lector = (req) => (req.query.protocolo === "pop3" ? "POP3" : "IMAP");

  router.get("/correo", trazar(logs, lector, (req) => `Listar bandeja (${req.query.limite || 20})`), manejar(correoController.bandeja));
  router.get("/correo/cuenta", manejar(correoController.cuenta));
  router.get("/correo/probar", trazar(logs, (req) => String(req.query.servicio || "").toUpperCase(), "Probar conexión"), manejar(correoController.probar));
  router.get("/correo/:id", trazar(logs, lector, (req) => `Leer correo #${req.params.id}`), manejar(correoController.leer));
  router.delete("/correo/:id", trazar(logs, "IMAP", (req) => `Eliminar correo #${req.params.id}`), manejar(correoController.eliminar));
  router.post("/correo/enviar", trazar(logs, "SMTP", "Enviar correo"), subida.array("adjuntos", 3), manejar(correoController.enviar));

  router.get("/drive", trazar(logs, "FTP", (req) => `Listar ${req.query.ruta || "/"}`), manejar(driveController.listar));
  router.get("/drive/descargar", trazar(logs, "FTP", (req) => `Descargar ${nombreDe(req)}`), manejar(driveController.descargar));
  router.get("/drive/vista", trazar(logs, "FTP", (req) => `Vista previa ${nombreDe(req)}`), manejar(driveController.vista));
  router.post("/drive/subir", trazar(logs, "FTP", "Subir archivo"), subida.single("archivo"), manejar(driveController.subir));
  router.post("/drive/carpeta", trazar(logs, "FTP", "Crear carpeta"), manejar(driveController.carpeta));
  router.post("/drive/renombrar", trazar(logs, "FTP", (req) => `Renombrar ${nombreDe(req)}`), manejar(driveController.renombrar));
  router.post("/drive/borrar", trazar(logs, "FTP", (req) => `Borrar ${nombreDe(req)}`), manejar(driveController.borrar));

  router.get("/chat/estado", manejar(chatController.estado));
  router.post("/chat/archivo", subidaChat.single("archivo"), manejar(chatController.subirArchivo));
  router.get("/chat/stickers", manejar(chatController.listarStickers));
  router.post("/chat/stickers", subidaChat.single("archivo"), manejar(chatController.subirSticker));
  router.get("/chat/stickers/:id", manejar(chatController.verSticker));
  router.get("/chat/archivo/:id", manejar(chatController.descargarArchivo));
  router.delete("/chat/archivo/:id/referencia/:referencia", manejar(chatController.revocarReferencia));

  router.get("/logs/flujo", logsController.flujo);
  router.get("/logs/archivos", manejar(logsController.archivos));
  router.get("/logs/historial", manejar(logsController.historial));

  return router;
}

module.exports = crearRutas;
