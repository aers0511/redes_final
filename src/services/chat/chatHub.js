// chatHub.js - el "centro" del chat: sabe quien esta conectado y reparte los mensajes.
// No le importa si el usuario llego por WebSocket o por TCP, solo usa canal.enviar().
const crypto = require("crypto");
const MensajeDTO = require("../../dto/mensaje.dto");
const AlmacenArchivos = require("./almacenArchivos");
const LogService = require("../logs/logService");
const { ValidacionError } = require("../../domain/excepciones");

// tiempo que se espera antes de sacar a alguien de sus grupos: así recargar la página
// (que corta y vuelve a abrir el WebSocket) no te expulsa de ellos
const GRACIA_GRUPOS_MS = 8000;
const TIMBRE_MS = 45 * 1000; // una llamada sin contestar se corta sola
const MAX_SENAL = 20 * 1024; // tamaño maximo de un SDP / candidato ICE

const clave = (nombre) => String(nombre ?? "").toLowerCase();

class ChatHub {
  constructor(logs = new LogService(), archivos = new AlmacenArchivos()) {
    this.logs = logs;
    this.archivos = archivos;
    this.conectados = new Map(); // nombre en minusculas -> { nombre, canal }
    this.grupos = new Map();     // id -> { id, nombre, creador, miembros: [nombres] }
    this.saliendo = new Map();   // nombre en minusculas -> temporizador para quitarlo de sus grupos
    this.bloqueos = new Map();   // quien bloquea (minusculas) -> Map(bloqueado minusculas -> nombre)
    this.llamadas = new Map();   // id -> { id, a, b, medio, estado, idLog, timbre }
    this.recibos = new Map();    // mensajeId -> { origen, conversacion, esperados, leidos, estadoLectura }
    this.recibosPorConversacion = new Map(); // conversacion -> IDs ordenados para acotar la memoria
    logs.resolverUsuario = (ip) => this.usuarioDeIp(ip);
  }

  entrar(nombre, canal, avatar = null) {
    const k = clave(nombre);
    if (this.conectados.has(k)) {
      throw new ValidacionError(`El nombre "${nombre}" ya está en uso`);
    }
    const reanudada = this.saliendo.has(k); // volvio a tiempo (recarga): conserva sus chats
    clearTimeout(this.saliendo.get(k));
    this.saliendo.delete(k);
    this.conectados.set(k, { nombre, canal, avatar });
    this._difundir(MensajeDTO.sistema(`${nombre} entró al chat`));
    this._difundir(MensajeDTO.usuarios(this.usuarios()));
    if (avatar) this._difundir(MensajeDTO.perfil(nombre, avatar)); // los demas ven tu foto
    this._enviar(canal, MensajeDTO.listaPerfiles(this.perfiles())); // y tu ves las de los demas
    return reanudada;
  }

  salir(nombre) {
    const k = clave(nombre);
    if (!this.conectados.delete(k)) return;
    this._colgarTodas(nombre);
    this._difundir(MensajeDTO.sistema(`${nombre} salió del chat`));
    this._difundir(MensajeDTO.usuarios(this.usuarios()));

    const temporizador = setTimeout(() => {
      this.saliendo.delete(k);
      this._quitarLectorDeRecibos(nombre);
      this.archivos.revocarParticipante(nombre);
      this._quitarDeGrupos(nombre);
      this._olvidarBloqueos(nombre);
      this._difundir(MensajeDTO.salio(nombre)); // todos borran su chat privado con esa persona
    }, GRACIA_GRUPOS_MS);
    temporizador.unref?.();
    this.saliendo.set(k, temporizador);
  }

  // saca a un usuario desconectado de todos sus grupos; el grupo sin miembros se elimina
  _quitarDeGrupos(nombre) {
    if (this.conectados.has(clave(nombre))) return;
    for (const grupo of this.gruposDe(nombre)) {
      this.archivos.revocarParticipante(nombre, `g:${grupo.id}`);
      grupo.miembros = grupo.miembros.filter((m) => clave(m) !== clave(nombre));
      if (grupo.miembros.length === 0) { this.grupos.delete(grupo.id); continue; }
      this._difundirGrupo(grupo, MensajeDTO.sistema(`${nombre} salió del grupo (se desconectó)`, grupo.id));
      this._enviarGrupos(grupo.miembros);
    }
  }

