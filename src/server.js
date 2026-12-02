// Servidor local tradicional: HTTP + WebSocket + sockets TCP/UDP reales.
// En Vercel se utiliza api/[...path].js; allí no se abren listeners TCP/UDP.
const http = require("http");
const settings = require("./config/settings");
const crearAplicacion = require("./app");
const PuenteWebSocket = require("./services/chat/puenteWebSocket");
const ServidorTcp = require("./services/chat/servidorTcp");
const ServidorUdp = require("./services/chat/servidorUdp");

function main() {
  const { app, hub } = crearAplicacion({ servirArchivos: true });
  const servidorHttp = http.createServer(app);
  new PuenteWebSocket(hub, "/api/ws").adjuntar(servidorHttp);
  new ServidorTcp(hub, settings.chat.puertoTcp).iniciar();
  new ServidorUdp(hub, settings.chat.puertoUdp).iniciar();
  servidorHttp.listen(settings.web.puerto, () => {
    console.log(`[web] NetSuite en http://localhost:${settings.web.puerto}`);
  });
}

main();
