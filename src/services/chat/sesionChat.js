// sesionChat.js - maneja a UN usuario conectado (login, mensajes, salida).
// Es la misma logica para TCP y WebSocket; solo cambia el "canal" que recibe.
const MensajeDTO = require("../../dto/mensaje.dto");
const { validarNombre } = require("../../domain/usuario");
const { ValidacionError } = require("../../domain/excepciones");

const MAX_TEXTO = 500;

class SesionChat {
  constructor(hub, canal) {
    this.hub = hub;
    this.canal = canal; // objeto con enviar(dto)
    this.nombre = null;
  }

  recibir(datos) {
    try {
      if (!this.nombre) return this._login(datos);
      this._procesar(datos);
    } catch (error) {
      if (!(error instanceof ValidacionError)) console.error("[chat]", error);
      this.canal.enviar(MensajeDTO.error(error.message));
    }
  }

  cerrar() {
    if (this.nombre) this.hub.salir(this.nombre);
    this.nombre = null;
  }

  _login(datos) {
    const nombre = validarNombre(datos.nombre ?? datos.texto);
    this.hub.entrar(nombre, this.canal);
    this.nombre = nombre;
    this.canal.enviar(MensajeDTO.bienvenida(nombre));
  }

  _procesar(datos) {
    const texto = String(datos.texto ?? "").trim();
    if (!texto) return;
    if (texto.length > MAX_TEXTO) throw new ValidacionError(`Máximo ${MAX_TEXTO} caracteres`);

    if (datos.tipo === "privado") {
      this.hub.privado(this.nombre, String(datos.destino ?? ""), texto);
    } else {
      this.hub.publico(this.nombre, texto); // "publico" y "texto" (nc) llegan aqui
    }
  }
}

module.exports = SesionChat;
