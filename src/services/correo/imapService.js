// imapService.js - leer correo por IMAP (el correo se queda en el servidor)
const { ImapFlow } = require("imapflow");
const { simpleParser } = require("mailparser");
const CorreoDTO = require("../../dto/correo.dto");
const { ErrorApp, ValidacionError, ServicioError } = require("../../domain/excepciones");

class ImapService {
  constructor({ usuario, password, imap }) {
    this.usuario = usuario;
    this.password = password;
    this.config = imap;
  }

  listar(limite = 20) {
    return this._usarBuzon(async (cliente) => {
      const total = cliente.mailbox.exists;
      if (total === 0) return [];

      const correos = [];
      // pedimos solo los ultimos "limite" mensajes (por numero de secuencia)
      const desde = Math.max(1, total - limite + 1);
      for await (const mensaje of cliente.fetch(`${desde}:*`, { uid: true, envelope: true })) {
        correos.push(CorreoDTO.desdeEnvelope(mensaje.uid, mensaje.envelope));
      }
      return correos.reverse(); // el mas nuevo primero
    });
  }

  leer(id) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid < 1) throw new ValidacionError("Id de correo inválido");

    return this._usarBuzon(async (cliente) => {
      const mensaje = await cliente.fetchOne(String(uid), { source: true }, { uid: true });
      if (!mensaje) throw new ValidacionError("No se encontró el correo");
      return CorreoDTO.desdeParseado(uid, await simpleParser(mensaje.source));
    });
  }

  eliminar(id) {
    const uid = Number(id);
    if (!Number.isInteger(uid) || uid < 1) throw new ValidacionError("Id de correo inválido");
    return this._usarBuzon(async (cliente) => {
      const borrado = await cliente.messageDelete(String(uid), { uid: true });
      if (!borrado) throw new ValidacionError("No se pudo eliminar el correo");
    });
  }

  async _usarBuzon(accion) {
    const cliente = new ImapFlow({
      host: this.config.host,
      port: this.config.puerto,
      secure: this.config.puerto === 993,
      auth: { user: this.usuario, pass: this.password },
      logger: false,
    });
    // sin este listener un error de red tumba todo el proceso
    cliente.on("error", () => {});

    try {
      await cliente.connect();
      const candado = await cliente.getMailboxLock("INBOX");
      try {
        return await accion(cliente);
      } finally {
        candado.release();
      }
    } catch (error) {
      if (error instanceof ErrorApp) throw error;
      throw new ServicioError(`Error con IMAP: ${error.message}`);
    } finally {
      await cliente.logout().catch(() => {});
    }
  }
}

module.exports = ImapService;
