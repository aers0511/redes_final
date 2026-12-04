// Almacen persistente de adjuntos. En produccion usa el mismo FTP que Drive;
// sin FTP conserva el modo en memoria para pruebas unitarias/locales antiguas.
const crypto = require("crypto");
const { ValidacionError } = require("../../domain/excepciones");

const TTL_MS = 2 * 60 * 60 * 1000;
const MAX_TOTAL = 200 * 1024 * 1024;
const MIME_PERMITIDOS = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp",
  "audio/webm", "audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4",
  "video/webm", "video/webm;codecs=vp8,opus", "video/mp4;codecs=avc1.42e01e,mp4a.40.2", "video/mp4",
  "application/octet-stream",
]);
const MIME_MEDIA = new Set([...MIME_PERMITIDOS].filter((mime) => mime.startsWith("audio/") || mime.startsWith("video/")));
const participanteClave = (participante) => String(participante ?? "").toLowerCase();
const EXTENSIONES = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
  "audio/webm": "webm", "audio/webm;codecs=opus": "webm", "audio/mp4": "m4a", "audio/mp4;codecs=mp4a.40.2": "m4a",
  "video/webm": "webm", "video/webm;codecs=vp8,opus": "webm", "video/mp4": "mp4", "video/mp4;codecs=avc1.42e01e,mp4a.40.2": "mp4",
};
const ID_VALIDO = /^[a-f0-9]{24}$/;

class AlmacenArchivos {
  constructor(ftp = null, secreto = "") {
    this.ftp = ftp;
    this.secreto = secreto;
    this.base = "/NetSuite/Chat";
    this.archivos = new Map();
    this.total = 0;
    if (!ftp) {
      const barrido = setInterval(() => this._barrer(), 5 * 60 * 1000);
      barrido.unref?.();
    }
  }

  guardar({ buffer, nombre, mime }) {
    const mimeNormalizado = String(mime ?? "").toLowerCase();
    const meta = {
      id: crypto.randomBytes(12).toString("hex"),
      nombre: String(nombre || "archivo").replace(/[\r\n\0]/g, "_").slice(0, 120),
      mime: MIME_PERMITIDOS.has(mimeNormalizado) ? String(mime ?? "").trim() : "application/octet-stream",
      tamano: buffer.length,
    };

    if (this.ftp) return (async () => {
      await this.ftp.crearCarpeta("/", "NetSuite");
      await this.ftp.crearCarpeta("/NetSuite", "Chat");
      const extension = EXTENSIONES[mimeNormalizado] || "bin";
      const ruta = `${this.base}/${meta.id}.${extension}`;
      await this.ftp.subir(buffer, this.base, `${meta.id}.${extension}`);
      await this.ftp.subir(Buffer.from(JSON.stringify({ ...meta, ruta }), "utf8"), this.base, `${meta.id}.json`);
      return meta;
    })();

    this._barrer();
    if (this.total + buffer.length > MAX_TOTAL) throw new ValidacionError("El almacenamiento temporal del chat alcanzó su límite");
    const archivo = { ...meta, buffer, expira: Date.now() + TTL_MS, referencias: new Map() };
    this.archivos.set(meta.id, archivo);
    this.total += archivo.tamano;
    return this.meta(meta.id);
  }

  crearReferencia(id, participante, conversacion) {
    if (!ID_VALIDO.test(String(id))) throw new ValidacionError("Identificador de archivo no válido");
    if (!this.ftp) {
      const archivo = this.obtener(id);
      if (!archivo || !MIME_MEDIA.has(String(archivo.mime).toLowerCase())) throw new ValidacionError("El archivo multimedia ya no está disponible");
      const referencia = crypto.randomBytes(24).toString("hex");
      archivo.referencias.set(referencia, { participante: participanteClave(participante), conversacion: String(conversacion ?? "") });
      return referencia;
    }
    // Token firmado y autocontenido: sobrevive a reinicios e instancias serverless.
    const payload = Buffer.from(JSON.stringify({ id, p: participanteClave(participante), c: String(conversacion ?? ""), exp: Date.now() + 10 * 365 * 24 * 60 * 60 * 1000 })).toString("base64url");
    return `${payload}.${this._firmar(payload)}`;
  }

