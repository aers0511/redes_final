// almacenLogsFtp.js - guarda el historial de logs en el FTP como bitacora (JSON Lines).
//
// Un archivo por dia: logs-AAAA-MM-DD.jsonl, una entrada por linea. Escribir en lote
// (cada pocos segundos) evita abrir una conexion FTP por cada evento, y si el FTP se cae
// las entradas esperan en memoria (con tope) y se reintentan en el siguiente ciclo.
// Este servicio usa FtpService directo, nunca "trazar", asi que sus propias operaciones
// no generan logs (si no, se alimentaria a si mismo).
const { ValidacionError } = require("../../domain/excepciones");

const PATRON_ARCHIVO = /^logs-(\d{4}-\d{2}-\d{2})\.jsonl$/;
const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DIA_MS = 24 * 60 * 60 * 1000;
const LIMITE_CONSULTA = 5000;

const nombreDe = (fecha) => `logs-${fecha}.jsonl`;
const recortar = (valor, maximo) => String(valor ?? "").slice(0, maximo);

// lo que viene de red (nombres, comandos UDP) nunca debe inflar el archivo
const compactar = (e) => ({
  id: e.id, t: e.t, protocolo: recortar(e.protocolo, 20), nivel: recortar(e.nivel, 10),
  evento: recortar(e.evento, 120), ip: recortar(e.ip, 64), usuario: recortar(e.usuario, 60), detalle: recortar(e.detalle, 300),
});

const esEntrada = (e) => e && typeof e === "object" && typeof e.t === "string" && Number.isFinite(Date.parse(e.t)) &&
  typeof e.protocolo === "string" && typeof e.evento === "string";

class AlmacenLogsFtp {
  constructor(ftp, { zonaHoraria = "UTC", intervaloMs = 10_000, maxPendientes = 5000, retencionDias = 30, maxBytesArchivo = 8 * 1024 * 1024 } = {}) {
    this.ftp = ftp; // FtpService confinado a FTP_LOGS_ROOT
    this.intervaloMs = intervaloMs;
    this.maxPendientes = maxPendientes;
    this.retencionDias = retencionDias;
    this.maxBytesArchivo = maxBytesArchivo;
    this.pendientes = [];
    this.perdidas = 0;
    this.enFallo = false; // para avisar una sola vez por caida y no llenar la consola
    this._vaciando = null;
    this._temporizadores = [];
    this._formato = this._crearFormato(zonaHoraria);
  }

  // ---------- escritura ----------

  agregar(entrada) {
    this.pendientes.push(compactar(entrada));
    if (this.pendientes.length > this.maxPendientes) {
      this.pendientes.shift();
      this.perdidas++;
    }
  }

  iniciar() {
    const vaciar = setInterval(() => this.vaciar(), this.intervaloMs);
    const depurar = setInterval(() => this.depurar(), DIA_MS);
    for (const t of [vaciar, depurar]) t.unref?.();
    this._temporizadores = [vaciar, depurar];
    this.depurar();
  }

  async detener() {
    this._temporizadores.forEach(clearInterval);
    this._temporizadores = [];
    await this.vaciar();
  }

  // una sola escritura a la vez: si ya hay una en curso, quien llame espera a esa
  vaciar() {
    if (this._vaciando) return this._vaciando;
    if (!this.pendientes.length) return Promise.resolve();
    this._vaciando = this._escribir().finally(() => { this._vaciando = null; });
    return this._vaciando;
  }

  async _escribir() {
    const lote = this.pendientes.splice(0);
    const porDia = new Map();
    for (const entrada of lote) {
      const dia = this._dia(entrada.t);
      porDia.set(dia, [...(porDia.get(dia) ?? []), entrada]);
    }
    const fallidas = [];
    for (const [dia, entradas] of porDia) {
      try {
        const texto = entradas.map((e) => JSON.stringify(e) + "\n").join("");
        await this.ftp.anexar(Buffer.from(texto, "utf8"), "/", nombreDe(dia));
      } catch (error) {
        fallidas.push(...entradas);
        if (!this.enFallo) console.error(`[logs] No se pudo guardar el historial en el FTP: ${error.message}`);
        this.enFallo = true;
      }
    }
    if (!fallidas.length) {
      if (this.enFallo) console.log("[logs] El historial en el FTP volvió a guardarse.");
      this.enFallo = false;
      return;
    }
    // las que fallaron van al frente (son mas viejas); si no caben, se descartan las mas antiguas
    this.pendientes.unshift(...fallidas);
    const sobran = this.pendientes.length - this.maxPendientes;
    if (sobran > 0) { this.pendientes.splice(0, sobran); this.perdidas += sobran; }
  }