  // ---- mensajes ----
  publico(origen, texto, adjunto = null, sticker = "") {
    const destinatarios = [...this.conectados.values()]
      .filter(({ nombre }) => clave(nombre) !== clave(origen) && !this._hayBloqueo(origen, nombre))
      .map(({ nombre }) => nombre);
    const dto = this._registrarRecibo(new MensajeDTO({ tipo: "publico", origen, texto, adjunto, sticker }), "publico", destinatarios);
    this._difundir(dto, origen);
  }

  privado(origen, destino, texto, adjunto = null, sticker = "") {
    const receptor = this.conectados.get(clave(destino));
    if (!receptor) throw new ValidacionError(`${destino} no está conectado`);
    this._validarContacto(origen, receptor.nombre);

    const destinatarios = clave(receptor.nombre) === clave(origen) ? [] : [receptor.nombre];
    const dto = this._registrarRecibo(
      new MensajeDTO({ tipo: "privado", origen, destino: receptor.nombre, texto, adjunto, sticker }),
      `u:${[clave(origen), clave(receptor.nombre)].sort().join(":")}`,
      destinatarios,
    );
    this._enviar(receptor.canal, dto, receptor.nombre);
    if (clave(receptor.nombre) !== clave(origen)) {
      // el que lo manda tambien ve su mensaje
      const remitente = this.conectados.get(clave(origen));
      this._enviar(remitente.canal, dto, remitente.nombre);
    }
  }

  // "X esta escribiendo..." no genera errores: si algo no cuadra simplemente no se manda
  escribiendo(origen, datos) {
    try {
      if (datos.ambito === "privado") {
        const receptor = this.conectados.get(clave(datos.destino));
        if (receptor && !this._hayBloqueo(origen, receptor.nombre)) {
          this._enviar(receptor.canal, new MensajeDTO({ tipo: "escribiendo", origen, destino: receptor.nombre, texto: "privado" }));
        }
      } else if (datos.ambito === "grupo") {
        const grupo = this._grupoDe(origen, datos.grupo);
        this._difundirGrupo(grupo, new MensajeDTO({ tipo: "escribiendo", origen, grupo: grupo.id, texto: "grupo" }), origen, true);
      } else {
        this._difundir(new MensajeDTO({ tipo: "escribiendo", origen, texto: "publico" }), origen, true);
      }
    } catch { /* ignorar */ }
  }

  despedir(origen) {
    this._difundir(new MensajeDTO({ tipo: "adios", origen }), origen, true);
  }

  // ---- perfiles (foto de perfil) ----
  perfiles() {
    return Object.fromEntries([...this.conectados.values()].filter((c) => c.avatar).map((c) => [c.nombre, c.avatar]));
  }

  actualizarPerfil(nombre, avatar) {
    const conectado = this.conectados.get(clave(nombre));
    if (!conectado) return;
    conectado.avatar = avatar;
    this._difundir(MensajeDTO.perfil(conectado.nombre, avatar));
  }

  // ---- grupos ----
  crearGrupo(creador, nombre, invitados) {
    const titulo = String(nombre ?? "").trim();
    if (titulo.length < 2 || titulo.length > 30) throw new ValidacionError("El nombre del grupo debe tener de 2 a 30 caracteres");

    const miembros = [creador];
    for (const invitado of Array.isArray(invitados) ? invitados : []) {
      const conectado = this.conectados.get(clave(invitado));
      if (!conectado) throw new ValidacionError(`${invitado} no está conectado`);
      if (this._hayBloqueo(creador, conectado.nombre)) throw new ValidacionError(`No puedes añadir a ${conectado.nombre}`);
      if (!miembros.some((m) => clave(m) === clave(conectado.nombre))) miembros.push(conectado.nombre);
    }
    if (miembros.length < 2) throw new ValidacionError("Elige al menos a una persona para el grupo");
    if (miembros.length > 30) throw new ValidacionError("Un grupo admite hasta 30 personas");

    const grupo = { id: crypto.randomUUID().slice(0, 8), nombre: titulo, creador, miembros };
    this.grupos.set(grupo.id, grupo);
    this._enviarGrupos(miembros);
    this._difundirGrupo(grupo, MensajeDTO.sistema(`${creador} creó el grupo "${titulo}"`, grupo.id));
  }

