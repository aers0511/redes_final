// servidorUdp.js - servicio de estado por UDP (datagramas, sin conexion).
// Sirve para consultas rapidas: nc -u host 5001  y escribir PING o USUARIOS.
//
// UDP no tiene conexiones, asi que para el registro se trata a cada origen (ip:puerto)
// como una "sesion" que se abre con su primer datagrama y se cierra tras un rato de silencio.
// Aparece en "En ejecución" y deja su resumen en el historial al cerrarse.
const dgram = require("dgram");
const { limpiar } = require("../../domain/ip");
const LimitadorRafagas = require("../../domain/limitadorRafagas");

const SILENCIO_MS = 30 * 1000;   // sin datagramas durante este tiempo, la sesion se cierra
const MAX_SESIONES = 500;        // tope por si alguien falsifica muchos origenes
const COMANDOS = ["PING", "USUARIOS"];

// el texto viene de la red: se quitan caracteres de control antes de mostrarlo
const limpiarTexto = (texto) => texto.replace(/[\x00-\x1f\x7f]/g, "?");

class ServidorUdp {
  constructor(hub, puerto, limitador = new LimitadorRafagas()) {
    this.hub = hub;
    this.puerto = puerto;
    this.limitador = limitador;
    this.sesiones = new Map(); // "ip:puerto" -> { idLog, datagramas, bytes, temporizador }
  }

  iniciar() {
    const socket = dgram.createSocket("udp4");
    socket.on("message", (mensaje, remoto) => this._atender(socket, mensaje, remoto));
    socket.on("error", (error) => {
      console.error("[chat] UDP:", error.message);
      this.hub.logs.registrar({ protocolo: "UDP", evento: "Error del servicio", detalle: error.message, nivel: "error" });
    });
    socket.bind(this.puerto, () => {
      console.log(`[chat] UDP escuchando en el puerto ${this.puerto}`);
      this.hub.logs.registrar({ protocolo: "UDP", evento: "Servicio iniciado", detalle: `escuchando en el puerto ${this.puerto}` });
    });
    return socket;
  }

  _atender(socket, mensaje, remoto) {
    const ip = limpiar(remoto.address);
    const comando = limpiarTexto(mensaje.toString().trim().toUpperCase().slice(0, 40));
    const conocido = COMANDOS.includes(comando);

    this._registrarSesion(ip, remoto.port, mensaje.length);
    this._registrarDatagrama(ip, remoto.port, comando, conocido, mensaje.length);

    socket.send(this._responder(comando) + "\n", remoto.port, remoto.address);
  }

  _registrarDatagrama(ip, puerto, comando, conocido, bytes) {
    const { registrar, omitidosPrevios } = this.limitador.evaluar(ip);
    if (omitidosPrevios) {
      this.hub.logs.registrar({ protocolo: "UDP", evento: "Ráfaga de datagramas", ip, detalle: `${omitidosPrevios} datagramas más no se detallaron (límite por minuto)`, nivel: "warn" });
    }
    if (!registrar) return;
    this.hub.logs.registrar({
      protocolo: "UDP", ip, nivel: conocido ? "info" : "warn",
      evento: conocido ? `Datagrama ${comando}` : `Datagrama desconocido ${comando || "(vacío)"}`,
      detalle: `puerto remoto ${puerto} · ${bytes} B`,
    });
  }

  _registrarSesion(ip, puerto, bytes) {
    const clave = `${ip}:${puerto}`;
    let sesion = this.sesiones.get(clave);
    if (!sesion) {
      if (this.sesiones.size >= MAX_SESIONES) return; // los datagramas se siguen registrando, solo no hay sesion
      sesion = { idLog: this.hub.logs.abrir({ protocolo: "UDP", ip, detalle: `Consultas desde el puerto ${puerto}` }), datagramas: 0, bytes: 0, temporizador: null };
      this.sesiones.set(clave, sesion);
    }
    sesion.datagramas++;
    sesion.bytes += bytes;
    this.hub.logs.actualizar(sesion.idLog, { detalle: `Consultas desde el puerto ${puerto} · ${sesion.datagramas} datagramas` });

    clearTimeout(sesion.temporizador);
    sesion.temporizador = setTimeout(() => {
      this.sesiones.delete(clave);
      this.hub.logs.cerrar(sesion.idLog, { detalle: `Consultas desde el puerto ${puerto} · ${sesion.datagramas} datagramas, ${sesion.bytes} B recibidos` });
    }, SILENCIO_MS);
    sesion.temporizador.unref?.(); // no debe impedir que el proceso termine
  }

  _responder(comando) {
    if (comando === "PING") return "PONG";
    if (comando === "USUARIOS") return JSON.stringify(this.hub.usuarios());
    return "Comandos: PING, USUARIOS";
  }
}

module.exports = ServidorUdp;
