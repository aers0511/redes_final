// sesionChat.js - maneja a UN usuario conectado (login, mensajes, salida).
// Es la misma logica para TCP y WebSocket; solo cambia el "canal" que recibe
// (el canal tambien trae ip, protocolo e idLog para el registro de logs).
const MensajeDTO = require("../../dto/mensaje.dto");
const { validarNombre } = require("../../domain/usuario");
const { validarAvatar } = require("../../domain/perfil");
const { ValidacionError } = require("../../domain/excepciones");

const MAX_TEXTO = 500;
const STICKER_VALIDO = /^[a-f0-9]{24}\.(png|jpg|gif|webp)$/;
const EMOJI_REACCION = /^(?=.*\p{Extended_Pictographic}).{1,12}$/u;
const MAX_MINIATURA_CHARS = 17 * 1024;
const NUMERO_BARRAS_ONDA = 48;
const MINIATURA_WEBP = /^data:image\/(?:webp|jpeg|png);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{4})$/;

class SesionChat {
  constructor(hub, canal) {
    this.hub = hub;
    this.canal = canal; // objeto con enviar(dto), ip, protocolo, idLog
    this.nombre = null;
  }

  recibir(datos) {
    try {
      if (!this.nombre) return this._login(datos);
      this._procesar(datos);
    } catch (error) {
      if (!(error instanceof ValidacionError)) console.error("[chat]", error);
      else this._log("Rechazado", error.message, "warn");
      this.canal.enviar(MensajeDTO.error(error.message));
    }
  }

  cerrar() {
    if (this.nombre) this.hub.salir(this.nombre);
    this.nombre = null;
  }

  _log(evento, detalle = "", nivel = "info") {
    this.hub.logs.registrar({ protocolo: this.canal.protocolo, evento, ip: this.canal.ip, usuario: this.nombre ?? "", detalle, nivel });
  }

  _login(datos) {
    const nombre = validarNombre(datos.nombre ?? datos.texto);
    const reanudada = this.hub.entrar(nombre, this.canal, this._avatarDeLogin(datos.avatar));
    this.nombre = nombre;
    if (this.canal.idLog) this.hub.logs.actualizar(this.canal.idLog, { usuario: nombre });
    this._log("Inicio de sesión de chat", reanudada ? "volvió a conectarse" : "nueva sesión");
    this.canal.enviar(MensajeDTO.bienvenida(nombre, reanudada));
    this.hub.enviarGruposA(nombre); // grupos a los que ya pertenecia (si se reconecta)
    this.hub.enviarBloqueadosA(nombre);
    this.hub.enviarEstadosLecturaA(nombre);
    this.hub.enviarReaccionesA(nombre);
  }

  // un avatar mal formado no debe impedir entrar: simplemente se ignora
  _avatarDeLogin(avatar) {
    try { return validarAvatar(avatar); } catch { return null; }
  }