  // ---------- lectura ----------

  async listarFechas() {
    const archivos = await this.ftp.listar("/");
    return archivos
      .filter((a) => !a.esCarpeta)
      .map((a) => PATRON_ARCHIVO.exec(a.nombre)?.[1])
      .filter(Boolean)
      .sort()
      .reverse(); // mas reciente primero
  }

  // las ultimas "max" entradas guardadas, de la mas vieja a la mas nueva (para recuperar el historial al arrancar)
  async cargarRecientes(max) {
    let resultado = [];
    for (const fecha of await this.listarFechas()) {
      resultado = [...(await this._leerDia(fecha)), ...resultado];
      if (resultado.length >= max) break;
    }
    return resultado.slice(-max);
  }

  // consulta de un dia con filtros opcionales; devuelve las ultimas "limite" entradas en orden cronologico
  async consultarDia(fecha, { protocolo = "", texto = "", limite = 500 } = {}) {
    if (!PATRON_FECHA.test(String(fecha))) throw new ValidacionError("Fecha no válida (usa AAAA-MM-DD)");
    const q = String(texto).trim().toLowerCase();
    const filtradas = (await this._leerDia(fecha)).filter((e) =>
      (!protocolo || e.protocolo === protocolo) &&
      (!q || `${e.ip} ${e.usuario} ${e.evento} ${e.detalle} ${e.protocolo}`.toLowerCase().includes(q)));
    const tope = Math.min(Math.max(Number(limite) || 500, 1), LIMITE_CONSULTA);
    return { fecha, total: filtradas.length, entradas: filtradas.slice(-tope) };
  }

  async _leerDia(fecha) {
    let buffer;
    try {
      buffer = await this.ftp.leerBuffer(`/${nombreDe(fecha)}`, this.maxBytesArchivo);
    } catch (error) {
      if (/550|not found|no such/i.test(error.message)) return []; // ese dia no tiene archivo
      throw error;
    }
    const entradas = [];
    for (const linea of buffer.toString("utf8").split("\n")) {
      if (!linea.trim()) continue;
      try {
        const e = JSON.parse(linea);
        if (esEntrada(e)) entradas.push(e);
      } catch { /* una linea cortada (apagado a medias) no debe tirar todo el archivo */ }
    }
    return entradas;
  }

  // ---------- mantenimiento ----------

  async depurar() {
    if (!(this.retencionDias > 0)) return; // 0 = conservar todo
    try {
      const limite = this._dia(new Date(Date.now() - this.retencionDias * DIA_MS).toISOString());
      for (const fecha of await this.listarFechas()) {
        if (fecha < limite) await this.ftp.borrar(`/${nombreDe(fecha)}`, false);
      }
    } catch (error) {
      console.error(`[logs] No se pudo depurar el historial antiguo: ${error.message}`);
    }
  }

  // AAAA-MM-DD segun la zona horaria configurada (en-CA ya da ese formato)
  _dia(iso) {
    return this._formato.format(new Date(iso));
  }

  _crearFormato(zona) {
    const opciones = { year: "numeric", month: "2-digit", day: "2-digit" };
    try {
      return new Intl.DateTimeFormat("en-CA", { ...opciones, timeZone: zona });
    } catch {
      console.error(`[logs] Zona horaria "${zona}" no válida, se usa UTC.`);
      return new Intl.DateTimeFormat("en-CA", { ...opciones, timeZone: "UTC" });
    }
  }
}

module.exports = AlmacenLogsFtp;
