// driveController.js - peticiones del Drive (FTP)
const { ValidacionError } = require("../domain/excepciones");
const { nombreUtf8 } = require("./base");
const path = require("path");

// solo se muestran en linea imagenes y texto plano (nunca HTML ni SVG, que podrian ejecutar scripts)
const TIPOS_VISTA = {
  png: ["image/png", 8], jpg: ["image/jpeg", 8], jpeg: ["image/jpeg", 8], gif: ["image/gif", 8], webp: ["image/webp", 8], bmp: ["image/bmp", 8], avif: ["image/avif", 8],
  txt: ["text/plain; charset=utf-8", 1], md: ["text/plain; charset=utf-8", 1], json: ["text/plain; charset=utf-8", 1], csv: ["text/plain; charset=utf-8", 1],
  log: ["text/plain; charset=utf-8", 1], xml: ["text/plain; charset=utf-8", 1], yml: ["text/plain; charset=utf-8", 1], yaml: ["text/plain; charset=utf-8", 1],
  js: ["text/plain; charset=utf-8", 1], css: ["text/plain; charset=utf-8", 1], html: ["text/plain; charset=utf-8", 1], py: ["text/plain; charset=utf-8", 1],
  java: ["text/plain; charset=utf-8", 1], sql: ["text/plain; charset=utf-8", 1], ini: ["text/plain; charset=utf-8", 1], env: ["text/plain; charset=utf-8", 1],
};

class DriveController {
  constructor(ftp) {
    this.ftp = ftp;
  }

  listar = async (req) => this.ftp.listar(req.query.ruta);

  subir = async (req) => {
    if (!req.file) throw new ValidacionError("No se recibió ningún archivo");
    await this.ftp.subir(req.file.buffer, req.body.ruta, nombreUtf8(req.file.originalname));
    return null;
  };

  descargar = async (req, res) => {
    const nombre = path.posix.basename(String(req.query.ruta ?? ""));
    if (!nombre) throw new ValidacionError("Falta la ruta del archivo");
    res.attachment(nombre); // pone el Content-Disposition para que el navegador lo descargue
    await this.ftp.descargar(req.query.ruta, res);
  };

  vista = async (req, res) => {
    const nombre = path.posix.basename(String(req.query.ruta ?? ""));
    const extension = path.posix.extname(nombre).slice(1).toLowerCase();
    const tipo = TIPOS_VISTA[extension];
    if (!nombre || !tipo) throw new ValidacionError("Este tipo de archivo no tiene vista previa");
    await this.ftp.vista(req.query.ruta, res, tipo[1] * 1024 * 1024, (tamano) => {
      res.setHeader("Content-Type", tipo[0]);
      res.setHeader("Content-Length", tamano);
      res.setHeader("Content-Disposition", "inline");
      res.setHeader("Content-Security-Policy", "sandbox"); // aunque abran el enlace directo, no ejecuta nada
      res.setHeader("Cache-Control", "private, max-age=300");
    });
  };

  carpeta = async (req) => {
    await this.ftp.crearCarpeta(req.body.ruta, req.body.nombre);
    return null;
  };

  renombrar = async (req) => {
    await this.ftp.renombrar(req.body.ruta, req.body.nombre);
    return null;
  };

  borrar = async (req) => {
    await this.ftp.borrar(req.body.ruta, Boolean(req.body.esCarpeta));
    return null;
  };
}

module.exports = DriveController;