  mensajeGrupo(origen, id, texto, adjunto = null, sticker = "") {
    const grupo = this._grupoDe(origen, id);
    const destinatarios = grupo.miembros
      .filter((miembro) => clave(miembro) !== clave(origen) &&
        this.conectados.has(clave(miembro)) && !this._hayBloqueo(origen, miembro));
    const dto = this._registrarRecibo(
      new MensajeDTO({ tipo: "grupo", origen, grupo: id, texto, adjunto, sticker }),
      `g:${id}`,
      destinatarios,
    );
    this._difundirGrupo(grupo, dto, origen);
  }

  salirGrupo(nombre, id) {
    const grupo = this._grupoDe(nombre, id);
    this._quitarLectorDeRecibos(nombre, `g:${id}`);
    this.archivos.revocarParticipante(nombre, `g:${id}`);
    grupo.miembros = grupo.miembros.filter((m) => clave(m) !== clave(nombre));
    if (grupo.miembros.length === 0) this.grupos.delete(id);
    else this._difundirGrupo(grupo, MensajeDTO.sistema(`${nombre} salió del grupo`, id));
    this._enviarGrupos([nombre, ...grupo.miembros]);
  }

  gruposDe(nombre) {
    return [...this.grupos.values()].filter((g) => g.miembros.some((m) => clave(m) === clave(nombre)));
  }

  enviarGruposA(nombre) {
    this._enviarGrupos([nombre]);
  }

  marcarLeidos(nombre, mensajeIds) {
    if (!Array.isArray(mensajeIds) || mensajeIds.length > 200 ||
        mensajeIds.some((id) => typeof id !== "string" || !id || id.length > 100)) {
      throw new ValidacionError("La lista de mensajes leídos no es válida (máximo 200)");
    }

    const lector = clave(nombre);
    const unicos = [...new Set(mensajeIds)];
    for (const mensajeId of unicos) {
      const recibo = this.recibos.get(mensajeId);
      if (recibo && !recibo.esperados.has(lector)) {
        throw new ValidacionError("No puedes marcar este mensaje como leído");
      }
    }

    for (const mensajeId of unicos) {
      const recibo = this.recibos.get(mensajeId);
      if (!recibo || recibo.leidos.has(lector)) continue;
      recibo.leidos.add(lector);
      this._actualizarEstadoLectura(recibo);
    }
  }

  enviarEstadosLecturaA(nombre) {
    const emisor = this.conectados.get(clave(nombre));
    if (!emisor) return;
    for (const recibo of this.recibos.values()) {
      if (clave(recibo.origen) !== clave(nombre)) continue;
      this._enviar(emisor.canal, new MensajeDTO({
        tipo: "estado_lectura",
        mensajeId: recibo.mensajeId,
        estadoLectura: recibo.estadoLectura,
      }));
    }
  }

  _registrarRecibo(dto, conversacion, destinatarios) {
    const mensajeId = crypto.randomUUID();
    dto.mensajeId = mensajeId;
    dto.estadoLectura = "pendiente";
    const recibo = {
      mensajeId,
      origen: dto.origen,
      conversacion,
      esperados: new Set(destinatarios.map(clave)),
      leidos: new Set(),
      estadoLectura: "pendiente",
      tipo: dto.tipo,
      destino: dto.destino,
      grupo: dto.grupo,
      participantes: new Set([clave(dto.origen), ...destinatarios.map(clave)]), // quienes pueden reaccionar
      reacciones: new Map(), // quien (minusculas) -> { nombre, emoji }
    };
    this.recibos.set(mensajeId, recibo);
    if (!this.recibosPorConversacion.has(conversacion)) this.recibosPorConversacion.set(conversacion, []);
    const ids = this.recibosPorConversacion.get(conversacion);
    ids.push(mensajeId);
    while (ids.length > 200) this.recibos.delete(ids.shift());
    return dto;
  }

  _quitarLectorDeRecibos(nombre, conversacion = null) {
    const lector = clave(nombre);
    for (const recibo of this.recibos.values()) {
      if (conversacion && recibo.conversacion !== conversacion) continue;
      if (!recibo.esperados.delete(lector)) continue;
      this._actualizarEstadoLectura(recibo);
    }
  }

  _actualizarEstadoLectura(recibo) {
    if (recibo.estadoLectura === "leido" || recibo.esperados.size === 0) return;
    if (![...recibo.esperados].every((lector) => recibo.leidos.has(lector))) return;
    recibo.estadoLectura = "leido";
    const emisor = this.conectados.get(clave(recibo.origen));
    if (!emisor) return;
    this._enviar(emisor.canal, new MensajeDTO({
      tipo: "estado_lectura",
      mensajeId: recibo.mensajeId,
      estadoLectura: recibo.estadoLectura,
    }));
  }

