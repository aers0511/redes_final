
// llamadas.js - llamadas de voz y video con WebRTC.
// El servidor proporciona credenciales TURN temporales.
// El hub continúa encargándose únicamente de la señalización.

import { avisar } from "./dom.js";
import { api } from "./api.js";

const $ = (s) => document.querySelector(s);

let configuracionICE = null;
let venceConfiguracionICE = 0;

let enviar = () => {};
let llamada = null;
let entrante = null;
let timbre = null;
let avatarDe = null;
let alCambiar = () => {};

/* ---------- configuración ICE / TURN ---------- */

async function obtenerConfiguracionICE() {
  if (configuracionICE && Date.now() < venceConfiguracionICE - 60000) {
    return configuracionICE;
  }

  const turn = await api("/api/llamadas/turn-credentials");

  if (!turn?.urls || !turn?.username || !turn?.credential) {
    throw new Error("Credenciales TURN inválidas");
  }

  configuracionICE = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      {
        urls: turn.urls,
        username: turn.username,
        credential: turn.credential,
      },
    ],
  };

  venceConfiguracionICE = Date.now() + turn.ttl * 1000;

  return configuracionICE;
}

/* ---------- inicialización ---------- */

export function iniciarLlamadas({ enviar: fn, avatar, alCambiar: cb }) {
  enviar = fn;
  avatarDe = avatar;
  alCambiar = cb ?? (() => {});

  $("#llamada-colgar").addEventListener("click", colgar);
  $("#llamada-mic").addEventListener("click", () => alternar("audio", "#llamada-mic", "micrófono"));
  $("#llamada-cam").addEventListener("click", () => alternar("video", "#llamada-cam", "cámara"));
  $("#entrante-contestar").addEventListener("click", contestar);
  $("#entrante-rechazar").addEventListener("click", rechazar);
}

export const enLlamada = () => Boolean(llamada || entrante);

/* ---------- salientes ---------- */

export async function llamar(destino, medio) {
  if (enLlamada()) return avisar("Ya estás en una llamada", true);

  let local;

  try {
    local = await pedirMedios(medio);
  } catch (error) {
    return avisar(textoError(error), true);
  }

  llamada = {
    id: null,
    con: destino,
    medio,
    rol: "llama",
    local,
    pc: null,
    pendientes: [],
    cancelar: false,
  };

  abrirPantalla("Llamando…");
  alCambiar();

  enviar({
    tipo: "llamada",
    subtipo: "invitar",
    destino,
    medio,
  });
}

export function errorEnLlamada() {
  if (llamada && !llamada.id) cerrarLocal();
}

/* ---------- mensajes del servidor ---------- */

export async function procesarLlamada(msg) {
  try {
    switch (msg.subtipo) {
      case "creada":
        if (!llamada || llamada.cancelar) {
          enviar({ tipo: "llamada", subtipo: "colgar", id: msg.id });
        } else {
          llamada.id = msg.id;
        }
        break;

      case "invitar":
        if (enLlamada()) {
          return enviar({ tipo: "llamada", subtipo: "rechazar", id: msg.id });
        }

        entrante = {
          id: msg.id,
          de: msg.origen,
          medio: msg.medio,
        };

        mostrarEntrante();
        break;

      case "aceptar":
        if (llamada?.id === msg.id) await ofrecer();
        break;

      case "senal":
        if (llamada?.id === msg.id) await recibirSenal(msg.datos);
        break;

      case "rechazar":
        return terminarPorOtro(msg.id, `${msg.origen} rechazó la llamada`);

      case "colgar":
        return terminarPorOtro(msg.id, "La llamada terminó");

      case "perdida":
        return terminarPorOtro(
          msg.id,
          entrante?.id === msg.id
            ? `Llamada perdida de ${entrante.de}`
            : "Nadie contestó"
        );
    }
  } catch (error) {
    console.error("[llamada]", error);
    avisar(error.message || "Error en la llamada", true);
    colgar();
  }
}

function terminarPorOtro(id, texto) {
  if (entrante?.id === id) {
    limpiarEntrante();
    return avisar(texto);
  }

  if (llamada?.id === id) {
    cerrarLocal();
    avisar(texto);
  }
}

