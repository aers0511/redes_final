// clientePop3.js - cliente POP3 hecho a mano con sockets TLS.
// POP3 es un protocolo de texto: mandamos un comando y el servidor contesta
// "+OK ..." o "-ERR ...". Algunas respuestas (RETR, TOP) son de varias lineas y
// terminan con una linea que solo trae un punto.
const tls = require("tls");
const { ServicioError } = require("../../domain/excepciones");

const FIN_MULTILINEA = "\r\n.\r\n";

// el servidor duplica los puntos al inicio de linea (".." -> "."), aqui lo deshacemos
const quitarPuntos = (buffer) => Buffer.from(buffer.toString("latin1").replace(/^\.\./gm, "."), "latin1");

class ClientePop3 {
  constructor({ host, puerto }) {
    this.host = host;
    this.puerto = puerto;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.alRecibir = null;
    this.alFallar = null;
  }

  async conectar() {
    await new Promise((resolve, reject) => {
      this.socket = tls.connect({ host: this.host, port: this.puerto, servername: this.host }, resolve);
      this.socket.setTimeout(15000, () => this.socket.destroy(new Error("tiempo de espera agotado")));
      this.socket.on("data", (datos) => {
        this.buffer = Buffer.concat([this.buffer, datos]);
        if (this.alRecibir) this.alRecibir();
      });
      this.socket.on("error", (error) => {
        reject(error);
        if (this.alFallar) this.alFallar(error);
      });
      this.socket.on("close", () => this.alFallar && this.alFallar(new Error("conexión cerrada")));
    });
    await this._respuesta(false); // saludo del servidor
  }

  comando(linea, multilinea = false) {
    this.socket.write(linea + "\r\n");
    return this._respuesta(multilinea);
  }

  cerrar() {
    if (!this.socket) return;
    this.socket.write("QUIT\r\n");
    this.socket.end();
  }

  // espera hasta tener la respuesta completa en el buffer
  _respuesta(multilinea) {
    return new Promise((resolve, reject) => {
      const terminar = () => { this.alRecibir = null; this.alFallar = null; };

      const revisar = () => {
        const texto = this.buffer.toString("latin1"); // latin1 = 1 byte por caracter, los indices coinciden
        const finEstado = texto.indexOf("\r\n");
        if (finEstado === -1) return;

        const estado = texto.slice(0, finEstado);
        let consumido = finEstado + 2;
        let cuerpo = Buffer.alloc(0);

        if (estado.startsWith("+OK") && multilinea) {
          const fin = texto.indexOf(FIN_MULTILINEA, finEstado);
          if (fin === -1) return; // todavia no llega todo
          cuerpo = this.buffer.subarray(finEstado + 2, fin + 2);
          consumido = fin + FIN_MULTILINEA.length;
        }

        this.buffer = this.buffer.subarray(consumido);
        terminar();
        if (!estado.startsWith("+OK")) return reject(new ServicioError(`POP3: ${estado}`));
        resolve({ estado, cuerpo: quitarPuntos(cuerpo) });
      };

      this.alRecibir = revisar;
      this.alFallar = (error) => { terminar(); reject(error); };
      revisar(); // por si la respuesta ya estaba en el buffer
    });
  }
}

module.exports = ClientePop3;