  autorizar(id, referencia) {
    if (!this.ftp) {
      const archivo = this.obtener(id);
      return Boolean(archivo && archivo.referencias.has(String(referencia ?? "")));
    }
    if (!referencia || typeof referencia !== "string") return false;
    const [payload, firma, extra] = referencia.split(".");
    if (!payload || !firma || extra || !this._firmaValida(payload, firma)) return false;
    try {
      const datos = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      return datos.id === String(id) && Number(datos.exp) > Date.now();
    } catch { return false; }
  }

  revocarReferencia(id, referencia) {
    if (!this.ftp) {
      const archivo = this.obtener(id);
      if (!archivo || !archivo.referencias.delete(String(referencia ?? ""))) return false;
      if (MIME_MEDIA.has(String(archivo.mime).toLowerCase()) && archivo.referencias.size === 0) this._quitar(id, archivo);
      return true;
    }
    // Eliminar una referencia de un mensaje no debe borrar el archivo compartido.
    return this.autorizar(id, referencia);
  }

  revocarParticipante(participante, conversacion) {
    if (this.ftp) return 0; // los adjuntos históricos no se invalidan al desconectarse
    const clave = participanteClave(participante);
    const filtrarConversacion = conversacion !== undefined;
    let revocadas = 0;
    for (const [id, archivo] of this.archivos) {
      if (archivo.expira < Date.now()) { this._quitar(id, archivo); continue; }
      for (const [token, referencia] of archivo.referencias) {
        if (referencia.participante !== clave) continue;
        if (filtrarConversacion && referencia.conversacion !== String(conversacion)) continue;
        archivo.referencias.delete(token); revocadas += 1;
      }
      if (MIME_MEDIA.has(String(archivo.mime).toLowerCase()) && archivo.referencias.size === 0) this._quitar(id, archivo);
    }
    return revocadas;
  }

  meta(id) {
    if (this.ftp) throw new Error("En almacenamiento FTP, usa obtener() para leer metadatos de forma asíncrona");
    const a = this.obtener(id);
    if (!a) throw new ValidacionError("El archivo adjunto ya no está disponible");
    return { id: a.id, nombre: a.nombre, mime: a.mime, tamano: a.tamano };
  }

  obtener(id) {
    if (!ID_VALIDO.test(String(id))) return null;
    if (!this.ftp) {
      const a = this.archivos.get(String(id));
      if (!a) return null;
      if (a.expira < Date.now()) { this._quitar(a.id, a); return null; }
      return a;
    }
    return (async () => {
      try {
        const buffer = await this.ftp.leerBuffer(`${this.base}/${id}.json`, 16 * 1024);
        const meta = JSON.parse(buffer.toString("utf8"));
        if (meta.id !== id || typeof meta.ruta !== "string" || !MIME_PERMITIDOS.has(String(meta.mime).toLowerCase()) || !Number.isSafeInteger(meta.tamano)) return null;
        return meta;
      } catch (error) {
        if (error.codigo && error.codigo < 500) return null;
        if (/550|not found|no such file/i.test(error.message)) return null;
        throw error;
      }
    })();
  }

  _firmar(payload) { return crypto.createHmac("sha256", this.secreto).update(payload).digest("base64url"); }
  _firmaValida(payload, firma) {
    const esperada = this._firmar(payload);
    const a = Buffer.from(firma); const b = Buffer.from(esperada);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  _quitar(id, a) { if (!this.archivos.delete(id)) return; this.total -= a.tamano; }
  _barrer() { const ahora = Date.now(); for (const [id, a] of this.archivos) if (a.expira < ahora) this._quitar(id, a); }
}

module.exports = AlmacenArchivos;
