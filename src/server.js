// server.js - servidor tradicional (VPS / local): HTTP + WebSocket + TCP + UDP.
// La app de Express se arma en app.js (la misma que usa Vercel).
const http = require("http");

const settings = require("./config/settings");
const crearAplicacion = require("./app");
const PuenteWebSocket = require("./services/chat/puenteWebSocket");
const ServidorTcp = require("./services/chat/servidorTcp");
const ServidorUdp = require("./services/chat/servidorUdp");

function iniciarServidor() {
  const { app, hub, almacenLogs } = crearAplicacion({ servirArchivos: true, persistirLogs: settings.logs.persistir });
  if (almacenLogs) {
    almacenLogs.iniciar();
    guardarAlApagar(almacenLogs);
  }
  const servidorHttp = http.createServer(app);
  new PuenteWebSocket(hub).adjuntar(servidorHttp);
  new ServidorTcp(hub, settings.chat.puertoTcp).iniciar();
  new ServidorUdp(hub, settings.chat.puertoUdp).iniciar();

  servidorHttp.listen(settings.web.puerto, () => {
    console.log(`[web] NetSuite en http://localhost:${settings.web.puerto}`);
  });
}

// PM2 y systemd apagan con SIGINT/SIGTERM: antes de salir se guarda lo que falte del historial.
// Si el FTP no responde, a los 5 s se sale igual para no dejar el proceso colgado.
function guardarAlApagar(almacenLogs) {
  let cerrando = false;
  const salir = async (senal) => {
    if (cerrando) return;
    cerrando = true;
    console.log(`[web] ${senal}: guardando el historial de logs antes de salir`);
    setTimeout(() => process.exit(0), 5000).unref();
    await almacenLogs.detener().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", () => salir("SIGINT"));
  process.on("SIGTERM", () => salir("SIGTERM"));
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

module.exports = require.main === module ? {} : crearAplicacion({ servirArchivos: true }).app;
