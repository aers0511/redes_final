// chat.js - cliente del chat por WebSocket (el servidor lo conecta con el hub TCP)
// Conversaciones: "" = chat general, "u:<nombre>" = privado, "g:<id>" = grupo.
// El nombre, el historial y la conversación abierta se guardan en localStorage
// para que el chat siga funcionando al recargar la página.
import { el, avisar, formatoTamano } from "./dom.js";
import { api, postFormulario } from "./api.js";
import { iniciarLlamadas, llamar, procesarLlamada, errorEnLlamada, enLlamada, colgar, cerrarLocal } from "./llamadas.js";
import { iniciarCamara, abrirCamara } from "./camara.js";
import { leer, guardar, borrar } from "./almacen.js";
import { crearAvatar } from "./avatar.js";
import { montarSelectorAvatar, perfilGuardado } from "./perfil-ui.js";
import { abrirPrefs } from "./preferencias.js";
import { crearGrabacion, calcularFormaOnda, crearFormaOnda, crearMiniaturaVideo, DURACION_MAXIMA_AUDIO_MS, DURACION_MAXIMA_VIDEO_MS } from "./notas-multimedia.mjs";
import { aplicarEstadoLectura, mensajesPorLeer } from "./recibos-chat.mjs";
import { iniciarStickers, urlSticker } from "./stickers.js";

const $ = (s) => document.querySelector(s);
const CLAVE_GUARDADO = "ns:chat";
const MAX_HISTORIAL = 200;
const MAX_REINTENTOS_NOMBRE = 6;
const MIMES_AUDIO = new Set(["audio/webm", "audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"]);
const MIMES_VIDEO = new Set(["video/webm", "video/webm;codecs=vp8,opus", "video/mp4;codecs=avc1.42e01e,mp4a.40.2", "video/mp4"]);

let ws = null;
let nombre = null;      // nombre ya aceptado por el servidor
let intento = null;     // nombre que se esta intentando usar
let destino = "";       // conversacion abierta
const historial = new Map(); // conversacion -> lista de entradas
const sinLeer = new Map();   // conversacion -> mensajes nuevos que no has visto
let usuarios = [];      // conectados ahora
let grupos = [];        // grupos a los que perteneces
let reconectando = false;
let bloqueados = [];    // personas que tienes bloqueadas
const perfiles = new Map(); // nombre -> avatar (foto de perfil) de los conectados
const escribiendoDe = new Map(); // conversacion -> Map(nombre -> temporizador)
let ultimoEscribiendo = 0;
let sonidoActivo = leer("ns:sonido", true) !== false;
const EMOJIS = ["😀", "😂", "🥹", "😍", "😎", "🤔", "😅", "😭", "😡", "🥳", "👍", "👎", "👏", "🙏", "💪", "🔥", "❤️", "💔", "✨", "🎉", "👋", "🙌", "👀", "✅", "❌", "⭐", "☕", "🍕", "🎶", "📎", "📞", "🚀"];
let reingresando = false; // true mientras intentamos volver a entrar tras una caida o recarga
let reintentos = 0;
let temporizadorGuardado = null;
let grabacion = null;
let grabacionEnCurso = false;
let cancelarAlIniciar = false;
let grabacionTipo = "";
let destinoGrabacion = "";
let archivoGrabacion = null;
let urlVistaPrevia = "";
let miniaturaVideo = "";
let formaOndaGrabacion = [];
let duracionGrabacion = 0;

/* ---------- arranque y persistencia ---------- */

export function iniciarChat() {
  $("#chat-entrada").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#chat-error").textContent = "";
    intento = $("#chat-nombre").value.trim();
    conectar();
  });
  $("#chat-form").addEventListener("submit", enviar);
  $("#chat-salir").addEventListener("click", () => salirDelChat());
  $("#chat-yo-movil")?.addEventListener("click", () => abrirPrefs("perfil"));
  $("#chat-borrar").addEventListener("click", borrarHistorial);
  document.addEventListener("visibilitychange", marcarChatVisible);
  $("#grupo-nuevo").addEventListener("click", abrirDialogoGrupo);
  $("#form-grupo").addEventListener("submit", crearGrupo);
  $("#grupo-salir").addEventListener("click", salirDeGrupo);
  addEventListener("pagehide", () => { guardarYa(); cancelarGrabacionActiva(); });

  // escribiendo, adjuntos, camara, emojis
  $("#chat-texto").addEventListener("input", avisarEscribiendo);
  $("#chat-adjuntar").addEventListener("click", () => { $("#chat-multimedia").open = false; $("#chat-archivo").click(); });
  $("#chat-archivo").addEventListener("change", (e) => { enviarArchivo(e.target.files[0]); e.target.value = ""; });
  $("#chat-camara").addEventListener("click", () => { $("#chat-multimedia").open = false; abrirCamara(enviarArchivo); });
  $("#chat-nota-voz").addEventListener("click", () => prepararGrabacion("audio"));
  $("#chat-nota-video").addEventListener("click", () => prepararGrabacion("video"));
  $("#chat-grabacion-iniciar").addEventListener("click", () => { void iniciarGrabacion(); });
  $("#chat-grabacion-detener").addEventListener("click", detenerGrabacionActiva);
  $("#chat-grabacion-enviar").addEventListener("click", () => { void enviarVistaPrevia(); });
  $("#chat-grabacion-repetir").addEventListener("click", repetirGrabacion);
  $("#chat-grabacion-cancelar").addEventListener("click", cancelarGrabacionActiva);
  $("#chat-emoji").addEventListener("click", () => { $("#chat-emojis").hidden = !$("#chat-emojis").hidden; });
  $("#chat-emojis").replaceChildren(...EMOJIS.map((e) => el("button", { type: "button", onclick: () => insertarEmoji(e) }, e)));
  iniciarStickers({ enviar: enviarSticker });
  // perfil (en Personalizar): cambiar de nombre
  document.addEventListener("renombrar", (e) => { void renombrar(e.detail.nombre); });
  // llamadas, bloqueos, sonido, despedida
  $("#llamar-voz").addEventListener("click", () => llamar(destino.slice(2), "voz"));
  $("#llamar-video").addEventListener("click", () => llamar(destino.slice(2), "video"));
  $("#chat-bloquear").addEventListener("click", alternarBloqueo);
  $("#chat-bloqueados").addEventListener("click", abrirBloqueados);
  $("#chat-sonido").addEventListener("click", () => { sonidoActivo = !sonidoActivo; guardar("ns:sonido", sonidoActivo); dibujarSonido(); });
  $("#chat-adios").addEventListener("click", despedirse);
  dibujarSonido();
  iniciarCamara();
  // foto de perfil: se elige al entrar y se puede cambiar tocando tu avatar
  const selectorEntrada = montarSelectorAvatar($("#entrada-avatar"), () => $("#chat-nombre").value.trim());
  $("#chat-nombre").addEventListener("input", selectorEntrada.repintar);
  document.addEventListener("perfil-cambio", (e) => alCambiarMiPerfil(e.detail.avatar));
  document.addEventListener("prefs", (e) => {
    if (e.detail.id === "chatSonido") { sonidoActivo = e.detail.valor; dibujarSonido(); }
  });
  iniciarLlamadas({ enviar: (datos) => ws?.send(JSON.stringify(datos)), avatar, alCambiar: dibujarCabecera });
}

