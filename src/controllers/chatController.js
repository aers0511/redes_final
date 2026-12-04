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
    res.setHeader("Content-Type", archivo.mime);
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("Cache-Control", "private, max-age=3600");
    if (archivo.mime.startsWith("image/") && !req.query.descargar) res.setHeader("Content-Disposition", "inline");
    else res.attachment(archivo.nombre);
    res.end(archivo.buffer);
  };
}

module.exports = ChatController;
