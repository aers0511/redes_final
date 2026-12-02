// mensaje.dto.js - lo que viaja por el chat (solo guarda datos)
class MensajeDTO {
  constructor({ tipo, origen = "", destino = "", texto = "", usuarios = null }) {
    this.tipo = tipo; // publico, privado, sistema, usuarios, bienvenida, error
    this.origen = origen;
    this.destino = destino;
    this.texto = texto;
    this.usuarios = usuarios;
    this.hora = new Date().toTimeString().slice(0, 8);
  }

  static sistema(texto) { return new MensajeDTO({ tipo: "sistema", texto }); }
  static error(texto) { return new MensajeDTO({ tipo: "error", texto }); }
  static bienvenida(nombre) { return new MensajeDTO({ tipo: "bienvenida", origen: nombre }); }
  static usuarios(lista) { return new MensajeDTO({ tipo: "usuarios", usuarios: lista }); }
}

module.exports = MensajeDTO;