// se llama cuando ya hay sesión web: si habia un chat guardado, vuelve a entrar solo
export function reanudarChat() {
  if (nombre || reingresando) return;
  const guardado = leer(CLAVE_GUARDADO);
  if (!guardado?.nombre) return;

  for (const [clave, lista] of Object.entries(guardado.historial ?? {})) historial.set(clave, lista);
  for (const [clave, n] of Object.entries(guardado.sinLeer ?? {})) sinLeer.set(clave, n);
  nombre = guardado.nombre;
  destino = guardado.destino ?? "";
  reingresando = true;
  reintentos = 0;
  intento = nombre;
  mostrarSala();
  mostrarAviso("Reconectando…");
  conectar();
}

export function olvidarChat() {
  clearTimeout(temporizadorGuardado);
  borrar(CLAVE_GUARDADO);
}

function referenciasDe(entradas) {
  const referencias = new Map();
  for (const entrada of entradas ?? []) {
    const adjunto = entrada.msg?.adjunto;
    if (!adjunto || (!MIMES_AUDIO.has(adjunto.mime) && !MIMES_VIDEO.has(adjunto.mime)) || !adjunto.referencia) continue;
    referencias.set(`${adjunto.id}:${adjunto.referencia}`, adjunto);
  }
  return [...referencias.values()];
}

async function revocarReferencias(entradas) {
  const referencias = referenciasDe(entradas);
  const resultados = await Promise.allSettled(referencias.map((adjunto) =>
    api(`/api/chat/archivo/${encodeURIComponent(adjunto.id)}/referencia/${encodeURIComponent(adjunto.referencia)}`, { method: "DELETE" })
  ));
  return resultados.filter((resultado) => resultado.status === "rejected").length;
}

export async function revocarMedios() {
  return revocarReferencias([...historial.values()].flat());
}

export function cancelarGrabacionActiva() {
  if (grabacionEnCurso) cancelarAlIniciar = true;
  grabacion?.cancelar();
  limpiarPanelGrabacion();
}

function guardarYa() {
  clearTimeout(temporizadorGuardado);
  if (!nombre) return;
  const recorte = {};
  for (const [clave, lista] of historial) recorte[clave] = lista.slice(-MAX_HISTORIAL);
  guardar(CLAVE_GUARDADO, { nombre, destino, historial: recorte, sinLeer: Object.fromEntries(sinLeer) });
}

function guardarPronto() {
  clearTimeout(temporizadorGuardado);
  temporizadorGuardado = setTimeout(guardarYa, 300);
}

/* ---------- conexion ---------- */

function conectar() {
  // Evitar conexiones duplicadas o iniciar sesión otra vez.
  if (
    ws &&
    (ws.readyState === WebSocket.CONNECTING ||
      ws.readyState === WebSocket.OPEN)
  ) {
    return;
  }

  const protocolo = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocolo}://${location.host}/api/ws`);
  ws = socket;

  socket.onopen = () => {
    socket.send(JSON.stringify(datosLogin()));
  };

  socket.onmessage = (evento) => {
    recibir(JSON.parse(evento.data));
  };

  socket.onclose = () => {
    if (socket !== ws || !nombre) return;
    if (grabacion || grabacionEnCurso) {
      cancelarGrabacionActiva();
      avisar("Se perdió la conexión. La grabación fue cancelada.", true);
    }
    cerrarLocal(); // sin chat no hay señalizacion: se corta la llamada
    reconectar();
  };
}

const datosLogin = () => ({ tipo: "login", nombre: intento, avatar: perfilGuardado() });

// cambiaste tu foto de perfil: se guarda aqui y se le avisa al servidor para que la vean los demas
function alCambiarMiPerfil(avatar) {
  if (!nombre) return;
  if (avatar) perfiles.set(nombre, avatar); else perfiles.delete(nombre);
  ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ tipo: "perfil", avatar }));
  dibujarYo();
  dibujarLateral();
}

// si se cae la conexion, intentamos volver a entrar con el mismo nombre
function reconectar() {
  if (reconectando) return;
  reconectando = true;
  mostrarAviso("Conexión perdida. Reconectando…");
  setTimeout(() => {
    reconectando = false;
    if (!nombre) return;
    reingresando = true;
    intento = nombre;
    conectar();
  }, 2500);
}

// al recargar, el servidor puede tardar unos segundos en liberar el nombre anterior
function falloReingreso() {
  reintentos += 1;
  if (reintentos > MAX_REINTENTOS_NOMBRE) {
    const anterior = nombre;
    reingresando = false;
    nombre = null;
    ws?.close();
    borrar(CLAVE_GUARDADO);
    $("#chat-sala").hidden = true;
    $("#chat-entrada").hidden = false;
    $("#chat-nombre").value = anterior;
    $("#chat-error").textContent = `No se pudo volver a entrar como "${anterior}". Elige un nombre.`;
    return;
  }
  ws?.close();
  reconectar();
}

function recibir(msg) {
  switch (msg.tipo) {
    case "bienvenida":
      reingresando = false;
      reintentos = 0;
      nombre = msg.origen;
      if (!msg.reanudada) borrarTodo(); // si estuvo desconectado más del tiempo de gracia, pierde sus chats
      mostrarSala();
      mostrarAviso(null);
      guardarPronto();
      break;
    case "usuarios":
      avisarCambiosPrivados(usuarios, msg.usuarios);
      usuarios = msg.usuarios;
      dibujarLateral();
      dibujarCabecera();
      break;
    case "salio":
      // alguien se fue de verdad: se borra el chat privado con esa persona
      if (msg.origen === nombre) break;
      historial.delete(`u:${msg.origen}`);
      sinLeer.delete(`u:${msg.origen}`);
      if (destino === `u:${msg.origen}`) abrirConversacion("", false);
      else dibujarLateral();
      guardarPronto();
      break;
    case "grupos":
      actualizarGrupos(msg.grupos ?? []);
      break;
    case "bloqueados":
      bloqueados = msg.bloqueados ?? [];
      dibujarLateral();
      dibujarCabecera();
      dibujarBloqueados();
      break;
    case "escribiendo":
      alEscribir(msg);
      break;
    case "adios":
      alDespedirse(msg.origen);
      break;
    case "perfiles":
      perfiles.clear();
      for (const [quien, avatar] of Object.entries(msg.perfiles ?? {})) perfiles.set(quien, avatar);
      dibujarYo();
      dibujarLateral();
      break;
    case "perfil":
      if (msg.avatar) perfiles.set(msg.origen, msg.avatar); else perfiles.delete(msg.origen);
      if (msg.origen === nombre) dibujarYo();
      dibujarLateral();
      break;
    case "llamada":
      procesarLlamada(msg);
      break;
    case "reaccion":
      alReaccionar(msg);
      break;
    case "estado_lectura":
      if (aplicarEstadoLectura(historial, msg.mensajeId, msg.estadoLectura, nombre)) {
        actualizarBurbuja(msg.mensajeId);
        guardarPronto();
      }
      break;
    case "error":
      errorEnLlamada();
      if (reingresando) falloReingreso();
      else if (nombre) avisar(msg.texto, true);
      else $("#chat-error").textContent = msg.texto;
      break;
    case "sistema":
      guardarEntrada(msg.grupo ? `g:${msg.grupo}` : "", { sistema: true, texto: msg.texto, hora: hora(msg) });
      break;
    default:
      if (msg.origen !== nombre) sonar();
      quitarEscribiendo(claveDe(msg), msg.origen);
      guardarEntrada(claveDe(msg), { msg: {
        tipo: msg.tipo,
        origen: msg.origen,
        destino: msg.destino,
        texto: msg.texto,
        grupo: msg.grupo,
        hora: hora(msg),
        adjunto: msg.adjunto,
        sticker: msg.sticker || undefined,
        mensajeId: msg.mensajeId,
        ...(msg.origen === nombre ? { estadoLectura: msg.estadoLectura } : {}),
      } });
  }
}

