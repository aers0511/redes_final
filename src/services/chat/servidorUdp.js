// servidorUdp.js - servicio de estado por UDP (datagramas, sin conexion).
// Sirve para consultas rapidas: nc -u host 5001  y escribir PING o USUARIOS.
const dgram = require("dgram");
const { limpiar } = require("../../domain/ip");

class ServidorUdp {
  constructor(hub, puerto) {
    this.hub = hub;
    this.puerto = puerto;
  }

  iniciar() {
    const socket = dgram.createSocket("udp4");

    socket.on("message", (mensaje, remoto) => {
      const comando = mensaje.toString().trim().toUpperCase().slice(0, 40);
      this.hub.logs.registrar({ protocolo: "UDP", evento: `Datagrama ${comando || "(vacío)"}`, ip: limpiar(remoto.address), detalle: `puerto remoto ${remoto.port}` });
      const respuesta = this._responder(comando);
      socket.send(respuesta + "\n", remoto.port, remoto.address);
    });
    socket.on("error", (error) => console.error("[chat] UDP:", error.message));

    socket.bind(this.puerto, () => console.log(`[chat] UDP escuchando en el puerto ${this.puerto}`));
    return socket;
  }

  _responder(comando) {
    if (comando === "PING") return "PONG";
    if (comando === "USUARIOS") return JSON.stringify(this.hub.usuarios());
    return "Comandos: PING, USUARIOS";
  }
}

module.exports = ServidorUdp;
