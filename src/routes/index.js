// routes/index.js - tabla de rutas de la API
const express = require("express");
const multer = require("multer");
const { manejar } = require("../controllers/base");

// Vercel limita el cuerpo completo de una petición a 4.5 MB. El límite por
// archivo se deja en 4 MB; el total de adjuntos también debe respetar ese máximo.
const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } });

function crearRutas({ authController, correoController, driveController, chatController }) {
  const router = express.Router();

  // publicas
  router.post("/login", manejar(authController.login));
  router.post("/logout", manejar(authController.logout));

  // todo lo que sigue necesita sesion
  router.use(authController.requiereSesion);
  router.get("/sesion", manejar(authController.sesion));

  router.get("/correo", manejar(correoController.bandeja));
  router.get("/correo/:id", manejar(correoController.leer));
  router.post("/correo/enviar", subida.array("adjuntos", 3), manejar(correoController.enviar));

  router.get("/drive", manejar(driveController.listar));
  router.get("/drive/descargar", manejar(driveController.descargar));
  router.post("/drive/subir", subida.single("archivo"), manejar(driveController.subir));
  router.post("/drive/carpeta", manejar(driveController.carpeta));
  router.post("/drive/borrar", manejar(driveController.borrar));

  router.get("/chat/estado", manejar(chatController.estado));

  return router;
}

module.exports = crearRutas;