const hora = (msg) => (msg.hora || "").slice(0, 5);

function claveDe(msg) {
  if (msg.tipo === "grupo") return `g:${msg.grupo}`;
  if (msg.tipo === "privado") return `u:${msg.origen === nombre ? msg.destino : msg.origen}`;
  return "";
}

// en los chats privados abiertos avisa cuando el otro se va o vuelve
function avisarCambiosPrivados(antes, ahora) {
  if (!nombre || !antes.length) return;
  for (const u of antes) if (!ahora.includes(u) && historial.has(`u:${u}`)) guardarEntrada(`u:${u}`, { sistema: true, texto: `${u} se desconectó. No puede recibir mensajes.` });
  for (const u of ahora) if (!antes.includes(u) && u !== nombre && historial.has(`u:${u}`)) guardarEntrada(`u:${u}`, { sistema: true, texto: `${u} volvió a conectarse.` });
}

// un privado con alguien desconectado (o que bloqueaste) no deja escribir
const privadoBloqueado = () => destino.startsWith("u:") && (!usuarios.includes(destino.slice(2)) || bloqueados.includes(destino.slice(2)));

function enviar(evento) {
  evento.preventDefault();
  if (privadoBloqueado()) return;
  const campo = $("#chat-texto");
  const texto = campo.value.trim();
  if (!texto || !ws || ws.readyState !== WebSocket.OPEN) return;
  let datos = { tipo: "publico", texto };
  if (destino.startsWith("u:")) datos = { tipo: "privado", destino: destino.slice(2), texto };
  else if (destino.startsWith("g:")) datos = { tipo: "grupo", grupo: destino.slice(2), texto };
  ws.send(JSON.stringify(datos));
  campo.value = "";
  ultimoEscribiendo = 0;
}

/* ---------- escribiendo, adjuntos, emojis ---------- */

const datosDeDestino = (extra = {}) =>
  destino.startsWith("u:") ? { tipo: "privado", destino: destino.slice(2), ...extra }
  : destino.startsWith("g:") ? { tipo: "grupo", grupo: destino.slice(2), ...extra }
  : { tipo: "publico", ...extra };

// avisa a los demas que estas escribiendo (maximo una vez cada 2.5 s)
function avisarEscribiendo() {
  if (!$("#chat-texto").value || privadoBloqueado() || ws?.readyState !== WebSocket.OPEN) return;
  if (Date.now() - ultimoEscribiendo < 2500) return;
  ultimoEscribiendo = Date.now();
  const ambito = destino.startsWith("u:") ? "privado" : destino.startsWith("g:") ? "grupo" : "publico";
  ws.send(JSON.stringify({ tipo: "escribiendo", ambito, destino: destino.slice(2), grupo: destino.slice(2) }));
}

function alEscribir(msg) {
  const clave = msg.texto === "grupo" ? `g:${msg.grupo}` : msg.texto === "privado" ? `u:${msg.origen}` : "";
  if (!escribiendoDe.has(clave)) escribiendoDe.set(clave, new Map());
  const mapa = escribiendoDe.get(clave);
  clearTimeout(mapa.get(msg.origen));
  mapa.set(msg.origen, setTimeout(() => quitarEscribiendo(clave, msg.origen), 4000));
  pintarEscribiendo();
}

function quitarEscribiendo(clave, quien) {
  const mapa = escribiendoDe.get(clave);
  if (!mapa?.has(quien)) return;
  clearTimeout(mapa.get(quien));
  mapa.delete(quien);
  pintarEscribiendo();
}

function pintarEscribiendo() {
  const quienes = [...(escribiendoDe.get(destino)?.keys() ?? [])];
  const caja = $("#chat-escribiendo");
  caja.hidden = quienes.length === 0;
  if (!quienes.length) return;
  const texto = quienes.length === 1 ? `${quienes[0]} está escribiendo` : quienes.length === 2 ? `${quienes[0]} y ${quienes[1]} están escribiendo` : "Varias personas están escribiendo";
  caja.replaceChildren(el("span", { class: "puntos", "aria-hidden": "true" }, el("i"), el("i"), el("i")), texto);
}

function prepararGrabacion(tipo) {
  if (privadoBloqueado() || ws?.readyState !== WebSocket.OPEN) {
    avisar("Conéctate al chat para grabar una nota.", true);
    return;
  }
  cancelarGrabacionActiva();
  grabacionTipo = tipo;
  destinoGrabacion = destino;
  $("#chat-grabacion").hidden = false;
  $("#chat-grabacion-preview").hidden = true;
  $("#chat-grabacion-preview").replaceChildren();
  $("#chat-grabacion-iniciar").hidden = false;
  $("#chat-grabacion-detener").hidden = true;
  $("#chat-grabacion-enviar").hidden = true;
  $("#chat-grabacion-repetir").hidden = true;
  $("#chat-grabacion-cancelar").hidden = false;
  duracionGrabacion = 0;
  actualizarEstadoGrabacion("Lista para grabar", 0);
  $("#chat-multimedia").open = false;
}

async function iniciarGrabacion() {
  if (!grabacionTipo || archivoGrabacion || grabacion || grabacionEnCurso) return;
  if (destino !== destinoGrabacion || privadoBloqueado() || ws?.readyState !== WebSocket.OPEN) {
    avisar("La conversación cambió o no hay conexión; selecciona la nota nuevamente.", true);
    cancelarGrabacionActiva();
    return;
  }

  const id = ++idGrabacion;
  const destinoInicial = destinoGrabacion;
  grabacionEnCurso = true;
  cancelarAlIniciar = false;
  $("#chat-grabacion-iniciar").hidden = true;
  $("#chat-grabacion-detener").hidden = true;
  actualizarEstadoGrabacion("Solicitando permiso", 0);

  try {
    const controlador = await crearGrabacion(grabacionTipo, {
      onTiempo: (milisegundos) => {
        if (id === idGrabacion) {
          duracionGrabacion = milisegundos;
          actualizarEstadoGrabacion("Grabando", milisegundos);
        }
      },
      onCompleta: (blob, milisegundos) => {
        if (id !== idGrabacion) return;
        duracionGrabacion = milisegundos;
        actualizarEstadoGrabacion("Preparando vista previa", milisegundos);
        void prepararVistaPrevia(blob, id);
      },
      onError: (error) => {
        if (id !== idGrabacion) return;
        limpiarPanelGrabacion(id);
        avisar(error.message, true);
      },
    });

    if (id !== idGrabacion) {
      controlador.cancelar();
      return;
    }
    if (cancelarAlIniciar || destino !== destinoInicial) {
      controlador.cancelar();
      limpiarPanelGrabacion(id);
      return;
    }
    if (ws?.readyState !== WebSocket.OPEN) {
      controlador.cancelar();
      limpiarPanelGrabacion(id);
      avisar("Se perdió la conexión. La grabación fue cancelada.", true);
      return;
    }

    grabacion = controlador;
    grabacionEnCurso = false;
    $("#chat-grabacion-detener").hidden = false;
    actualizarEstadoGrabacion("Grabando", 0);
  } catch (error) {
    if (id !== idGrabacion) return;
    limpiarPanelGrabacion(id);
    avisar(error.message, true);
  }
}

