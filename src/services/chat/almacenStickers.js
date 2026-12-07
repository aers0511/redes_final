// Almacen permanente de stickers: compartidos por todos y sin caducidad.
// Con FTP se guardan en la carpeta /stickers del chat; sin FTP quedan en memoria.
const crypto = require("crypto");
const { ValidacionError } = require("../../domain/excepciones");

const MAX_BYTES = 1024 * 1024;
const CARPETA = "stickers";
const MIME = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const REFERENCIA = /^[a-f0-9]{24}\.(png|jpg|gif|webp)$/;

// el tipo real se saca de los primeros bytes, no de lo que diga el cliente
function extensionDe(b) {
  if (b.length > 12 && b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 6 && b.subarray(0, 4).toString("latin1") === "GIF8") return "gif";
  if (b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

class AlmacenStickers {
  constructor(ftp = null) {
    this.ftp = ftp;
    this.memoria = new Map(); // referencia -> buffer
    this.carpetaLista = false;
  }

  static esReferencia(ref) { return REFERENCIA.test(String(ref)); }
  static mimeDe(ref) { return MIME[String(ref).split(".").pop()]; }

  async guardar(buffer) {
    if (!buffer?.length || buffer.length > MAX_BYTES) throw new ValidacionError("El sticker debe pesar máximo 1 MB");
    const extension = extensionDe(buffer);
    if (!extension) throw new ValidacionError("El sticker debe ser una imagen PNG, JPG, GIF o WebP");
    // fecha al inicio: ordenar por nombre = ordenar por antiguedad
    const ref = `${Date.now().toString(16).padStart(12, "0")}${crypto.randomBytes(6).toString("hex")}.${extension}`;
    if (this.ftp) {
      if (!this.carpetaLista) { await this.ftp.crearCarpeta("/", CARPETA); this.carpetaLista = true; }
      await this.ftp.subir(buffer, `/${CARPETA}`, ref);
    } else {
      this.memoria.set(ref, buffer);
    }
    return { id: ref, mime: MIME[extension] };
  }

  async listar() {
    let nombres;
    if (this.ftp) {
      try { nombres = (await this.ftp.listar(`/${CARPETA}`)).filter((a) => !a.esCarpeta).map((a) => a.nombre); }
      catch { nombres = []; } // aun no existe la carpeta: no hay stickers
    } else {
      nombres = [...this.memoria.keys()];
    }
    return nombres.filter(AlmacenStickers.esReferencia).sort().reverse().slice(0, 300)
      .map((id) => ({ id, mime: AlmacenStickers.mimeDe(id) }));
  }

  // en memoria regresa el buffer; con FTP regresa la ruta para descargarla
  obtener(ref) {
    if (!AlmacenStickers.esReferencia(ref)) return null;
    if (this.ftp) return { ruta: `/${CARPETA}/${ref}` };
    const buffer = this.memoria.get(ref);
    return buffer ? { buffer } : null;
  }
}

module.exports = AlmacenStickers;
