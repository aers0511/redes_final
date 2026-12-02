// chat.js - cliente del chat por WebSocket (el servidor lo conecta con el hub TCP)
import { el } from "./dom.js";

const $ = (s) => document.querySelector(s);
let ws = null;
let nombre = null;      // nombre ya aceptado por el servidor
let intento = null;     // nombre que se esta intentando usar
let destino = null;     // si no es null, el mensaje es privado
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
      $("#chat-yo").textContent = nombre;
      dibujarUsuarios(ultimaLista.includes(nombre) ? ultimaLista : [...ultimaLista, nombre]);
      $("#chat-entrada").hidden = true;
      $("#chat-sala").hidden = false;
      mostrarAviso(null);
      $("#chat-texto").focus();
      break;
    case "usuarios":
      dibujarUsuarios(msg.usuarios);
      break;
    case "error":
      if (reingresando) { ws.close(); reconectar(); } // el servidor aun no libera el nombre, reintentamos
      else if (nombre) agregarSistema(msg.texto);
      else $("#chat-error").textContent = msg.texto;
      break;
    case "sistema":
      agregarSistema(msg.texto);
      break;
    default:
      agregarMensaje(msg);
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
  if (destino && !lista.includes(destino)) destino = null;

  $("#chat-usuarios").replaceChildren(
    ...lista.map((usuario) =>
      usuario === nombre
        ? el("span", { class: "usuario yo" }, `${usuario} (tú)`)
        : el("button", { class: "usuario", "data-usuario": usuario, onclick: () => elegirDestino(usuario) }, usuario)
    )
  );
  $("#chat-para").replaceChildren(
    el("button", { type: "button", class: "chip", onclick: () => elegirDestino(null) }, "Todos"),
    ...lista.filter((u) => u !== nombre).map((u) => el("button", { type: "button", class: "chip", "data-usuario": u, onclick: () => elegirDestino(u) }, u))
  );
  marcarDestino();
}

function elegirDestino(usuario) {
  destino = usuario;
  marcarDestino();
  $("#chat-texto").focus();
}

function marcarDestino() {
  document.querySelectorAll("#chat-para .chip").forEach((b) => b.classList.toggle("activo", (b.dataset.usuario ?? null) === destino));
  document.querySelectorAll("#chat-usuarios .usuario").forEach((b) => b.classList.toggle("elegido", b.dataset.usuario === destino));
  $("#chat-texto").placeholder = destino ? `Mensaje privado para ${destino}` : "Mensaje para todos";
}

function agregarMensaje(msg) {
  const mio = msg.origen === nombre;
  const etiqueta = msg.tipo === "privado" ? (mio ? `Privado para ${msg.destino}` : `Privado de ${msg.origen}`) : msg.origen;
  const burbuja = el("div", { class: `burbuja ${mio ? "mio" : ""} ${msg.tipo === "privado" ? "privado" : ""}`.trim() },
    mio && msg.tipo !== "privado" ? null : el("div", { class: "quien" }, etiqueta),
    msg.texto
  );
  agregar(burbuja);
}

function agregarSistema(texto) {
  agregar(el("div", { class: "sistema" }, texto));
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