  _procesar(datos) {
    switch (datos.tipo) {
      case "perfil":
        this.hub.actualizarPerfil(this.nombre, validarAvatar(datos.avatar));
        return this._log("Perfil actualizado", datos.avatar ? `avatar: ${datos.avatar.tipo}` : "sin avatar");
      case "grupo_crear":
        this.hub.crearGrupo(this.nombre, datos.nombre, datos.miembros);
        return this._log("Grupo creado", String(datos.nombre ?? "").slice(0, 30));
      case "grupo_salir":
        this.hub.salirGrupo(this.nombre, datos.grupo);
        return this._log("Salió de un grupo");
      case "escribiendo":
        return this.hub.escribiendo(this.nombre, datos); // no se registra: serian demasiados eventos
      case "marcar_leidos":
        if (!Array.isArray(datos.mensajes) || datos.mensajes.length > 200 ||
            datos.mensajes.some((id) => typeof id !== "string" || !id || id.length > 100)) {
          throw new ValidacionError("La lista de mensajes leídos no es válida (máximo 200)");
        }
        return this.hub.marcarLeidos(this.nombre, datos.mensajes);
      case "reaccion": {
        const emoji = String(datos.emoji ?? "");
        if (emoji && !EMOJI_REACCION.test(emoji)) throw new ValidacionError("Reacción no válida");
        return this.hub.reaccionar(this.nombre, String(datos.mensajeId ?? ""), emoji);
      }
      case "adios":
        this.hub.despedir(this.nombre);
        return this._log("Despedida", "se despidió del chat");
      case "bloquear":
        return this._log("Bloqueo", `bloqueó a ${this.hub.bloquear(this.nombre, datos.usuario)}`);
      case "desbloquear":
        return this._log("Desbloqueo", `desbloqueó a ${this.hub.desbloquear(this.nombre, datos.usuario)}`);
      case "llamada":
        return this.hub.llamada(this.nombre, datos);
    }

    let adjunto = null;
    if (datos.adjunto) {
      const candidato = datos.adjunto;
      const id = String(candidato.id ?? (typeof candidato === "string" ? candidato : ""));
      // Compatibilidad de las pruebas y del modo local anterior: en memoria se
      // puede completar la metadata; en FTP el cliente debe enviar la metadata devuelta al subir.
      const base = (!this.hub.archivos.ftp && id) ? this.hub.archivos.meta(id) : candidato;
      const mime = String(base.mime ?? "").toLowerCase();
      const nombre = String(base.nombre ?? "archivo").slice(0, 120);
      const tamano = Number(base.tamano);
      if (!/^[a-f0-9]{24}$/.test(id) || !nombre || !Number.isSafeInteger(tamano) || tamano < 0 || tamano > 8 * 1024 * 1024 ||
          !["image/png", "image/jpeg", "image/gif", "image/webp", "audio/webm", "audio/webm;codecs=opus", "audio/mp4", "audio/mp4;codecs=mp4a.40.2", "video/webm", "video/webm;codecs=vp8,opus", "video/mp4", "video/mp4;codecs=avc1.42e01e,mp4a.40.2", "application/octet-stream"].includes(mime)) {
        throw new ValidacionError("Los datos del archivo adjunto no son válidos");
      }
      adjunto = { id, nombre, mime, tamano, ...(candidato.miniatura !== undefined ? { miniatura: candidato.miniatura } : {}), ...(candidato.formaOnda !== undefined ? { formaOnda: candidato.formaOnda } : {}), ...(candidato.duracionMs !== undefined ? { duracionMs: candidato.duracionMs } : {}) };
    }
    if (datos.adjunto?.miniatura !== undefined) {
      const miniatura = datos.adjunto.miniatura;
      if (!adjunto.mime.startsWith("video/") || typeof miniatura !== "string" ||
          miniatura.length > MAX_MINIATURA_CHARS || !MINIATURA_WEBP.test(miniatura)) {
        throw new ValidacionError("La miniatura del video no es válida");
      }
      adjunto = { ...adjunto, miniatura };
    }
    if (datos.adjunto?.formaOnda !== undefined) {
      const formaOnda = datos.adjunto.formaOnda;
      if (!adjunto.mime.startsWith("audio/") || !Array.isArray(formaOnda) ||
          formaOnda.length !== NUMERO_BARRAS_ONDA ||
          formaOnda.some((altura) => !Number.isInteger(altura) || altura < 0 || altura > 100)) {
        throw new ValidacionError("La forma de onda de la nota de voz no es válida");
      }
      adjunto = { ...adjunto, formaOnda };
    }
    if (datos.adjunto?.duracionMs !== undefined) {
      const duracionMs = datos.adjunto.duracionMs;
      const maximo = adjunto.mime.startsWith("audio/") ? 300_000 : adjunto.mime.startsWith("video/") ? 30_000 : 0;
      if (!maximo || !Number.isInteger(duracionMs) || duracionMs < 1 || duracionMs > maximo) {
        throw new ValidacionError("La duración del adjunto no es válida");
      }
      adjunto = { ...adjunto, duracionMs };
    }
    const sticker = datos.sticker === undefined ? "" : String(datos.sticker);
    if (sticker && !STICKER_VALIDO.test(sticker)) throw new ValidacionError("Sticker no válido");
    const texto = String(datos.texto ?? "").trim();
    if (!texto && !adjunto && !sticker) return;
    if (texto.length > MAX_TEXTO) throw new ValidacionError(`Máximo ${MAX_TEXTO} caracteres`);
    const extra = adjunto ? ` · adjunto ${adjunto.nombre}` : sticker ? " · sticker" : "";

    if (datos.tipo === "grupo") {
      this.hub.mensajeGrupo(this.nombre, datos.grupo, texto, adjunto, sticker);
      this._log("Mensaje de grupo", `grupo ${datos.grupo}${extra}`);
    } else if (datos.tipo === "privado") {
      this.hub.privado(this.nombre, String(datos.destino ?? ""), texto, adjunto, sticker);
      this._log("Mensaje privado", `a ${datos.destino}${extra}`);
    } else {
      this.hub.publico(this.nombre, texto, adjunto, sticker); // "publico" y "texto" (nc) llegan aqui
      this._log("Mensaje público", extra.slice(3));
    }
  }
}

module.exports = SesionChat;