let idGrabacion = 0;

function actualizarEstadoGrabacion(estado, milisegundos) {
  if (estado === "Lista para grabar") duracionGrabacion = 0;
  const segundos = Math.floor(milisegundos / 1000);
  const tiempo = `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`;
  const limite = grabacionTipo === "audio" ? DURACION_MAXIMA_AUDIO_MS : DURACION_MAXIMA_VIDEO_MS;
  const nombre = grabacionTipo === "audio" ? "Nota de voz" : "Nota de video";
  $("#chat-grabacion-tiempo").textContent = `${estado} · ${nombre} · ${tiempo} / ${Math.floor(limite / 1000)} s`;
}

function prepararVistaPrevia(blob, id) {
  if (grabacionTipo === "video") {
    miniaturaVideo = "";
    void crearMiniaturaVideo(blob).then((miniatura) => {
      if (id !== idGrabacion || !archivoGrabacion) return;
      miniaturaVideo = miniatura;
      const video = $("#chat-grabacion-preview").querySelector(".nota-video-media");
      if (video) video.poster = miniatura;
      const placeholder = $("#chat-grabacion-preview").querySelector(".nota-video-placeholder");
      if (placeholder) placeholder.hidden = true;
    }).catch((error) => {
      if (id !== idGrabacion || !archivoGrabacion) return;
      avisar(`${error.message} El video aún se puede enviar y reproducir.`, true);
    });
  } else {
    formaOndaGrabacion = calcularFormaOnda();
    void crearFormaOnda(blob).then((formaOnda) => {
      if (id !== idGrabacion || !archivoGrabacion) return;
      formaOndaGrabacion = formaOnda;
      const barras = $("#chat-grabacion-preview").querySelectorAll(".nota-voz-barra");
      if (barras.length === formaOnda.length) {
        formaOnda.forEach((altura, indice) => barras[indice].style.setProperty("--altura", `${altura}%`));
      }
    });
  }
  if (id !== idGrabacion) return;
  const extension = blob.type.includes("webm") ? "webm" : "mp4";
  const prefijo = grabacionTipo === "audio" ? "nota-de-voz" : "nota-de-video";
  archivoGrabacion = new File([blob], `${prefijo}-${Date.now()}.${extension}`, { type: blob.type });
  urlVistaPrevia = URL.createObjectURL(blob);
  grabacion = null;
  grabacionEnCurso = false;
  mostrarVistaPrevia(blob, id);
}

function mostrarVistaPrevia(blob, id) {
  if (id !== idGrabacion || destino !== destinoGrabacion) {
    cancelarGrabacionActiva();
    return;
  }
  const adjunto = { nombre: grabacionTipo === "audio" ? "Nota de voz" : "Nota de video", mime: blob.type, formaOnda: formaOndaGrabacion, miniatura: miniaturaVideo, duracionMs: duracionGrabacion };
  const reproductor = grabacionTipo === "audio"
    ? crearReproductorVoz(urlVistaPrevia, adjunto, nombre)
    : crearReproductorVideo(urlVistaPrevia, adjunto, nombre);
  $("#chat-grabacion-preview").replaceChildren(reproductor);
  $("#chat-grabacion-preview").hidden = false;
  $("#chat-grabacion-iniciar").hidden = true;
  $("#chat-grabacion-detener").hidden = true;
  $("#chat-grabacion-enviar").hidden = false;
  $("#chat-grabacion-repetir").hidden = false;
  const segundos = Math.floor(duracionGrabacion / 1000);
  const tiempo = `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`;
  const limite = grabacionTipo === "audio" ? DURACION_MAXIMA_AUDIO_MS : DURACION_MAXIMA_VIDEO_MS;
  const nombreNota = grabacionTipo === "audio" ? "Nota de voz" : "Nota de video";
  $("#chat-grabacion-tiempo").textContent = `Vista previa · ${nombreNota} · ${tiempo} / ${Math.floor(limite / 1000)} s`;
}

function repetirGrabacion() {
  liberarVistaPrevia();
  $("#chat-grabacion-preview").replaceChildren();
  $("#chat-grabacion-preview").hidden = true;
  archivoGrabacion = null;
  miniaturaVideo = "";
  formaOndaGrabacion = [];
  duracionGrabacion = 0;
  $("#chat-grabacion-iniciar").hidden = false;
  $("#chat-grabacion-detener").hidden = true;
  $("#chat-grabacion-enviar").hidden = true;
  $("#chat-grabacion-repetir").hidden = true;
  actualizarEstadoGrabacion("Lista para grabar", 0);
}

async function enviarVistaPrevia() {
  if (!archivoGrabacion || destino !== destinoGrabacion) {
    avisar("La conversación cambió; no se envió la nota.", true);
    cancelarGrabacionActiva();
    return;
  }
  const boton = $("#chat-grabacion-enviar");
  boton.disabled = true;
  $("#chat-grabacion-repetir").disabled = true;
  $("#chat-grabacion-cancelar").disabled = true;
  const datosAdjunto = grabacionTipo === "audio"
    ? { formaOnda: formaOndaGrabacion, duracionMs: duracionGrabacion }
    : { ...(miniaturaVideo ? { miniatura: miniaturaVideo } : {}), duracionMs: duracionGrabacion };
  const enviada = await enviarArchivo(archivoGrabacion, destinoGrabacion, datosAdjunto);
  boton.disabled = false;
  $("#chat-grabacion-repetir").disabled = false;
  $("#chat-grabacion-cancelar").disabled = false;
  if (enviada) cancelarGrabacionActiva();
}

function liberarVistaPrevia() {
  if (!urlVistaPrevia) return;
  URL.revokeObjectURL(urlVistaPrevia);
  urlVistaPrevia = "";
}

function limpiarPanelGrabacion(idEsperado) {
  if (idEsperado !== undefined && idEsperado !== idGrabacion) return;
  idGrabacion += 1;
  grabacion = null;
  grabacionEnCurso = false;
  cancelarAlIniciar = false;
  grabacionTipo = "";
  destinoGrabacion = "";
  archivoGrabacion = null;
  miniaturaVideo = "";
  formaOndaGrabacion = [];
  duracionGrabacion = 0;
  $("#chat-grabacion-enviar").disabled = false;
  $("#chat-grabacion-repetir").disabled = false;
  $("#chat-grabacion-cancelar").disabled = false;
  liberarVistaPrevia();
  $("#chat-grabacion-preview").replaceChildren();
  $("#chat-grabacion").hidden = true;
}

function detenerGrabacionActiva() {
  if (!grabacion) return;
  $("#chat-grabacion-detener").hidden = true;
  actualizarEstadoGrabacion("Preparando vista previa", duracionGrabacion);
  grabacion.detener();
}

