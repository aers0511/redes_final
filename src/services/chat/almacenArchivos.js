// almacenArchivos.js - archivos adjuntos del chat. Viven en memoria un rato y se borran solos.
const crypto = require("crypto");
const { ValidacionError } = require("../../domain/excepciones");

const TTL_MS = 2 * 60 * 60 * 1000;      // 2 horas
const MAX_TOTAL = 200 * 1024 * 1024;     // 200 MB entre todos
const IMAGENES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

class AlmacenArchivos {
  constructor() {
    this.archivos = new Map(); // id -> { id, nombre, mime, tamano, buffer, expira }
    this.total = 0;
    const barrido = setInterval(() => this._barrer(), 5 * 60 * 1000);
    barrido.unref?.();
  }

  guardar({ buffer, nombre, mime }) {
    const archivo = {
      id: crypto.randomBytes(12).toString("hex"),
      nombre: String(nombre || "archivo").slice(0, 120),
      mime: IMAGENES.has(mime) ? mime : "application/octet-stream", // solo imagenes se muestran en linea
      tamano: buffer.length,
      buffer,
      expira: Date.now() + TTL_MS,
    };
    this.archivos.set(archivo.id, archivo);
    this.total += archivo.tamano;
    // si nos pasamos de memoria, se borran los mas viejos
    for (const [id, a] of this.archivos) {
      if (this.total <= MAX_TOTAL) break;
      if (id !== archivo.id) this._quitar(id, a);
    }
    return this.meta(archivo.id);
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
    this.archivos.delete(id);
    this.total -= a.tamano;
  }

  _barrer() {
    const ahora = Date.now();
    for (const [id, a] of this.archivos) if (a.expira < ahora) this._quitar(id, a);
  }
}

module.exports = AlmacenArchivos;
