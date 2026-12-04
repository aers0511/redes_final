// puenteWebSocket.js - el navegador no puede abrir sockets TCP, asi que entra por
// WebSocket (que va sobre HTTP/443) y aqui lo conectamos al mismo ChatHub.
const { WebSocketServer } = require("ws");
const SesionChat = require("./sesionChat");
const MensajeDTO = require("../../dto/mensaje.dto");
const { decodificar } = require("../../domain/protocolo");
const { ipDeUpgrade } = require("../../domain/ip");

const LATIDO_MS = 30 * 1000; // ping periodico para que nginx no cierre conexiones quietas

class PuenteWebSocket {
  constructor(hub) {
    this.hub = hub;
  }

  adjuntar(servidorHttp) {
    const wss = new WebSocketServer({ server: servidorHttp, path: "/api/ws", maxPayload: 64 * 1024 });

    wss.on("connection", (ws, req) => {
      const ip = ipDeUpgrade(req);
      const idLog = this.hub.logs.abrir({ protocolo: "WebSocket", ip, detalle: "Conexión al chat" });
      const canal = { enviar: (dto) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(dto)), ip, protocolo: "WebSocket", idLog };
      const sesion = new SesionChat(this.hub, canal);
      ws.estaVivo = true;

      ws.on("pong", () => { ws.estaVivo = true; });
      ws.on("message", (datos) => {
        try {
          sesion.recibir(decodificar(datos.toString()));
        } catch (error) {
          canal.enviar(MensajeDTO.error(error.message));
        }
      });
      ws.on("close", () => { sesion.cerrar(); this.hub.logs.cerrar(idLog); });
      ws.on("error", () => ws.terminate());
    });

    const latido = setInterval(() => {
      for (const ws of wss.clients) {
        if (!ws.estaVivo) { ws.terminate(); continue; }
        ws.estaVivo = false;
        ws.ping();
      }
    }, LATIDO_MS);
    wss.on("close", () => clearInterval(latido));

    console.log("[chat] WebSocket listo en /api/ws");
  }
}

module.exports = PuenteWebSocket;
