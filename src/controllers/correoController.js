// correoController.js - recibe las peticiones de correo y llama al servicio correcto
const { ValidacionError } = require("../domain/excepciones");
const { nombreUtf8 } = require("./base");

class CorreoController {
  // lectores = { imap: ImapService, pop3: Pop3Service }; los dos tienen listar() y leer()
  constructor(smtp, lectores, config = {}) {
    this.smtp = smtp;
    this.lectores = lectores;
    this.config = config; // datos de la cuenta (nunca incluye la contraseña)
  }

  enviar = async (req) => {
    const adjuntos = (req.files ?? []).map((f) => ({ nombre: nombreUtf8(f.originalname), contenido: f.buffer }));
    await this.smtp.enviar({ ...req.body, adjuntos });
    return null;
  };

  bandeja = async (req) => {
    const limite = Math.min(100, Math.max(5, Number(req.query.limite) || 20));
    return this._lector(req).listar(limite);
  };

  cuenta = async () => ({
    usuario: this.config.usuario,
    smtp: this.config.smtp,
    imap: this.config.imap,
    pop3: { host: this.config.pop3?.host, puerto: this.config.pop3?.puerto },
  });

  // comprueba que el servidor responde con las credenciales configuradas
  probar = async (req) => {
    const servicio = String(req.query.servicio ?? "");
    const inicio = Date.now();
    if (servicio === "smtp") await this.smtp.verificar();
    else if (this.lectores[servicio]) await this.lectores[servicio].listar(1);
    else throw new ValidacionError("Servicio no válido (smtp, imap o pop3)");
    return { servicio, ms: Date.now() - inicio };
  };

  eliminar = async (req) => {
    if ((req.query.protocolo || "imap") !== "imap") throw new ValidacionError("Solo se pueden eliminar correos con IMAP");
    await this.lectores.imap.eliminar(req.params.id);
    return null;
  };

  leer = async (req) => this._lector(req).leer(req.params.id);

  _lector(req) {
    const lector = this.lectores[req.query.protocolo || "imap"];
    if (!lector) throw new ValidacionError("Protocolo no válido (usa imap o pop3)");
    return lector;
  }
}

module.exports = CorreoController;
