// Controlador de adjuntos del chat. Los binarios y metadatos viven en el FTP compartido con Drive.
const { ValidacionError } = require("../domain/excepciones");
const { nombreUtf8 } = require("./base");
const AlmacenStickers = require("../services/chat/almacenStickers");

class ChatController {
  constructor(hub, ftp = null, stickers = new AlmacenStickers()) {
    this.hub = hub;
    this.ftp = ftp;
    this.stickers = stickers;
  }

  estado = async () => ({ usuarios: this.hub.usuarios() });

  subirArchivo = async (req) => {
    if (!req.file) throw new ValidacionError("No se recibió ningún archivo");
    return this.hub.archivos.guardar({ buffer: req.file.buffer, nombre: nombreUtf8(req.file.originalname), mime: req.file.mimetype });
  };

  descargarArchivo = async (req, res) => {
    const archivo = await this.hub.archivos.obtener(req.params.id);
    if (!archivo) throw new ValidacionError("El archivo adjunto ya no está disponible");
    const multimedia = archivo.mime.startsWith("audio/") || archivo.mime.startsWith("video/");
    if (multimedia && !this.hub.archivos.autorizar(archivo.id, req.query.referencia)) {
      throw new ValidacionError("No tienes permiso para reproducir este archivo");
    }

    res.setHeader("Content-Type", archivo.mime);
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", multimedia ? "private, max-age=300" : "private, max-age=3600");
    res.setHeader("Accept-Ranges", "bytes");
    if ((archivo.mime.startsWith("image/") || multimedia) && !req.query.descargar) res.setHeader("Content-Disposition", "inline");
    else res.attachment(archivo.nombre);

    if (archivo.buffer) {
      res.setHeader("Content-Length", archivo.buffer.length);
      return res.end(archivo.buffer);
    }
    if (!this.ftp || !archivo.ruta) throw new ValidacionError("No se pudo localizar el archivo en el almacenamiento");

    const rango = req.headers?.range;
    if (rango) {
      const coincidencia = /^bytes=(\d*)-(\d*)$/.exec(rango);
      if (!coincidencia || (!coincidencia[1] && !coincidencia[2])) {
        res.status(416).setHeader("Content-Range", `bytes */${archivo.tamano}`);
        return res.end();
      }
      let inicio = coincidencia[1] ? Number(coincidencia[1]) : Math.max(0, archivo.tamano - Number(coincidencia[2]));
      let fin = coincidencia[2] && coincidencia[1] ? Number(coincidencia[2]) : archivo.tamano - 1;
      if (!Number.isSafeInteger(inicio) || !Number.isSafeInteger(fin) || inicio < 0 || fin < inicio || inicio >= archivo.tamano) {
        res.status(416).setHeader("Content-Range", `bytes */${archivo.tamano}`);
        return res.end();
      }
      fin = Math.min(fin, archivo.tamano - 1);
      res.status(206);
      res.setHeader("Content-Range", `bytes ${inicio}-${fin}/${archivo.tamano}`);
      res.setHeader("Content-Length", fin - inicio + 1);
      // basic-ftp soporta reiniciar la descarga desde un offset. Se limita el rango
      // al tamaño solicitado usando un stream intermedio para no enviar bytes extra.
      const { Writable } = require("stream");
      let restantes = fin - inicio + 1;
      const salida = new Writable({
        write(chunk, encoding, callback) {
          const parte = chunk.length > restantes ? chunk.subarray(0, restantes) : chunk;
          restantes -= parte.length;
          if (parte.length) res.write(parte, callback); else callback();
          if (restantes <= 0) res.end();
        },
        final(callback) { if (!res.writableEnded) res.end(); callback(); },
        destroy(error, callback) { if (!res.writableEnded) res.destroy(error); callback(error); },
      });
      await this.ftp.descargar(archivo.ruta, salida, inicio);
      return;
    }

    res.setHeader("Content-Length", archivo.tamano);
    await this.ftp.descargar(archivo.ruta, res);
  };

  listarStickers = async () => ({ stickers: await this.stickers.listar() });

  subirSticker = async (req) => {
    if (!req.file) throw new ValidacionError("No se recibió ninguna imagen");
    return this.stickers.guardar(req.file.buffer);
  };

  verSticker = async (req, res) => {
    const sticker = this.stickers.obtener(req.params.id);
    if (!sticker) throw new ValidacionError("El sticker no existe");
    res.setHeader("Content-Type", AlmacenStickers.mimeDe(req.params.id));
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    if (sticker.buffer) { res.setHeader("Content-Length", sticker.buffer.length); return res.end(sticker.buffer); }
    await this.ftp.descargar(sticker.ruta, res);
  };

  revocarReferencia = async (req) => {
    const revocada = this.hub.archivos.revocarReferencia(req.params.id, req.params.referencia);
    if (!revocada) throw new ValidacionError("La referencia multimedia ya no está disponible");
    return { revocada: true };
  };
}

module.exports = ChatController;
