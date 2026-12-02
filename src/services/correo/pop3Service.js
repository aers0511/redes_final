// pop3Service.js - leer correo por POP3 (usa nuestro ClientePop3)
const { simpleParser } = require("mailparser");
const ClientePop3 = require("./clientePop3");
const CorreoDTO = require("../../dto/correo.dto");
const { ErrorApp, ValidacionError, ServicioError } = require("../../domain/excepciones");

class Pop3Service {
  constructor({ password, pop3 }) {
    this.password = password;
    this.config = pop3;
  }

  listar(limite = 20) {
    return this._sesion(async (cliente) => {
      const { estado } = await cliente.comando("STAT"); // "+OK <cantidad> <bytes>"
      const total = Number(estado.split(" ")[1]);

      const correos = [];
      for (let n = total; n > Math.max(0, total - limite); n--) {
        // TOP n 0 trae solo los encabezados, es mucho mas rapido que bajar todo
        const { cuerpo } = await cliente.comando(`TOP ${n} 0`, true);
        correos.push(CorreoDTO.desdeParseado(n, await simpleParser(cuerpo)));
      }
      return correos;
    });
  }

  leer(id) {
    const numero = Number(id);
    if (!Number.isInteger(numero) || numero < 1) throw new ValidacionError("Id de correo inválido");

    return this._sesion(async (cliente) => {
      const { cuerpo } = await cliente.comando(`RETR ${numero}`, true);
      return CorreoDTO.desdeParseado(numero, await simpleParser(cuerpo));
    });
  }

  async _sesion(accion) {
    const cliente = new ClientePop3(this.config);
    try {
      await cliente.conectar();
      await cliente.comando(`USER ${this.config.usuario}`);
      await cliente.comando(`PASS ${this.password}`);
      return await accion(cliente);
    } catch (error) {
      if (error instanceof ErrorApp) throw error;
      throw new ServicioError(`Error con POP3: ${error.message}`);
    } finally {
      cliente.cerrar();
    }
  }
}

module.exports = Pop3Service;