async function enviarArchivo(archivo, destinoEsperado = destino, datosAdjunto = {}) {
  if (!archivo) return false;
  if (privadoBloqueado()) {
    avisar("No se puede enviar mientras esta conversación está desconectada o bloqueada.", true);
    return false;
  }
  if (ws?.readyState !== WebSocket.OPEN) {
    avisar("No hay conexión con el chat; el archivo no se envió.", true);
    return false;
  }
  if (destino !== destinoEsperado) {
    avisar("La conversación cambió; no se envió el archivo.", true);
    return false;
  }
  try {
    if (archivo.size > 8 * 1024 * 1024) {
      avisar("El archivo supera 8 MB", true);
      return false;
    }
    avisar(`Subiendo ${archivo.name}…`);
    const datos = new FormData();
    datos.append("archivo", archivo);
    const meta = await postFormulario("/api/chat/archivo", datos);
    if (destino !== destinoEsperado || ws?.readyState !== WebSocket.OPEN) {
      avisar("No se pudo enviar: la conversación cambió o se perdió la conexión.", true);
      return false;
    }
    const campo = $("#chat-texto");
    ws.send(JSON.stringify(datosDeDestino({
      texto: campo.value.trim(),
      adjunto: { id: meta.id, nombre: meta.nombre, mime: meta.mime, tamano: meta.tamano, ...datosAdjunto },
    })));
    campo.value = "";
    avisar("Archivo enviado");
    return true;
  } catch (error) {
    avisar(error.message, true);
    return false;
  }
}

async function enviarSticker(id) {
  if (privadoBloqueado() || ws?.readyState !== WebSocket.OPEN) {
    avisar("No se puede enviar mientras esta conversación está desconectada o bloqueada.", true);
    return;
  }
  ws.send(JSON.stringify(datosDeDestino({ sticker: id })));
}

/* ---------- reacciones con emoji ---------- */

const REACCIONES_RAPIDAS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

function buscarMensaje(mensajeId) {
  for (const [clave, lista] of historial) {
    const entrada = lista.find((item) => item.msg?.mensajeId === mensajeId);
    if (entrada) return { clave, entrada };
  }
  return null;
}

// msg.origen reacciona con msg.texto (vacio = quito su reaccion)
function alReaccionar(msg) {
  const encontrado = buscarMensaje(msg.mensajeId);
  if (!encontrado) return;
  const { clave, entrada } = encontrado;
  const reacciones = { ...(entrada.msg.reacciones ?? {}) };
  if (msg.texto) reacciones[msg.origen] = msg.texto; else delete reacciones[msg.origen];
  entrada.msg.reacciones = reacciones;
  if (clave === destino) {
    const nodo = [...$("#chat-mensajes").children].find((item) => item.dataset.mensajeId === msg.mensajeId);
    if (nodo) nodo.replaceWith(crearNodo(entrada));
  }
  guardarPronto();
}

function reaccionar(msg, emoji) {
  if (ws?.readyState !== WebSocket.OPEN) { avisar("No hay conexión con el chat.", true); return; }
  const actual = msg.reacciones?.[nombre];
  ws.send(JSON.stringify({ tipo: "reaccion", mensajeId: msg.mensajeId, emoji: actual === emoji ? "" : emoji }));
}

function crearReacciones(msg) {
  const grupos = new Map(); // emoji -> [nombres]
  for (const [quien, emoji] of Object.entries(msg.reacciones ?? {})) grupos.set(emoji, [...(grupos.get(emoji) ?? []), quien]);
  if (!grupos.size) return null;
  return el("div", { class: "reacciones" }, ...[...grupos].map(([emoji, quienes]) =>
    el("button", {
      type: "button",
      class: "reaccion" + (quienes.includes(nombre) ? " mia" : ""),
      title: quienes.join(", "),
      "aria-label": `${emoji} de ${quienes.join(", ")}`,
      onclick: () => reaccionar(msg, emoji),
    }, emoji, quienes.length > 1 ? el("small", {}, String(quienes.length)) : null)));
}

function crearBotonReaccionar(msg) {
  const boton = el("button", { type: "button", class: "reaccionar", title: "Reaccionar", "aria-label": "Reaccionar al mensaje", "aria-expanded": "false" }, "☺");
  boton.addEventListener("click", (evento) => {
    evento.stopPropagation();
    const burbuja = boton.closest(".burbuja");
    const abierto = burbuja.querySelector(":scope > .selector-reaccion");
    if (abierto) { abierto.remove(); boton.setAttribute("aria-expanded", "false"); return; }
    const elegir = (emoji) => { reaccionar(msg, emoji); };
    const todos = el("div", { class: "selector-reaccion-todos", hidden: true }, ...EMOJIS.map((e) => el("button", { type: "button", onclick: () => elegir(e) }, e)));
    const selector = el("div", { class: "selector-reaccion" },
      el("div", { class: "selector-reaccion-rapidas" },
        ...REACCIONES_RAPIDAS.map((e) => el("button", { type: "button", onclick: () => elegir(e) }, e)),
        el("button", { type: "button", "aria-label": "Más emojis", onclick: () => { todos.hidden = !todos.hidden; } }, "＋")),
      todos);
    burbuja.append(selector);
    boton.setAttribute("aria-expanded", "true");
  });
  return boton;
}

// renombrar = salir del chat y volver a entrar con el nombre nuevo (conserva la foto de perfil)
async function renombrar(nuevo) {
  nuevo = String(nuevo ?? "").trim();
  if (nuevo.length < 2 || nuevo === nombre) return;
  if (!confirm("Al cambiar de nombre se borra el historial guardado en este navegador. ¿Continuar?")) return;
  await salirDelChat(false);
  $("#chat-nombre").value = nuevo;
  document.querySelector("#dlg-prefs")?.close();
  $("#chat-entrada").requestSubmit();
}

function insertarEmoji(emoji) {
  const campo = $("#chat-texto");
  const ini = campo.selectionStart ?? campo.value.length;
  const fin = campo.selectionEnd ?? ini;
  campo.value = campo.value.slice(0, ini) + emoji + campo.value.slice(fin);
  campo.focus();
  campo.setSelectionRange(ini + emoji.length, ini + emoji.length);
}

/* ---------- bloqueos, despedida, sonido ---------- */

function alternarBloqueo() {
  if (!destino.startsWith("u:")) return;
  const quien = destino.slice(2);
  const bloqueado = bloqueados.includes(quien);
  if (!bloqueado && !confirm(`¿Bloquear a ${quien}? No te llegarán sus mensajes ni llamadas y no podrás escribirle.`)) return;
  ws?.send(JSON.stringify({ tipo: bloqueado ? "desbloquear" : "bloquear", usuario: quien }));
}

function abrirBloqueados() {
  dibujarBloqueados();
  $("#dlg-bloqueados").showModal();
}

function dibujarBloqueados() {
  const n = $("#chat-bloqueados-n");
  n.hidden = bloqueados.length === 0;
  n.textContent = bloqueados.length;
  $("#bloqueados-lista").replaceChildren(
    ...(bloqueados.length
      ? bloqueados.map((u) =>
          el("div", { class: "miembro" }, avatar(u), el("span", { class: "crece" }, u),
            el("button", { class: "texto", type: "button", onclick: () => ws?.send(JSON.stringify({ tipo: "desbloquear", usuario: u })) }, "Desbloquear"))
        )
      : [el("p", { class: "vacio" }, "No tienes a nadie bloqueado.")])
  );
}

function despedirse() {
  if (!confirm("¿Despedirte de todos y salir del chat? Se borrará el historial guardado en este navegador.")) return;
  ws?.send(JSON.stringify({ tipo: "adios" }));
  setTimeout(() => salirDelChat(false), 150); // deja que el mensaje salga antes de cerrar
}

