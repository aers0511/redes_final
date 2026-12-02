// correoController.js - recibe las peticiones de correo y llama al servicio correcto
const { ValidacionError } = require("../domain/excepciones");
const { nombreUtf8 } = require("./base");

class CorreoController {
  // lectores = { imap: ImapService, pop3: Pop3Service }; los dos tienen listar() y leer()
  constructor(smtp, lectores) {
    this.smtp = smtp;
    this.lectores = lectores;
  }

  enviar = async (req) => {
    const adjuntos = (req.files ?? []).map((f) => ({ nombre: nombreUtf8(f.originalname), contenido: f.buffer }));
    await this.smtp.enviar({ ...req.body, adjuntos });
    return null;
  };

  bandeja = async (req) => this._lector(req).listar(20);

  leer = async (req) => this._lector(req).leer(req.params.id);

  _lector(req) {
    const lector = this.lectores[req.query.protocolo || "imap"];
    if (!lector) throw new ValidacionError("Protocolo no válido (usa imap o pop3)");
    return lector;
  }
}

module.exports = CorreoController;
