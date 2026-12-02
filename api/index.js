// Vercel Node.js Function: API HTTP y WebSocket (/api/ws).
// Las conexiones WebSocket tienen duración limitada y el estado en memoria no
// se comparte entre instancias de Functions.
const http = require("http");
const crearAplicacion = require("../src/app");
const PuenteWebSocket = require("../src/services/chat/puenteWebSocket");

const { app, hub } = crearAplicacion();
const servidor = http.createServer(app);
new PuenteWebSocket(hub).adjuntar(servidor);

// Vercel administra el puerto y el ciclo de vida; no llamar listen().
module.exports = servidor;
