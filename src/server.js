// server.js - servidor tradicional (VPS / local): HTTP + WebSocket + TCP + UDP.
// La app de Express se arma en app.js (la misma que usa Vercel).
const http = require("http");

const settings = require("./config/settings");
const crearAplicacion = require("./app");
const PuenteWebSocket = require("./services/chat/puenteWebSocket");
const ServidorTcp = require("./services/chat/servidorTcp");
const ServidorUdp = require("./services/chat/servidorUdp");

function iniciarServidor() {
  const { app, hub } = crearAplicacion({ servirArchivos: true });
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

module.exports = require.main === module ? {} : crearAplicacion({ servirArchivos: true }).app;
