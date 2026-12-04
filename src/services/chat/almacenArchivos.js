// almacenArchivos.js - archivos adjuntos del chat. Viven en memoria un rato y se borran solos.
const crypto = require("crypto");
const { ValidacionError } = require("../../domain/excepciones");

const TTL_MS = 2 * 60 * 60 * 1000;      // 2 horas
const MAX_TOTAL = 200 * 1024 * 1024;     // 200 MB entre todos
const MIME_PERMITIDOS = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp",
  "audio/webm", "audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4",
  "video/webm", "video/webm;codecs=vp8,opus", "video/mp4;codecs=avc1.42e01e,mp4a.40.2", "video/mp4",
]);
const MIME_MEDIA = new Set([...MIME_PERMITIDOS].filter((mime) => mime.startsWith("audio/") || mime.startsWith("video/")));
const participanteClave = (participante) => String(participante ?? "").toLowerCase();

class AlmacenArchivos {
  constructor() {
    this.archivos = new Map(); // id -> { id, nombre, mime, tamano, buffer, expira }
    this.total = 0;
    const barrido = setInterval(() => this._barrer(), 5 * 60 * 1000);
    barrido.unref?.();
  }

  guardar({ buffer, nombre, mime }) {
    this._barrer();
    if (this.total + buffer.length > MAX_TOTAL) {
      throw new ValidacionError("El almacenamiento temporal del chat alcanzó su límite");
    }
    const mimeNormalizado = String(mime ?? "").toLowerCase();
    const archivo = {
      id: crypto.randomBytes(12).toString("hex"),
      nombre: String(nombre || "archivo").slice(0, 120),
      mime: MIME_PERMITIDOS.has(mimeNormalizado) ? mimeNormalizado : "application/octet-stream",
      tamano: buffer.length,
      buffer,
      expira: Date.now() + TTL_MS,
      referencias: new Map(),
    };
    this.archivos.set(archivo.id, archivo);
    this.total += archivo.tamano;
    return this.meta(archivo.id);
  }

  crearReferencia(id, participante, conversacion) {
    const archivo = this.obtener(id);
    if (!archivo || !MIME_MEDIA.has(archivo.mime)) {
      throw new ValidacionError("El archivo multimedia ya no está disponible");
    }
    const referencia = crypto.randomBytes(24).toString("hex");
    archivo.referencias.set(referencia, {
      participante: participanteClave(participante),
      conversacion: String(conversacion ?? ""),
    });
    return referencia;
  }

  autorizar(id, referencia) {
    const archivo = this.obtener(id);
    return Boolean(archivo && archivo.referencias.has(String(referencia ?? "")));
  }

  revocarReferencia(id, referencia) {
    const archivo = this.obtener(id);
    if (!archivo || !archivo.referencias.delete(String(referencia ?? ""))) return false;
    if (MIME_MEDIA.has(archivo.mime) && archivo.referencias.size === 0) this._quitar(id, archivo);
    return true;
  }

  revocarParticipante(participante, conversacion) {
    const clave = participanteClave(participante);
    const filtrarConversacion = conversacion !== undefined;
    let revocadas = 0;
    for (const [id, archivo] of this.archivos) {
      if (archivo.expira < Date.now()) {
        this._quitar(id, archivo);
        continue;
      }
      for (const [token, referencia] of archivo.referencias) {
        if (referencia.participante !== clave) continue;
        if (filtrarConversacion && referencia.conversacion !== String(conversacion)) continue;
        archivo.referencias.delete(token);
        revocadas += 1;
      }
      if (MIME_MEDIA.has(archivo.mime) && archivo.referencias.size === 0) this._quitar(id, archivo);
    }
    return revocadas;
  }

  // datos publicos (lo que viaja en el mensaje); lanza error si ya no existe
  meta(id) {
    const a = this.obtener(id);
    if (!a) throw new ValidacionError("El archivo adjunto ya no está disponible");
    return { id: a.id, nombre: a.nombre, mime: a.mime, tamano: a.tamano };
  }

  obtener(id) {
    const a = this.archivos.get(String(id));
    if (!a) return null;
    if (a.expira < Date.now()) { this._quitar(a.id, a); return null; }
    return a;
  }

  _quitar(id, a) {
    if (!this.archivos.delete(id)) return;
    this.total -= a.tamano;
  }

  _barrer() {
    const ahora = Date.now();
    for (const [id, a] of this.archivos) if (a.expira < ahora) this._quitar(id, a);
  }
}

module.exports = AlmacenArchivos;
