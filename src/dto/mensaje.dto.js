// mensaje.dto.js - lo que viaja por el chat (solo guarda datos)
class MensajeDTO {
  constructor({ tipo, origen = "", destino = "", texto = "", usuarios = null, grupo = "", grupos = null, reanudada = false, adjunto = null, bloqueados = null, subtipo = "", id = "", medio = "", datos = null, avatar = null, perfiles = null, mensajeId = "", estadoLectura = "", sticker = "" }) {
    // publico, privado, grupo, sistema, usuarios, grupos, bienvenida, error,
    // escribiendo, adios, bloqueados, llamada, perfil, perfiles
    this.tipo = tipo;
    this.origen = origen;
    this.destino = destino;
    this.texto = texto;
    this.usuarios = usuarios;
    this.grupo = grupo;   // id del grupo (mensajes de grupo)
    this.grupos = grupos; // lista de grupos del usuario
    this.reanudada = reanudada; // bienvenida: true si volvio a tiempo (recarga) y conserva sus chats
    this.adjunto = adjunto;       // { id, nombre, mime, tamano } si el mensaje trae un archivo
    this.bloqueados = bloqueados; // lista de personas que bloqueaste
    this.subtipo = subtipo;       // llamadas: invitar, aceptar, rechazar, colgar, senal...
    this.id = id;                 // llamadas: id de la llamada
    this.medio = medio;           // llamadas: voz | video
    this.datos = datos;           // llamadas: SDP / candidatos ICE
    this.avatar = avatar;         // perfil: avatar de "origen"
    this.perfiles = perfiles;     // perfiles: { nombre: avatar } de todos los conectados
    this.mensajeId = mensajeId;   // identificador estable para recibos de lectura
    this.estadoLectura = estadoLectura;
    this.sticker = sticker;       // referencia de un sticker compartido (si el mensaje es un sticker)
    this.hora = new Date().toTimeString().slice(0, 8);
  }

  static sistema(texto, grupo = "") { return new MensajeDTO({ tipo: "sistema", texto, grupo }); }
  static error(texto) { return new MensajeDTO({ tipo: "error", texto }); }
  static bienvenida(nombre, reanudada = false) { return new MensajeDTO({ tipo: "bienvenida", origen: nombre, reanudada }); }
  static salio(nombre) { return new MensajeDTO({ tipo: "salio", origen: nombre }); }
  static usuarios(lista) { return new MensajeDTO({ tipo: "usuarios", usuarios: lista }); }
  static perfil(nombre, avatar) { return new MensajeDTO({ tipo: "perfil", origen: nombre, avatar }); }
  static listaPerfiles(perfiles) { return new MensajeDTO({ tipo: "perfiles", perfiles }); }
  static listaBloqueados(lista) { return new MensajeDTO({ tipo: "bloqueados", bloqueados: lista }); }
  static listaGrupos(lista) { return new MensajeDTO({ tipo: "grupos", grupos: lista }); }
}

module.exports = MensajeDTO;
