// smtpService.js - enviar correo por SMTP con nodemailer
const nodemailer = require("nodemailer");
const { ValidacionError, ServicioError } = require("../../domain/excepciones");

class SmtpService {
  constructor({ usuario, password, smtp }) {
    this.usuario = usuario;
    this.transporte = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.puerto,
      secure: smtp.puerto === 465, // 465 = SSL directo, 587 = STARTTLS
      auth: { user: usuario, pass: password },
      connectionTimeout: 15000,
    });
  }

  async verificar() {
    try {
      await this.transporte.verify();
    } catch (error) {
      throw new ServicioError(`SMTP no responde: ${error.message}`);
    }
  }

  async enviar({ para, asunto, texto, adjuntos = [] }) {
    if (!para || !asunto) throw new ValidacionError("Falta el destinatario o el asunto");
    try {
      await this.transporte.sendMail({
        from: this.usuario,
        to: para,
        subject: asunto,
        text: texto,
        attachments: adjuntos.map((a) => ({ filename: a.nombre, content: a.contenido })),
      });
    } catch (error) {
      throw new ServicioError(`No se pudo enviar el correo: ${error.message}`);
    }
  }
}

module.exports = SmtpService;
