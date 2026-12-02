// puenteWebSocket.js - el navegador no puede abrir sockets TCP, asi que entra por
// WebSocket (que va sobre HTTP/443) y aqui lo conectamos al mismo ChatHub.
const { WebSocketServer } = require("ws");
const SesionChat = require("./sesionChat");
const MensajeDTO = require("../../dto/mensaje.dto");
const { decodificar } = require("../../domain/protocolo");

const LATIDO_MS = 30 * 1000; // ping periodico para que nginx no cierre conexiones quietas

class PuenteWebSocket {
  constructor(hub, ruta = "/ws") {
    this.hub = hub;
    this.ruta = ruta;
  }

  adjuntar(servidorHttp) {
    const wss = new WebSocketServer({ server: servidorHttp, path: this.ruta, maxPayload: 16 * 1024 });

    wss.on("connection", (ws) => {
      const canal = { enviar: (dto) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(dto)) };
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
      ws.on("close", () => sesion.cerrar());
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

    console.log(`[chat] WebSocket listo en ${this.ruta}`);
  }
}

module.exports = PuenteWebSocket;
