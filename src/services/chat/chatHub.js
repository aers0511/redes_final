// chatHub.js - el "centro" del chat: sabe quien esta conectado y reparte los mensajes.
// No le importa si el usuario llego por WebSocket o por TCP, solo usa canal.enviar().
const crypto = require("crypto");
const MensajeDTO = require("../../dto/mensaje.dto");
const { ValidacionError } = require("../../domain/excepciones");

class ChatHub {
  constructor() {
    this.conectados = new Map(); // nombre en minusculas -> { nombre, canal }
    this.grupos = new Map();     // id -> { id, nombre, creador, miembros: [nombres] }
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

  // ---- grupos ----
  crearGrupo(creador, nombre, invitados) {
    const titulo = String(nombre ?? "").trim();
    if (titulo.length < 2 || titulo.length > 30) throw new ValidacionError("El nombre del grupo debe tener de 2 a 30 caracteres");

    const miembros = [creador];
    for (const invitado of Array.isArray(invitados) ? invitados : []) {
      const conectado = this.conectados.get(String(invitado).toLowerCase());
      if (!conectado) throw new ValidacionError(`${invitado} no está conectado`);
      if (!miembros.some((m) => m.toLowerCase() === conectado.nombre.toLowerCase())) miembros.push(conectado.nombre);
    }
    if (miembros.length < 2) throw new ValidacionError("Elige al menos a una persona para el grupo");
    if (miembros.length > 30) throw new ValidacionError("Un grupo admite hasta 30 personas");

    const grupo = { id: crypto.randomUUID().slice(0, 8), nombre: titulo, creador, miembros };
    this.grupos.set(grupo.id, grupo);
    this._enviarGrupos(miembros);
    this._difundirGrupo(grupo, MensajeDTO.sistema(`${creador} creó el grupo "${titulo}"`, grupo.id));
  }

  mensajeGrupo(origen, id, texto) {
    const grupo = this._grupoDe(origen, id);
    this._difundirGrupo(grupo, new MensajeDTO({ tipo: "grupo", origen, grupo: id, texto }));
  }

  salirGrupo(nombre, id) {
    const grupo = this._grupoDe(nombre, id);
    grupo.miembros = grupo.miembros.filter((m) => m.toLowerCase() !== nombre.toLowerCase());
    if (grupo.miembros.length === 0) this.grupos.delete(id);
    else this._difundirGrupo(grupo, MensajeDTO.sistema(`${nombre} salió del grupo`, id));
    this._enviarGrupos([nombre, ...grupo.miembros]);
  }

  gruposDe(nombre) {
    const clave = nombre.toLowerCase();
    return [...this.grupos.values()].filter((g) => g.miembros.some((m) => m.toLowerCase() === clave));
  }

  enviarGruposA(nombre) {
    this._enviarGrupos([nombre]);
  }

  _grupoDe(nombre, id) {
    const grupo = this.grupos.get(String(id));
    if (!grupo || !grupo.miembros.some((m) => m.toLowerCase() === nombre.toLowerCase())) {
      throw new ValidacionError("No perteneces a ese grupo");
    }
    return grupo;
  }

  _enviarGrupos(nombres) {
    for (const nombre of nombres) {
      const conectado = this.conectados.get(nombre.toLowerCase());
      if (conectado) this._enviar(conectado.canal, MensajeDTO.listaGrupos(this.gruposDe(nombre)));
    }
  }

  _difundirGrupo(grupo, dto) {
    for (const miembro of grupo.miembros) {
      const conectado = this.conectados.get(miembro.toLowerCase());
      if (conectado) this._enviar(conectado.canal, dto);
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
