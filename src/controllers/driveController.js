// driveController.js - peticiones del Drive (FTP)
const { ValidacionError } = require("../domain/excepciones");
const { nombreUtf8 } = require("./base");
const path = require("path");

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