/* ---------- entrantes ---------- */

function mostrarEntrante() {
  $("#entrante-nombre").textContent = entrante.de;
  $("#entrante-medio").textContent =
    entrante.medio === "video"
      ? "Videollamada entrante"
      : "Llamada de voz entrante";

  $("#entrante-avatar").replaceWith(
    Object.assign(avatarDe(entrante.de), { id: "entrante-avatar" })
  );

  $("#llamada-entrante").hidden = false;

  tonar();
  timbre = setInterval(tonar, 1600);

  alCambiar();
}

function limpiarEntrante() {
  entrante = null;
  clearInterval(timbre);
  $("#llamada-entrante").hidden = true;
  alCambiar();
}

async function contestar() {
  if (!entrante) return;

  const { id, de, medio } = entrante;
  let local;

  try {
    local = await pedirMedios(medio);
  } catch (error) {
    avisar(textoError(error), true);
    return rechazar();
  }

  limpiarEntrante();

  llamada = {
    id,
    con: de,
    medio,
    rol: "recibe",
    local,
    pc: null,
    pendientes: [],
    cancelar: false,
  };

  abrirPantalla("Conectando…");

  try {
    await crearConexion();
  } catch (error) {
    console.error("[TURN]", error);
    avisar("No se pudo configurar la conexión de llamada.", true);

    enviar({
      tipo: "llamada",
      subtipo: "rechazar",
      id,
    });

    cerrarLocal();
    return;
  }

  enviar({
    tipo: "llamada",
    subtipo: "aceptar",
    id,
  });

  alCambiar();
}

function rechazar() {
  if (!entrante) return;

  enviar({
    tipo: "llamada",
    subtipo: "rechazar",
    id: entrante.id,
  });

  limpiarEntrante();
}

/* ---------- WebRTC ---------- */

async function crearConexion() {
  const configuracion = await obtenerConfiguracionICE();

  if (!llamada) throw new Error("La llamada ya no está activa");

  const pc = new RTCPeerConnection(configuracion);
  llamada.pc = pc;

  for (const pista of llamada.local.getTracks()) {
    pc.addTrack(pista, llamada.local);
  }

  pc.ontrack = (e) => {
    $("#llamada-remoto").srcObject = e.streams[0];
  };

  pc.onicecandidate = (e) => {
    if (e.candidate && llamada) {
      enviar({
        tipo: "llamada",
        subtipo: "senal",
        id: llamada.id,
        datos: {
          candidate: e.candidate.toJSON(),
        },
      });
    }
  };

  pc.onconnectionstatechange = () => {
    if (!llamada) return;

    if (pc.connectionState === "connected") {
      empezarReloj();
    } else if (pc.connectionState === "failed") {
      avisar("Se perdió la conexión de la llamada", true);
      colgar();
    }
  };
}

async function ofrecer() {
  if (!llamada) return;

  await crearConexion();

  if (!llamada?.pc) return;

  const oferta = await llamada.pc.createOffer();

  await llamada.pc.setLocalDescription(oferta);

  enviar({
    tipo: "llamada",
    subtipo: "senal",
    id: llamada.id,
    datos: {
      sdp: llamada.pc.localDescription.toJSON(),
    },
  });

  estado("Conectando…");
}

async function recibirSenal(datos) {
  const pc = llamada?.pc;

  if (!pc) return;

  if (datos.sdp) {
    await pc.setRemoteDescription(datos.sdp);

    if (datos.sdp.type === "offer") {
      const respuesta = await pc.createAnswer();

      await pc.setLocalDescription(respuesta);

      enviar({
        tipo: "llamada",
        subtipo: "senal",
        id: llamada.id,
        datos: {
          sdp: pc.localDescription.toJSON(),
        },
      });
    }

    for (const candidato of llamada.pendientes.splice(0)) {
      await pc.addIceCandidate(candidato).catch(() => {});
    }
  } else if (datos.candidate) {
    if (pc.remoteDescription) {
      await pc.addIceCandidate(datos.candidate).catch(() => {});
    } else {
      llamada.pendientes.push(datos.candidate);
    }
  }
}