  // ---- reacciones con emoji (una por persona y mensaje; emoji vacio = quitarla) ----
  reaccionar(nombre, mensajeId, emoji) {
    const recibo = this.recibos.get(mensajeId);
    if (!recibo) throw new ValidacionError("El mensaje ya no está disponible para reaccionar");
    const quien = clave(nombre);
    if (!recibo.participantes.has(quien)) throw new ValidacionError("No puedes reaccionar a este mensaje");
    if (emoji) recibo.reacciones.set(quien, { nombre, emoji }); else recibo.reacciones.delete(quien);

    const dto = this._dtoReaccion(nombre, mensajeId, emoji);
    if (recibo.tipo === "grupo") {
      const grupo = this.grupos.get(String(recibo.grupo));
      if (grupo) this._difundirGrupo(grupo, dto, nombre);
    } else if (recibo.tipo === "privado") {
      for (const destinatario of new Set([recibo.origen, recibo.destino].map(clave))) {
        const conectado = this.conectados.get(destinatario);
        if (conectado && (destinatario === quien || !this._hayBloqueo(nombre, conectado.nombre))) this._enviar(conectado.canal, dto, conectado.nombre);
      }
    } else {
      this._difundir(dto, nombre);
    }
  }

  // al (re)conectarse, la persona recibe las reacciones que ya tenian sus mensajes
  enviarReaccionesA(nombre) {
    const receptor = this.conectados.get(clave(nombre));
    if (!receptor) return;
    for (const recibo of this.recibos.values()) {
      if (!recibo.participantes.has(clave(nombre))) continue;
      for (const { nombre: quien, emoji } of recibo.reacciones.values()) {
        if (clave(quien) !== clave(nombre) && this._hayBloqueo(quien, nombre)) continue;
        this._enviar(receptor.canal, this._dtoReaccion(quien, recibo.mensajeId, emoji), receptor.nombre);
      }
    }
  }

  _dtoReaccion(origen, mensajeId, emoji) {
    return new MensajeDTO({ tipo: "reaccion", origen, mensajeId, texto: emoji });
  }

  // ---- bloqueos ----
  bloquear(quien, objetivo) {
    const conectado = this.conectados.get(clave(objetivo));
    if (!conectado) throw new ValidacionError(`${objetivo} no está conectado`);
    if (clave(conectado.nombre) === clave(quien)) throw new ValidacionError("No puedes bloquearte a ti mismo");
    if (!this.bloqueos.has(clave(quien))) this.bloqueos.set(clave(quien), new Map());
    this.bloqueos.get(clave(quien)).set(clave(conectado.nombre), conectado.nombre);
    this._colgarEntre(quien, conectado.nombre);
    this.enviarBloqueadosA(quien);
    return conectado.nombre;
  }

  desbloquear(quien, objetivo) {
    const mapa = this.bloqueos.get(clave(quien));
    const nombre = mapa?.get(clave(objetivo));
    if (!nombre) throw new ValidacionError("Esa persona no está bloqueada");
    mapa.delete(clave(objetivo));
    this.enviarBloqueadosA(quien);
    return nombre;
  }

  enviarBloqueadosA(nombre) {
    const conectado = this.conectados.get(clave(nombre));
    if (!conectado) return;
    const lista = [...(this.bloqueos.get(clave(nombre))?.values() ?? [])];
    this._enviar(conectado.canal, MensajeDTO.listaBloqueados(lista));
  }

  // si alguien se fue de verdad, deja de existir en las listas de bloqueo de todos
  _olvidarBloqueos(nombre) {
    if (this.conectados.has(clave(nombre))) return;
    this.bloqueos.delete(clave(nombre));
    for (const [duenio, mapa] of this.bloqueos) {
      if (mapa.delete(clave(nombre))) this.enviarBloqueadosA(duenio);
    }
  }

  _hayBloqueo(a, b) {
    return Boolean(this.bloqueos.get(clave(a))?.has(clave(b)) || this.bloqueos.get(clave(b))?.has(clave(a)));
  }