// alguien se despidio: se anota en el general, en su chat privado y en los grupos donde estaba
function alDespedirse(quien) {
  const texto = `👋 ${quien} se despidió`;
  const claves = new Set([""]);
  if (historial.has(`u:${quien}`)) claves.add(`u:${quien}`);
  for (const g of grupos) if (g.miembros.includes(quien)) claves.add(`g:${g.id}`);
  for (const clave of claves) guardarEntrada(clave, { sistema: true, texto, hora: "" });
}

function dibujarSonido() {
  $("#chat-sonido").textContent = `Sonido: ${sonidoActivo ? "sí" : "no"}`;
}

function borrarTodo() {
  historial.clear();
  sinLeer.clear();
  destino = "";
  borrar(CLAVE_GUARDADO);
}

async function salirDelChat(confirmar = true) {
  if (confirmar && !confirm("¿Salir del chat? Se borrará el historial guardado en este navegador.")) return;
  cancelarGrabacionActiva();
  const socket = ws;
  ws = null;
  socket?.close();
  const referenciasFallidas = await revocarMedios();
  if (referenciasFallidas) avisar("Algunas notas no pudieron revocarse y podrían seguir disponibles hasta que caduquen.", true);
  colgar();
  nombre = null;
  olvidarChat();
  historial.clear();
  sinLeer.clear();
  grupos = [];
  usuarios = [];
  bloqueados = [];
  escribiendoDe.clear();
  destino = "";
  $("#chat-sala").hidden = true;
  $("#chat-entrada").hidden = false;
  $("#chat-nombre").value = "";
  $("#chat-nombre").focus();
}

async function borrarHistorial() {
  const clave = destino;
  const entradas = historial.get(clave);
  if (!entradas?.length) return;
  const conversacion = $("#chat-titulo").textContent;
  if (!confirm(`¿Borrar el historial de "${conversacion}" solo en este navegador?`)) return;
  const referenciasFallidas = await revocarReferencias(entradas);
  historial.delete(clave);
  sinLeer.delete(clave);
  if (destino === clave) abrirConversacion(clave, false);
  else guardarPronto();
  avisar(referenciasFallidas
    ? "Se borró el historial, pero algunas notas no pudieron revocarse y podrían seguir disponibles hasta que caduquen."
    : "Se borró el historial de este chat.", referenciasFallidas > 0);
}

/* ---------- grupos ---------- */

function abrirDialogoGrupo() {
  $("#grupo-error").textContent = "";
  const otros = usuarios.filter((u) => u !== nombre);
  $("#grupo-miembros").replaceChildren(
    ...(otros.length
      ? otros.map((u) =>
          el("label", { class: "miembro" },
            el("input", { type: "checkbox", name: "miembro", value: u }),
            avatar(u),
            el("span", {}, u)
          )
        )
      : [el("p", { class: "vacio" }, "No hay nadie más en línea todavía.")])
  );
  $("#dlg-grupo").showModal();
  $("#form-grupo").elements.nombre.focus();
}

function crearGrupo(evento) {
  evento.preventDefault();
  const formulario = evento.target;
  const miembros = [...formulario.querySelectorAll("input[name=miembro]:checked")].map((c) => c.value);
  if (!miembros.length) { $("#grupo-error").textContent = "Elige al menos a una persona."; return; }
  if (!ws || ws.readyState !== WebSocket.OPEN) { $("#grupo-error").textContent = "Sin conexión con el chat."; return; }
  ws.send(JSON.stringify({ tipo: "grupo_crear", nombre: formulario.elements.nombre.value, miembros }));
  $("#dlg-grupo").close();
  formulario.reset();
  esperandoGrupoNuevo = true;
}

let esperandoGrupoNuevo = false;

function actualizarGrupos(lista) {
  const conocidos = new Set(grupos.map((g) => g.id));
  const nuevo = lista.find((g) => !conocidos.has(g.id) && g.creador === nombre);
  grupos = lista;

  // limpiar el historial de grupos que ya no existen (salimos o el servidor se reinicio)
  const vigentes = new Set(lista.map((g) => `g:${g.id}`));
  for (const clave of [...historial.keys()]) if (clave.startsWith("g:") && !vigentes.has(clave)) { historial.delete(clave); sinLeer.delete(clave); }
  for (const clave of [...sinLeer.keys()]) if (clave.startsWith("g:") && !vigentes.has(clave)) sinLeer.delete(clave);

  if (esperandoGrupoNuevo && nuevo) { esperandoGrupoNuevo = false; abrirConversacion(`g:${nuevo.id}`); }
  else if (destino.startsWith("g:") && !vigentes.has(destino)) abrirConversacion("");
  else { dibujarLateral(); dibujarCabecera(); }
  guardarPronto();
}

function salirDeGrupo() {
  const grupo = grupoAbierto();
  if (!grupo || !confirm(`¿Salir del grupo "${grupo.nombre}"?`)) return;
  ws?.send(JSON.stringify({ tipo: "grupo_salir", grupo: grupo.id }));
}

const grupoAbierto = () => (destino.startsWith("g:") ? grupos.find((g) => `g:${g.id}` === destino) : null);

/* ---------- pantalla ---------- */

function mostrarSala() {
  $("#chat-entrada").hidden = true;
  $("#chat-sala").hidden = false;
  dibujarYo();
  abrirConversacion(destino, false);
}

// tu nombre y tu foto en la parte de arriba del lateral
function dibujarYo() {
  if (!nombre) return;
  $("#chat-yo").textContent = nombre;
  $("#chat-yo-movil")?.replaceChildren(avatar(nombre), el("span", {}, nombre));
  $("#chat-yo-avatar").replaceWith(avatarPropio());
}

// foto de perfil de alguien (si no tiene, se usa su inicial)
function avatar(texto, clase = "") {
  return crearAvatar(texto, clase.includes("grupo") ? null : perfiles.get(texto), clase);
}

function avatarPropio() {
  return Object.assign(avatar(nombre), { id: "chat-yo-avatar", title: "Cambiar mi foto de perfil", onclick: () => abrirPrefs("perfil") });
}

function dibujarLateral() {
  if (!nombre) return;
  const item = (clave, etiqueta, { icono, apagado } = {}) =>
    el("button", { type: "button", class: "conv" + (clave === destino ? " elegido" : "") + (apagado ? " apagado" : ""), onclick: () => abrirConversacion(clave) },
      icono ?? null,
      el("span", { class: "conv-nombre" }, etiqueta),
      sinLeer.get(clave) ? el("span", { class: "nuevos" }, sinLeer.get(clave)) : null
    );

  $("#chat-general").replaceChildren(item("", "Chat general", { icono: el("span", { class: "avatar general", "aria-hidden": "true" }, "#") }));

  $("#chat-grupos").replaceChildren(
    ...(grupos.length
      ? grupos.map((g) => item(`g:${g.id}`, g.nombre, { icono: avatar(g.nombre, "grupo") }))
      : [el("p", { class: "lateral-vacio" }, "Aún no tienes grupos")])
  );

  // gente conectada + gente con la que ya hay conversación aunque se haya desconectado
  const enLinea = usuarios.filter((u) => u !== nombre);
  const previos = [...historial.keys()].filter((k) => k.startsWith("u:")).map((k) => k.slice(2)).filter((u) => !enLinea.includes(u));
  $("#chat-usuarios").replaceChildren(
    ...(enLinea.length || previos.length
      ? [...enLinea.map((u) => item(`u:${u}`, bloqueados.includes(u) ? `${u} (bloqueado)` : u, { icono: avatar(u, "en-linea"), apagado: bloqueados.includes(u) })), ...previos.map((u) => item(`u:${u}`, `${u} (desconectado)`, { icono: avatar(u), apagado: true }))]
      : [el("p", { class: "lateral-vacio" }, "Nadie más en línea")])
  );
}

