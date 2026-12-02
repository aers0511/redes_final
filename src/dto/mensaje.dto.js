// mensaje.dto.js - lo que viaja por el chat (solo guarda datos)
class MensajeDTO {
  constructor({ tipo, origen = "", destino = "", texto = "", usuarios = null, grupo = "", grupos = null, reanudada = false }) {
    this.tipo = tipo; // publico, privado, grupo, sistema, usuarios, grupos, bienvenida, error
    this.origen = origen;
    this.destino = destino;
    this.texto = texto;
    this.usuarios = usuarios;
    this.grupo = grupo;   // id del grupo (mensajes de grupo)
    this.grupos = grupos; // lista de grupos del usuario
    this.reanudada = reanudada; // bienvenida: true si volvio a tiempo (recarga) y conserva sus chats
    this.hora = new Date().toTimeString().slice(0, 8);
  }

  static sistema(texto, grupo = "") { return new MensajeDTO({ tipo: "sistema", texto, grupo }); }
  static error(texto) { return new MensajeDTO({ tipo: "error", texto }); }
  static bienvenida(nombre, reanudada = false) { return new MensajeDTO({ tipo: "bienvenida", origen: nombre, reanudada }); }
  static salio(nombre) { return new MensajeDTO({ tipo: "salio", origen: nombre }); }
  static usuarios(lista) { return new MensajeDTO({ tipo: "usuarios", usuarios: lista }); }
  static listaGrupos(lista) { return new MensajeDTO({ tipo: "grupos", grupos: lista }); }
}

module.exports = MensajeDTO;
