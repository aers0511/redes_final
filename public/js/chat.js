// chat.js - cliente del chat por WebSocket (el servidor lo conecta con el hub TCP)
import { el } from "./dom.js";

const $ = (s) => document.querySelector(s);
let ws = null;
let nombre = null;      // nombre ya aceptado por el servidor
let intento = null;     // nombre que se esta intentando usar
let destino = "";       // conversacion abierta: "" = chat general, o el nombre de un usuario
const historial = new Map(); // conversacion -> lista de entradas
const sinLeer = new Map();   // conversacion -> mensajes nuevos que no has visto
let reconectando = false;
let ultimaLista = []; // ultima lista de usuarios (puede llegar antes que la bienvenida)
let reingresando = false; // true mientras intentamos volver a entrar tras una caida

export function iniciarChat() {
  $("#chat-entrada").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#chat-error").textContent = "";
    intento = $("#chat-nombre").value.trim();
    conectar();
  });
  $("#chat-form").addEventListener("submit", enviar);
}

function conectar() {
  if (ws && ws.readyState === WebSocket.OPEN) return ws.send(JSON.stringify({ tipo: "login", nombre: intento }));

  const protocolo = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${protocolo}://${location.host}/api/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ tipo: "login", nombre: intento }));
  ws.onmessage = (evento) => recibir(JSON.parse(evento.data));
  ws.onclose = () => {
    if (!nombre) return;
    reconectar();
  };
}

// si se cae la conexion, intentamos volver a entrar con el mismo nombre
function reconectar() {
  if (reconectando) return;
  reconectando = true;
  mostrarAviso("Conexión perdida. Reconectando…");
  setTimeout(() => {
    reconectando = false;
    reingresando = true;
    intento = nombre;
    conectar();
  }, 3000);
}

function recibir(msg) {
  switch (msg.tipo) {
    case "bienvenida":
      reingresando = false;
      nombre = msg.origen;
      dibujarUsuarios(ultimaLista.includes(nombre) ? ultimaLista : [...ultimaLista, nombre]);
      $("#chat-entrada").hidden = true;
      $("#chat-sala").hidden = false;
      abrirConversacion(destino);
      mostrarAviso(null);
      $("#chat-texto").focus();
      break;
    case "usuarios":
      dibujarUsuarios(msg.usuarios);
      break;
    case "error":
      if (reingresando) { ws.close(); reconectar(); } // el servidor aun no libera el nombre, reintentamos
      else if (nombre) guardar(destino, { sistema: true, texto: msg.texto });
      else $("#chat-error").textContent = msg.texto;
      break;
    case "sistema":
      guardar("", { sistema: true, texto: msg.texto });
      break;
    default:
      if (msg.origen !== nombre) sonar();
      guardar(msg.tipo === "privado" ? (msg.origen === nombre ? msg.destino : msg.origen) : "", { msg });
  }
}

function enviar(evento) {
  evento.preventDefault();
  const campo = $("#chat-texto");
  const texto = campo.value.trim();
  if (!texto || !ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(destino ? { tipo: "privado", destino, texto } : { tipo: "publico", texto }));
  campo.value = "";
}

function dibujarUsuarios(lista) {
  ultimaLista = lista;
  if (!nombre) return; // se dibuja cuando llegue la bienvenida
  if (destino && !lista.includes(destino)) abrirConversacion(""); // el otro se desconecto

  const item = (clave, texto, extra = {}) =>
    el("button", { class: "usuario" + (clave === destino ? " elegido" : ""), onclick: () => abrirConversacion(clave), ...extra },
      clave === "" ? null : el("span", { class: "punto", "aria-hidden": "true" }),
      texto,
      sinLeer.get(clave) ? el("span", { class: "nuevos" }, sinLeer.get(clave)) : null
    );

  $("#chat-usuarios").replaceChildren(
    item("", "Todos"),
    ...lista.map((u) =>
      u === nombre
        ? el("span", { class: "usuario yo" }, el("span", { class: "punto", "aria-hidden": "true" }), `${u} (tú)`)
        : item(u, u)
    )
  );
}

function abrirConversacion(clave) {
  destino = clave;
  sinLeer.delete(clave);
  $("#chat-titulo").textContent = clave ? `Privado con ${clave}` : "Chat general";
  $("#chat-texto").placeholder = clave ? `Mensaje privado para ${clave}` : "Mensaje para todos";
  dibujarUsuarios(ultimaLista);
  $("#chat-mensajes").replaceChildren(...(historial.get(clave) ?? []).map(crearNodo));
  $("#chat-mensajes").scrollTop = $("#chat-mensajes").scrollHeight;
  $("#chat-texto").focus();
}

// guarda la entrada en su conversacion; solo se dibuja si esa conversacion esta abierta
function guardar(clave, entrada) {
  if (!historial.has(clave)) historial.set(clave, []);
  historial.get(clave).push(entrada);
  if (clave === destino) return agregar(crearNodo(entrada));
  if (!entrada.sistema) { sinLeer.set(clave, (sinLeer.get(clave) ?? 0) + 1); dibujarUsuarios(ultimaLista); }
}

function crearNodo(entrada) {
  if (entrada.sistema) return el("div", { class: "sistema" }, entrada.texto);
  const { msg } = entrada;
  const mio = msg.origen === nombre;
  return el("div", { class: `burbuja ${mio ? "mio" : ""} ${msg.tipo === "privado" ? "privado" : ""}`.trim() },
    mio || msg.tipo === "privado" ? null : el("div", { class: "quien" }, msg.origen),
    msg.texto
  );
}

function agregar(nodo) {
  const caja = $("#chat-mensajes");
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