function dibujarCabecera() {
  const grupo = grupoAbierto();
  let titulo = "Chat general";
  let subtitulo = `${usuarios.length} ${usuarios.length === 1 ? "persona" : "personas"} en línea`;
  if (grupo) { titulo = grupo.nombre; subtitulo = grupo.miembros.join(", "); }
  else if (destino.startsWith("u:")) {
    const quien = destino.slice(2);
    titulo = quien;
    subtitulo = usuarios.includes(quien) ? "En línea · mensaje privado" : "Desconectado · mensaje privado";
  }
  $("#chat-titulo").textContent = titulo;
  $("#chat-subtitulo").textContent = subtitulo;
  $("#chat-borrar").disabled = !(historial.get(destino)?.length);
  $("#grupo-salir").hidden = !grupo;
  const privado = destino.startsWith("u:") ? destino.slice(2) : null;
  const enLineaPriv = privado && usuarios.includes(privado);
  const yoBloquee = privado && bloqueados.includes(privado);
  $("#chat-bloquear").hidden = !(privado && (enLineaPriv || yoBloquee));
  $("#chat-bloquear").textContent = yoBloquee ? "Desbloquear" : "Bloquear";
  const puedeLlamar = Boolean(enLineaPriv && !yoBloquee && ws?.readyState === WebSocket.OPEN && !enLlamada());
  $("#llamar-voz").hidden = !puedeLlamar;
  $("#llamar-video").hidden = !puedeLlamar;
  const bloqueado = privadoBloqueado();
  for (const id of ["#chat-texto", "#chat-adjuntar", "#chat-camara", "#chat-nota-voz", "#chat-nota-video", "#chat-emoji", "#chat-sticker", "#chat-form button[type=submit]"]) $(id).disabled = bloqueado;
  $("#chat-multimedia-trigger").setAttribute("aria-disabled", String(bloqueado));
  if (bloqueado) { $("#chat-texto").placeholder = yoBloquee ? `Bloqueaste a ${privado}` : `${privado} está desconectado`; pintarEscribiendo(); return; }
  pintarEscribiendo();
  $("#chat-texto").placeholder = grupo ? `Mensaje para ${grupo.nombre}` : destino.startsWith("u:") ? `Mensaje privado para ${destino.slice(2)}` : "Mensaje para todos";
}

function abrirConversacion(clave, enfocar = true) {
  if (clave !== destino) cancelarGrabacionActiva();
  destino = clave;
  sinLeer.delete(clave);
  dibujarLateral();
  dibujarCabecera();
  const caja = $("#chat-mensajes");
  caja.replaceChildren(...(historial.get(clave) ?? []).map(crearNodo));
  if (!caja.children.length) caja.append(el("p", { class: "vacio" }, "Aún no hay mensajes. ¡Escribe el primero!"));
  caja.scrollTop = caja.scrollHeight;
  if (enfocar) $("#chat-texto").focus();
  confirmarMensajesLeidos(clave);
  guardarPronto();
}

// guarda la entrada en su conversacion; solo se dibuja si esa conversacion esta abierta
function guardarEntrada(clave, entrada) {
  if (!historial.has(clave)) historial.set(clave, []);
  const lista = historial.get(clave);
  lista.push(entrada);
  if (lista.length > MAX_HISTORIAL) lista.shift();

  if (clave === destino) $("#chat-borrar").disabled = false;
  if (clave === destino) agregar(crearNodo(entrada));
  else if (!entrada.sistema) sinLeer.set(clave, (sinLeer.get(clave) ?? 0) + 1);
  if (clave === destino && entrada.msg) confirmarMensajesLeidos(clave);
  if (clave.startsWith("u:") || clave !== destino) dibujarLateral();
  guardarPronto();
}

function crearNodo(entrada) {
  if (entrada.sistema) return el("div", { class: "sistema" }, entrada.texto);
  const { msg } = entrada;
  const mio = msg.origen === nombre;
  const mostrarQuien = !mio && msg.tipo !== "privado";
  const estadoLectura = mio && ["pendiente", "leido"].includes(msg.estadoLectura)
    ? el("span", {
      class: `estado-lectura ${msg.estadoLectura}`,
      role: "img",
      "aria-label": msg.estadoLectura === "leido" ? "Leído por todos" : "Enviado, sin leer",
    })
    : null;
  const pie = msg.hora || estadoLectura
    ? el("div", { class: "burbuja-pie" },
      msg.hora ? el("div", { class: "hora" }, msg.hora) : null,
      estadoLectura)
    : null;
  const nodo = el("div", { class: `burbuja ${mio ? "mio" : ""} ${msg.tipo === "privado" ? "privado" : ""} ${msg.sticker ? "con-sticker" : ""}`.replace(/\s+/g, " ").trim() },
    mostrarQuien ? el("div", { class: "quien", style: `--tono:${tono(msg.origen)}` }, avatar(msg.origen), msg.origen) : null,
    msg.adjunto ? crearAdjunto(msg.adjunto, msg.origen) : null,
    msg.sticker ? crearSticker(msg.sticker) : null,
    msg.texto ? el("div", { class: "texto-msg" }, msg.texto) : null,
    pie,
    crearReacciones(msg),
    msg.mensajeId ? crearBotonReaccionar(msg) : null
  );
  if (msg.mensajeId) nodo.dataset.mensajeId = msg.mensajeId;
  return nodo;
}

const chatVisible = () => Boolean(nombre) &&
  document.visibilityState === "visible" &&
  !$("#vista-chat").hidden &&
  !$("#chat-sala").hidden;

function confirmarMensajesLeidos(conversacion) {
  if (!chatVisible() || ws?.readyState !== WebSocket.OPEN) return;
  const mensajes = mensajesPorLeer(historial.get(conversacion) ?? [], nombre);
  if (mensajes.length) ws.send(JSON.stringify({ tipo: "marcar_leidos", mensajes }));
}

export function marcarChatVisible() {
  if (chatVisible()) confirmarMensajesLeidos(destino);
}

function actualizarBurbuja(mensajeId) {
  const entrada = (historial.get(destino) ?? []).find((item) =>
    item.msg?.mensajeId === mensajeId && item.msg.origen === nombre
  );
  if (!entrada) return;
  const nodo = [...$("#chat-mensajes").children].find((item) => item.dataset.mensajeId === mensajeId);
  if (nodo) nodo.replaceWith(crearNodo(entrada));
}

function duracionLegible(milisegundos) {
  const segundos = Math.max(0, Math.floor(milisegundos / 1000));
  return `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`;
}

function mostrarAdjuntoNoDisponible(nombre) {
  return el("div", { class: "adjunto-caduco" }, `${nombre} (ya no está disponible)`);
}

