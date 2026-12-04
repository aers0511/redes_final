// logService.js - registro de los protocolos que se ejecutan: conexiones activas + historial.
// Todo vive en memoria (anillo de MAX_HISTORIAL entradas) y avisa por eventos para el tiempo real.
const { EventEmitter } = require("events");

const MAX_HISTORIAL = 1000;

const duracion = (ms) => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${s % 60} s`;
};

class LogService extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
    this.historial = [];
    this.activos = new Map(); // id -> { id, protocolo, ip, usuario, detalle, desde }
    this.contador = 0;
    this.resolverUsuario = null; // (ip) => nombre del chat conectado desde esa IP
  }

  registrar({ protocolo, evento, ip = "", usuario = "", detalle = "", nivel = "info" }) {
    const entrada = {
      id: ++this.contador,
      t: new Date().toISOString(),
      protocolo,
      nivel, // info | warn | error
      evento,
      ip,
      usuario: usuario || this._usuarioDe(ip),
      detalle,
    };
    this.historial.push(entrada);
    if (this.historial.length > MAX_HISTORIAL) this.historial.shift();
    this.emit("log", entrada);
    return entrada;
  }

  // algo que dura (una conexion, una operacion FTP...): aparece en "activos" hasta que se cierra
  abrir({ protocolo, ip, usuario = "", detalle = "" }) {
    const id = ++this.contador;
    const activo = { id, protocolo, ip, usuario: usuario || this._usuarioDe(ip), detalle, desde: new Date().toISOString() };
    this.activos.set(id, activo);
    this.registrar({ protocolo, evento: "Abierto", ip, usuario: activo.usuario, detalle });
    this.emit("activos");
    return id;
  }

  actualizar(id, cambios) {
    const activo = this.activos.get(id);
    if (!activo) return;
    Object.assign(activo, cambios);
    this.emit("activos");
  }

  cerrar(id, { detalle, nivel = "info" } = {}) {
    const activo = this.activos.get(id);
    if (!activo) return;
    this.activos.delete(id);
    this.registrar({
      protocolo: activo.protocolo,
      evento: "Cerrado",
      ip: activo.ip,
      usuario: activo.usuario,
      detalle: detalle ?? `${activo.detalle} · duró ${duracion(Date.now() - Date.parse(activo.desde))}`,
      nivel,
    });
    this.emit("activos");
  }

  snapshot() {
    return { historial: this.historial.slice(-500), activos: [...this.activos.values()] };
  }

  _usuarioDe(ip) {
    try { return (ip && this.resolverUsuario?.(ip)) || ""; } catch { return ""; }
  }
}

module.exports = LogService;
