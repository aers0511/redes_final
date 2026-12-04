// servidorTcp.js - servidor TCP crudo del chat (net). Se puede probar con: nc host 5000
const net = require("net");
const SesionChat = require("./sesionChat");
const MensajeDTO = require("../../dto/mensaje.dto");
const { limpiar } = require("../../domain/ip");
const { codificar, decodificar, LectorLineas } = require("../../domain/protocolo");

const INACTIVIDAD_MS = 10 * 60 * 1000;

class ServidorTcp {
  constructor(hub, puerto) {
    this.hub = hub;
    this.puerto = puerto;
  }

  iniciar() {
    const servidor = net.createServer((socket) => this._atender(socket));
    servidor.listen(this.puerto, () => console.log(`[chat] TCP escuchando en el puerto ${this.puerto}`));
    return servidor;
  }

  _atender(socket) {
    const lector = new LectorLineas();
    const ip = limpiar(socket.remoteAddress);
    const idLog = this.hub.logs.abrir({ protocolo: "TCP", ip, detalle: `Conexión al chat · puerto remoto ${socket.remotePort}` });
    const canal = { enviar: (dto) => socket.write(codificar(dto)), ip, protocolo: "TCP", idLog };
    const sesion = new SesionChat(this.hub, canal);

    socket.setTimeout(INACTIVIDAD_MS, () => socket.destroy());
    canal.enviar(MensajeDTO.sistema("Escribe tu nombre para entrar"));

    socket.on("data", (datos) => {
      try {
        for (const linea of lector.agregar(datos)) sesion.recibir(decodificar(linea));
      } catch (error) {
        canal.enviar(MensajeDTO.error(error.message));
      }
    });
    socket.on("close", () => { sesion.cerrar(); this.hub.logs.cerrar(idLog); });
    socket.on("error", () => socket.destroy());
  }
}

module.exports = ServidorTcp;