function crearReproductorVoz(src, adjunto, quien) {
  const audio = el("audio", { src, preload: "metadata", hidden: true, "aria-hidden": "true" });
  const duracion = el("span", { class: "nota-voz-duracion" }, Number.isInteger(adjunto.duracionMs) ? duracionLegible(adjunto.duracionMs) : "00:00");
  const formaValida = Array.isArray(adjunto.formaOnda) && adjunto.formaOnda.length === 48 &&
    adjunto.formaOnda.every((altura) => Number.isInteger(altura) && altura >= 0 && altura <= 100);
  const forma = formaValida
    ? adjunto.formaOnda
    : Array(48).fill(35);
  const barras = forma.map((altura) => el("i", { class: "nota-voz-barra", style: `--altura:${altura}%` }));
  const onda = el("div", { class: "nota-voz-onda", "aria-hidden": "true" }, ...barras);
  const boton = el("button", { type: "button", class: "nota-voz-play", "aria-label": `Reproducir nota de voz de ${quien}` }, "▶");
  const reproductor = el("div", { class: "nota-voz" },
    avatar(quien, "nota-voz-avatar"),
    boton,
    el("div", { class: "nota-voz-cuerpo" }, onda, duracion),
    audio);

  const actualizarProgreso = () => {
    const progreso = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.currentTime / audio.duration : 0;
    barras.forEach((barra, indice) => barra.classList.toggle("reproducido", indice < progreso * barras.length));
  };
  const actualizarBoton = (reproduciendo) => {
    boton.textContent = reproduciendo ? "Ⅱ" : "▶";
    boton.setAttribute("aria-label", `${reproduciendo ? "Pausar" : "Reproducir"} nota de voz de ${quien}`);
  };
  boton.addEventListener("click", () => {
    if (audio.paused) {
      try {
        const reproduccion = audio.play();
        if (reproduccion?.catch) reproduccion.catch(() => avisar("No se pudo reproducir la nota de voz.", true));
      } catch {
        avisar("No se pudo reproducir la nota de voz.", true);
      }
    } else {
      audio.pause();
    }
  });
  audio.addEventListener("play", () => actualizarBoton(true));
  audio.addEventListener("pause", () => actualizarBoton(false));
  audio.addEventListener("ended", () => {
    actualizarBoton(false);
    actualizarProgreso();
  });
  audio.addEventListener("timeupdate", actualizarProgreso);
  audio.addEventListener("loadedmetadata", () => {
    if (!Number.isInteger(adjunto.duracionMs)) duracion.textContent = duracionLegible(audio.duration * 1000);
  });
  audio.addEventListener("error", () => reproductor.replaceWith(mostrarAdjuntoNoDisponible(adjunto.nombre)));
  return reproductor;
}

function crearReproductorVideo(src, adjunto, quien) {
  const video = el("video", {
    class: "nota-video-media",
    src,
    poster: adjunto.miniatura || null,
    playsinline: true,
    preload: "metadata",
  });
  const sinMiniatura = adjunto.miniatura
    ? null
    : el("span", { class: "nota-video-placeholder", "aria-hidden": "true" }, avatar(quien, "nota-video-avatar"));
  const boton = el("button", { type: "button", class: "nota-video-play", "aria-label": `Reproducir nota de video de ${quien}` }, "▶");
  const tiempo = el("span", { class: "nota-video-duracion" }, duracionLegible(adjunto.duracionMs));
  const reproductor = el("div", { class: "nota-video" }, video, sinMiniatura, boton, tiempo);

  boton.addEventListener("click", () => {
    video.controls = true;
    boton.hidden = true;
    if (sinMiniatura) sinMiniatura.hidden = true;
    try {
      const reproduccion = video.play();
      if (reproduccion?.catch) reproduccion.catch(() => {
        video.controls = false;
        reproductor.classList.remove("reproduciendo");
        boton.hidden = false;
        if (sinMiniatura) sinMiniatura.hidden = false;
        avisar("No se pudo reproducir la nota de video.", true);
      });
    } catch {
      video.controls = false;
      reproductor.classList.remove("reproduciendo");
      boton.hidden = false;
      if (sinMiniatura) sinMiniatura.hidden = false;
      avisar("No se pudo reproducir la nota de video.", true);
    }
  });
  video.addEventListener("play", () => reproductor.classList.add("reproduciendo"));
  video.addEventListener("ended", () => { boton.hidden = false; });
  video.addEventListener("error", () => reproductor.replaceWith(mostrarAdjuntoNoDisponible(adjunto.nombre)));
  return reproductor;
}

function crearAdjunto(a, quien) {
  const url = `/api/chat/archivo/${a.id}`;
  const mime = typeof a.mime === "string" ? a.mime.toLowerCase() : "";
  if (mime.startsWith("image/")) {
    const img = el("img", { class: "adjunto-img", src: url, alt: a.nombre, loading: "lazy" });
    img.addEventListener("error", () => img.replaceWith(el("div", { class: "adjunto-caduco" }, `${a.nombre} (ya no está disponible)`)));
    return el("a", { href: url, target: "_blank", rel: "noopener" }, img);
  }
  const esAudio = MIMES_AUDIO.has(mime);
  const esVideo = MIMES_VIDEO.has(mime);
  if (esAudio || esVideo) {
    if (!a.referencia) return el("div", { class: "adjunto-caduco" }, `${a.nombre} (ya no está disponible)`);
    const src = `${url}?referencia=${encodeURIComponent(a.referencia)}`;
    if (esAudio && Number.isInteger(a.duracionMs)) return crearReproductorVoz(src, a, quien);
    if (esVideo && Number.isInteger(a.duracionMs)) return crearReproductorVideo(src, a, quien);
    const reproductor = esAudio
      ? el("audio", { class: "adjunto-media", src, controls: true, preload: "metadata" })
      : el("video", { class: "adjunto-media adjunto-video", src, poster: a.miniatura || null, controls: true, playsinline: true, preload: "metadata" });
    reproductor.addEventListener("error", () => reproductor.replaceWith(el("div", { class: "adjunto-caduco" }, `${a.nombre} (ya no está disponible)`)));
    return reproductor;
  }
  return el("a", { class: "adjunto-archivo", href: `${url}?descargar=1`, download: a.nombre },
    el("span", { class: "adjunto-icono", "aria-hidden": "true" }, "📄"),
    el("span", { class: "adjunto-datos" }, el("strong", {}, a.nombre), el("small", {}, formatoTamano(a.tamano))));
}

function crearSticker(id) {
  const img = el("img", { class: "sticker-msg", src: urlSticker(id), alt: "Sticker", loading: "lazy" });
  img.addEventListener("error", () => img.replaceWith(el("div", { class: "adjunto-caduco" }, "Sticker no disponible")));
  return img;
}

function tono(texto) {
  let h = 0;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function agregar(nodo) {
  const caja = $("#chat-mensajes");
  caja.querySelector(":scope > .vacio")?.remove();
  const alFondo = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 80;
  caja.append(nodo);
  if (alFondo || nodo.classList.contains("mio")) caja.scrollTop = caja.scrollHeight;
}

function mostrarAviso(texto) {
  const aviso = $("#chat-aviso");
  aviso.hidden = !texto;
  aviso.textContent = texto ?? "";
}

// sonido corto de notificacion (generado con Web Audio, no necesita archivo)
let audio = null;
function sonar() {
  if (!sonidoActivo) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const volumen = audio.createGain();
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(1320, t + 0.09);
    volumen.gain.setValueAtTime(0.0001, t);
    volumen.gain.exponentialRampToValueAtTime(0.2, t + 0.01);
    volumen.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    osc.connect(volumen).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.26);
  } catch { /* sin audio disponible, no pasa nada */ }
}