  _validarContacto(origen, destino) {
    if (this.bloqueos.get(clave(origen))?.has(clave(destino))) {
      throw new ValidacionError(`Bloqueaste a ${destino}. Desbloquéalo para escribirle.`);
    }
    if (this.bloqueos.get(clave(destino))?.has(clave(origen))) {
      throw new ValidacionError(`No puedes enviar mensajes a ${destino}`);
    }
  }

  // ---- llamadas (el servidor solo reparte la señalizacion WebRTC; el audio y video van directo entre navegadores) ----
  llamada(origen, datos) {
    if (datos.subtipo === "invitar") return this._invitar(origen, datos);

    const llamada = this.llamadas.get(String(datos.id));
    if (!llamada || ![llamada.a, llamada.b].some((n) => clave(n) === clave(origen))) {
      throw new ValidacionError("La llamada ya no existe");
    }
    const otro = clave(llamada.a) === clave(origen) ? llamada.b : llamada.a;

    switch (datos.subtipo) {
      case "aceptar":
        if (clave(origen) !== clave(llamada.b)) throw new ValidacionError("Solo quien recibe la llamada puede contestar");
        clearTimeout(llamada.timbre);
        llamada.estado = "en curso";
        this.logs.actualizar(llamada.idLog, { detalle: `Llamada de ${llamada.medio} ${llamada.a} ↔ ${llamada.b} · en curso` });
        return this._aLlamada(otro, llamada, "aceptar", origen);
      case "rechazar":
      case "colgar":
        return this._terminar(llamada, datos.subtipo, origen);
      case "senal": {
        const carga = datos.datos;
        if (!carga || typeof carga !== "object" || JSON.stringify(carga).length > MAX_SENAL) throw new ValidacionError("Señal de llamada inválida");
        return this._aLlamada(otro, llamada, "senal", origen, carga);
      }
      default:
        throw new ValidacionError("Acción de llamada desconocida");
    }
  }

  _invitar(origen, datos) {
    const medio = datos.medio === "video" ? "video" : "voz";
    const receptor = this.conectados.get(clave(datos.destino));
    if (!receptor) throw new ValidacionError(`${datos.destino} no está conectado`);
    if (clave(receptor.nombre) === clave(origen)) throw new ValidacionError("No puedes llamarte a ti mismo");
    if (this._hayBloqueo(origen, receptor.nombre)) throw new ValidacionError(`No puedes llamar a ${receptor.nombre}`);
    if (this._enLlamada(origen)) throw new ValidacionError("Ya estás en una llamada");
    if (this._enLlamada(receptor.nombre)) throw new ValidacionError(`${receptor.nombre} está en otra llamada`);

    const llamador = this.conectados.get(clave(origen));
    const llamada = {
      id: crypto.randomUUID().slice(0, 12),
      a: llamador.nombre,
      b: receptor.nombre,
      medio,
      estado: "sonando",
      idLog: this.logs.abrir({
        protocolo: "WebRTC",
        ip: llamador.canal.ip,
        usuario: llamador.nombre,
        detalle: `Llamada de ${medio} ${llamador.nombre} → ${receptor.nombre}`,
      }),
    };
    llamada.timbre = setTimeout(() => this._terminar(llamada, "perdida", null), TIMBRE_MS);
    llamada.timbre.unref?.();
    this.llamadas.set(llamada.id, llamada);

    this._aLlamada(llamador.nombre, llamada, "creada", receptor.nombre);
    this._aLlamada(receptor.nombre, llamada, "invitar", llamador.nombre);
  }

  _enLlamada(nombre) {
    return [...this.llamadas.values()].some((l) => clave(l.a) === clave(nombre) || clave(l.b) === clave(nombre));
  }

  _terminar(llamada, motivo, quien) {
    if (!this.llamadas.delete(llamada.id)) return;
    clearTimeout(llamada.timbre);
    this.logs.cerrar(llamada.idLog, {
      detalle: `Llamada de ${llamada.medio} ${llamada.a} ↔ ${llamada.b} · ${motivo}${quien ? ` (${quien})` : ""}`,
      nivel: motivo === "perdida" ? "warn" : "info",
    });
    for (const nombre of [llamada.a, llamada.b]) {
      if (quien && clave(nombre) === clave(quien)) continue; // quien cuelga no necesita aviso
      this._aLlamada(nombre, llamada, motivo, quien ?? "");
    }
  }

