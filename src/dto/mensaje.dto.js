// mensaje.dto.js - lo que viaja por el chat (solo guarda datos)
class MensajeDTO {
  constructor({ tipo, origen = "", destino = "", texto = "", usuarios = null, grupo = "", grupos = null }) {
    this.tipo = tipo; // publico, privado, grupo, sistema, usuarios, grupos, bienvenida, error
    this.origen = origen;
    this.destino = destino;
    this.texto = texto;
    this.usuarios = usuarios;
    this.grupo = grupo;   // id del grupo (mensajes de grupo)
    this.grupos = grupos; // lista de grupos del usuario
    this.hora = new Date().toTimeString().slice(0, 8);
  }

  static sistema(texto, grupo = "") { return new MensajeDTO({ tipo: "sistema", texto, grupo }); }
  static error(texto) { return new MensajeDTO({ tipo: "error", texto }); }
  static bienvenida(nombre) { return new MensajeDTO({ tipo: "bienvenida", origen: nombre }); }
  static usuarios(lista) { return new MensajeDTO({ tipo: "usuarios", usuarios: lista }); }
  static listaGrupos(lista) { return new MensajeDTO({ tipo: "grupos", grupos: lista }); }
}

module.exports = MensajeDTO;
