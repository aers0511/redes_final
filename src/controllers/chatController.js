// chatController.js - datos del chat para la API (quien esta conectado y archivos adjuntos)
const { ValidacionError } = require("../domain/excepciones");
const { nombreUtf8 } = require("./base");

class ChatController {
  constructor(hub) {
    this.hub = hub;
  }

  estado = async () => ({ usuarios: this.hub.usuarios() });

  subirArchivo = async (req) => {
    if (!req.file) throw new ValidacionError("No se recibió ningún archivo");
    return this.hub.archivos.guardar({ buffer: req.file.buffer, nombre: nombreUtf8(req.file.originalname), mime: req.file.mimetype });
  };

  descargarArchivo = async (req, res) => {
    const archivo = this.hub.archivos.obtener(req.params.id);
    if (!archivo) throw new ValidacionError("El archivo ya no está disponible");
    const multimedia = archivo.mime.startsWith("audio/") || archivo.mime.startsWith("video/");
    if (multimedia && !this.hub.archivos.autorizar(archivo.id, req.query.referencia)) {
      throw new ValidacionError("No tienes permiso para reproducir este archivo");
    }
    res.setHeader("Content-Type", archivo.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", multimedia ? "no-store" : "private, max-age=3600");
    if ((archivo.mime.startsWith("image/") || multimedia) && !req.query.descargar) res.setHeader("Content-Disposition", "inline");
    else res.attachment(archivo.nombre);

    // Los reproductores HTML5 solicitan fragmentos mediante HTTP Range para
    // cargar metadatos, buscar y reanudar la reproducción sin bajar todo el video.
    if (multimedia) {
      res.setHeader("Accept-Ranges", "bytes");
      const rango = req.headers?.range;
      if (rango) {
        const coincidencia = /^bytes=(\d*)-(\d*)$/.exec(rango);
        if (!coincidencia || (!coincidencia[1] && !coincidencia[2])) {
          res.statusCode = 416;
          res.setHeader("Content-Range", `bytes */${archivo.tamano}`);
          return res.end();
        }
        const inicio = coincidencia[1] ? Number(coincidencia[1]) : Math.max(0, archivo.tamano - Number(coincidencia[2]));
        const finSolicitado = coincidencia[2] && coincidencia[1] ? Number(coincidencia[2]) : archivo.tamano - 1;
        if (!Number.isSafeInteger(inicio) || !Number.isSafeInteger(finSolicitado) || inicio >= archivo.tamano || finSolicitado < inicio) {
          res.statusCode = 416;
          res.setHeader("Content-Range", `bytes */${archivo.tamano}`);
          return res.end();
        }
        const fin = Math.min(finSolicitado, archivo.tamano - 1);
        res.statusCode = 206;
        res.setHeader("Content-Range", `bytes ${inicio}-${fin}/${archivo.tamano}`);
        res.setHeader("Content-Length", String(fin - inicio + 1));
        return res.end(archivo.buffer.subarray(inicio, fin + 1));
      }
    }
    res.setHeader("Content-Length", String(archivo.tamano));
    res.end(archivo.buffer);
  };

  revocarReferencia = async (req) => {
    const revocada = this.hub.archivos.revocarReferencia(req.params.id, req.params.referencia);
    if (!revocada) throw new ValidacionError("La referencia multimedia ya no está disponible");
    return { revocada: true };
  };
}

module.exports = ChatController;