  _colgarTodas(nombre) {
    for (const l of [...this.llamadas.values()]) {
      if (clave(l.a) === clave(nombre) || clave(l.b) === clave(nombre)) this._terminar(l, "colgar", nombre);
    }
  }

  _colgarEntre(a, b) {
    for (const l of [...this.llamadas.values()]) {
      if ((clave(l.a) === clave(a) && clave(l.b) === clave(b)) || (clave(l.a) === clave(b) && clave(l.b) === clave(a))) {
        this._terminar(l, "colgar", a);
      }
    }
  }

  _aLlamada(nombre, llamada, subtipo, origen, datos = null) {
    const conectado = this.conectados.get(clave(nombre));
    if (conectado) {
      this._enviar(conectado.canal, new MensajeDTO({ tipo: "llamada", subtipo, id: llamada.id, medio: llamada.medio, origen, destino: llamada.b, datos }));
    }
  }

  // ---- utilidades ----
  usuarioDeIp(ip) {
    const nombres = [...this.conectados.values()].filter((c) => c.canal.ip === ip).map((c) => c.nombre);
    return nombres.length === 1 ? nombres[0] : "";
  }

  _grupoDe(nombre, id) {
    const grupo = this.grupos.get(String(id));
    if (!grupo || !grupo.miembros.some((m) => clave(m) === clave(nombre))) {
      throw new ValidacionError("No perteneces a ese grupo");
    }
    return grupo;
  }

  _enviarGrupos(nombres) {
    for (const nombre of nombres) {
      const conectado = this.conectados.get(clave(nombre));
      if (conectado) this._enviar(conectado.canal, MensajeDTO.listaGrupos(this.gruposDe(nombre)));
    }
  }

  // "origen" (opcional): quien lo manda; no le llega a quien tenga bloqueo con el.
  // "sinEco": no se lo manda de vuelta al que lo origino.
  _difundirGrupo(grupo, dto, origen = null, sinEco = false) {
    for (const miembro of grupo.miembros) {
      if (origen && sinEco && clave(miembro) === clave(origen)) continue;
      if (origen && clave(miembro) !== clave(origen) && this._hayBloqueo(origen, miembro)) continue;
      const conectado = this.conectados.get(clave(miembro));
      if (conectado) this._enviar(conectado.canal, dto, conectado.nombre);
    }
  }

  usuarios() {
    return [...this.conectados.values()].map((c) => c.nombre);
  }

  _difundir(dto, origen = null, sinEco = false) {
    for (const { nombre, canal } of this.conectados.values()) {
      if (origen && sinEco && clave(nombre) === clave(origen)) continue;
      if (origen && clave(nombre) !== clave(origen) && this._hayBloqueo(origen, nombre)) continue;
      this._enviar(canal, dto, nombre);
    }
  }

  _adjuntoPara(dto, destinatario) {
    if (!dto.adjunto || !destinatario) return dto;
    const archivo = dto.adjunto;
    if (!archivo?.id || (!archivo.mime?.startsWith("audio/") && !archivo.mime?.startsWith("video/"))) return dto;

    const conversacion = dto.tipo === "grupo"
      ? `g:${dto.grupo}`
      : dto.tipo === "privado"
        ? `u:${clave(destinatario) === clave(dto.origen) ? dto.destino : dto.origen}`
        : "";
    const referencia = this.archivos.crearReferencia(archivo.id, destinatario, conversacion);
    const { miniatura: miniaturaEntrada, formaOnda: formaOndaEntrada, ...datosBase } = archivo;
    const miniatura = archivo.mime.startsWith("video/") ? miniaturaEntrada : null;
    const formaOnda = archivo.mime.startsWith("audio/") ? formaOndaEntrada : null;
    const duracionMs = (archivo.mime.startsWith("audio/") || archivo.mime.startsWith("video/"))
      ? dto.adjunto.duracionMs
      : null;
    return {
      ...dto,
      adjunto: {
        ...datosBase,
        ...(miniatura ? { miniatura } : {}),
        ...(formaOnda ? { formaOnda } : {}),
        ...(Number.isInteger(duracionMs) ? { duracionMs } : {}),
        referencia,
      },
    };
  }

  // si un canal esta roto no debe tumbar a los demas
  _enviar(canal, dto, destinatario = null) {
    try {
      canal.enviar(this._adjuntoPara(dto, destinatario));
    } catch (error) {
      console.error("[chat] no se pudo enviar:", error.message);
    }
  }
}

module.exports = ChatHub;
