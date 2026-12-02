// chatHub.js - el "centro" del chat: sabe quien esta conectado y reparte los mensajes.
// No le importa si el usuario llego por WebSocket o por TCP, solo usa canal.enviar().
const MensajeDTO = require("../../dto/mensaje.dto");
const { ValidacionError } = require("../../domain/excepciones");

class ChatHub {
  constructor() {
    this.conectados = new Map(); // nombre en minusculas -> { nombre, canal }
  }

  entrar(nombre, canal) {
    const clave = nombre.toLowerCase();
    if (this.conectados.has(clave)) {
      throw new ValidacionError(`El nombre "${nombre}" ya está en uso`);
    }
    this.conectados.set(clave, { nombre, canal });
    this._difundir(MensajeDTO.sistema(`${nombre} entró al chat`));
    this._difundir(MensajeDTO.usuarios(this.usuarios()));
  }

  salir(nombre) {
    if (!this.conectados.delete(nombre.toLowerCase())) return;
    this._difundir(MensajeDTO.sistema(`${nombre} salió del chat`));
    this._difundir(MensajeDTO.usuarios(this.usuarios()));
  }

  publico(origen, texto) {
    this._difundir(new MensajeDTO({ tipo: "publico", origen, texto }));
  }

  privado(origen, destino, texto) {
    const receptor = this.conectados.get(destino.toLowerCase());
    if (!receptor) throw new ValidacionError(`${destino} no está conectado`);

    const dto = new MensajeDTO({ tipo: "privado", origen, destino: receptor.nombre, texto });
    this._enviar(receptor.canal, dto);
    if (receptor.nombre.toLowerCase() !== origen.toLowerCase()) {
      // el que lo manda tambien ve su mensaje
      this._enviar(this.conectados.get(origen.toLowerCase()).canal, dto);
    }
  }

  usuarios() {
    return [...this.conectados.values()].map((c) => c.nombre);
  }

  _difundir(dto) {
    for (const { canal } of this.conectados.values()) this._enviar(canal, dto);
  }

  // si un canal esta roto no debe tumbar a los demas
  _enviar(canal, dto) {
    try {
      canal.enviar(dto);
    } catch (error) {
      console.error("[chat] no se pudo enviar:", error.message);
    }
  }
}

module.exports = ChatHub;
