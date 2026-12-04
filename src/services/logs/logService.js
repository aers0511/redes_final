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
    this.almacen = null;         // opcional: algo con agregar(entrada) y cargarRecientes(max) (ver almacenLogsFtp)
    this.arranque = new Date().toISOString();
  }

  // Conecta un almacen persistente: lo registrado desde ahora tambien se guarda, y el
  // historial de ejecuciones anteriores se recupera en segundo plano.
  conectarAlmacen(almacen) {
    this.almacen = almacen;
    almacen.cargarRecientes(MAX_HISTORIAL)
      .then((anteriores) => this.hidratar(anteriores))
      .catch((error) => console.error(`[logs] No se pudo recuperar el historial del FTP: ${error.message}`));
  }

  // Pone al frente las entradas de ejecuciones anteriores. Solo entran las anteriores al arranque
  // de este proceso: asi nunca se duplican con las que ya se registraron en memoria.
  hidratar(anteriores) {
    const previas = anteriores.filter((e) => e.t < this.arranque);
    this.historial = [...previas, ...this.historial].slice(-MAX_HISTORIAL);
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
    this._guardar(entrada);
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

  // extra: dato opcional que se agrega al detalle por defecto (por ejemplo, bytes transferidos)
  cerrar(id, { detalle, nivel = "info", extra = "" } = {}) {
    const activo = this.activos.get(id);
    if (!activo) return;
    this.activos.delete(id);
    this.registrar({
      protocolo: activo.protocolo,
      evento: "Cerrado",
      ip: activo.ip,
      usuario: activo.usuario,
      detalle: detalle ?? `${activo.detalle} · duró ${duracion(Date.now() - Date.parse(activo.desde))}${extra ? ` · ${extra}` : ""}`,
      nivel,
    });
    this.emit("activos");
  }

  snapshot() {
    return { historial: this.historial.slice(-500), activos: [...this.activos.values()] };
  }

  // guardar nunca debe romper el registro: si el almacen falla, el log en memoria sigue funcionando
  _guardar(entrada) {
    try { this.almacen?.agregar(entrada); } catch (error) { console.error("[logs] almacén:", error.message); }
  }

  _usuarioDe(ip) {
    try { return (ip && this.resolverUsuario?.(ip)) || ""; } catch { return ""; }
  }
}

module.exports = LogService;