/* ---------- pantalla ---------- */

const pedirMedios = (medio) =>
  navigator.mediaDevices?.getUserMedia
    ? navigator.mediaDevices.getUserMedia({
        audio: true,
        video:
          medio === "video"
            ? {
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : false,
      })
    : Promise.reject(new Error("sin-medios"));

function textoError(error) {
  if (error.message === "sin-medios") {
    return "Las llamadas necesitan HTTPS (o localhost) y un navegador compatible.";
  }

  if (error.name === "NotAllowedError") {
    return "Permiso denegado: permite el micrófono/cámara en el navegador.";
  }

  if (error.name === "NotFoundError") {
    return "No se encontró micrófono o cámara.";
  }

  return "No se pudo acceder al micrófono o la cámara.";
}

function abrirPantalla(texto) {
  const esVideo = llamada.medio === "video";

  $("#llamada-nombre").textContent = llamada.con;

  $("#llamada-avatar").replaceWith(
    Object.assign(avatarDe(llamada.con), { id: "llamada-avatar" })
  );

  $("#llamada").classList.toggle("es-video", esVideo);
  $("#llamada-cam").hidden = !esVideo;

  $("#llamada-local").srcObject = esVideo ? llamada.local : null;
  $("#llamada-remoto").srcObject = null;

  for (const id of ["#llamada-mic", "#llamada-cam"]) {
    $(id).setAttribute("aria-pressed", "false");
    $(id).classList.remove("apagado");
  }

  estado(texto);
  $("#llamada").hidden = false;
}

const estado = (texto) => {
  $("#llamada-estado").textContent = texto;
};

function empezarReloj() {
  if (!llamada || llamada.reloj) return;

  llamada.inicio = Date.now();

  const pintar = () => {
    if (!llamada) return;

    const segundos = Math.floor((Date.now() - llamada.inicio) / 1000);

    estado(
      `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`
    );
  };

  pintar();
  llamada.reloj = setInterval(pintar, 1000);
}

function alternar(tipo, selector, nombre) {
  if (!llamada) return;

  const pistas =
    tipo === "audio"
      ? llamada.local.getAudioTracks()
      : llamada.local.getVideoTracks();

  const apagar = pistas.some((p) => p.enabled);

  pistas.forEach((p) => {
    p.enabled = !apagar;
  });

  $(selector).setAttribute("aria-pressed", String(apagar));
  $(selector).classList.toggle("apagado", apagar);
  $(selector).title = `${apagar ? "Activar" : "Silenciar"} ${nombre}`;
}

/* ---------- finalizar llamada ---------- */

export function colgar() {
  if (entrante) rechazar();

  if (!llamada) return;

  if (llamada.id) {
    enviar({
      tipo: "llamada",
      subtipo: "colgar",
      id: llamada.id,
    });
  } else {
    llamada.cancelar = true;
  }

  cerrarLocal();
}

export function cerrarLocal() {
  if (!llamada) return;

  clearInterval(llamada.reloj);

  llamada.local?.getTracks().forEach((pista) => pista.stop());
  llamada.pc?.close();

  $("#llamada").hidden = true;
  $("#llamada-remoto").srcObject = null;
  $("#llamada-local").srcObject = null;

  llamada = null;
  alCambiar();
}

/* ---------- tono de llamada ---------- */

let audio = null;

function tonar() {
  try {
    audio ??= new AudioContext();

    if (audio.state === "suspended") audio.resume();

    const t = audio.currentTime;

    for (const [i, frecuencia] of [[0, 523], [0.25, 659]]) {
      const osc = audio.createOscillator();
      const vol = audio.createGain();

      osc.frequency.value = frecuencia;

      vol.gain.setValueAtTime(0.0001, t + i);
      vol.gain.exponentialRampToValueAtTime(0.18, t + i + 0.02);
      vol.gain.exponentialRampToValueAtTime(0.0001, t + i + 0.22);

      osc.connect(vol).connect(audio.destination);

      osc.start(t + i);
      osc.stop(t + i + 0.24);
    }
  } catch {
    // Sin audio disponible.
  }
}
