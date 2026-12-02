// chat.js - cliente del chat por WebSocket (el servidor lo conecta con el hub TCP)
// Conversaciones: "" = chat general, "u:<nombre>" = privado, "g:<id>" = grupo.
// El nombre, el historial y la conversación abierta se guardan en localStorage
// para que el chat siga funcionando al recargar la página.
import { el, avisar } from "./dom.js";
import { leer, guardar, borrar } from "./almacen.js";

const $ = (s) => document.querySelector(s);
const CLAVE_GUARDADO = "ns:chat";
const MAX_HISTORIAL = 200;
const MAX_REINTENTOS_NOMBRE = 6;

let ws = null;
let nombre = null;      // nombre ya aceptado por el servidor
let intento = null;     // nombre que se esta intentando usar
let destino = "";       // conversacion abierta
const historial = new Map(); // conversacion -> lista de entradas
const sinLeer = new Map();   // conversacion -> mensajes nuevos que no has visto
let usuarios = [];      // conectados ahora
let grupos = [];        // grupos a los que perteneces
let reconectando = false;
let reingresando = false; // true mientras intentamos volver a entrar tras una caida o recarga
let reintentos = 0;
let temporizadorGuardado = null;

/* ---------- arranque y persistencia ---------- */

export function iniciarChat() {
  $("#chat-entrada").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#chat-error").textContent = "";
    intento = $("#chat-nombre").value.trim();
    conectar();
  });
  $("#chat-form").addEventListener("submit", enviar);
  $("#chat-salir").addEventListener("click", salirDelChat);
  $("#chat-borrar").addEventListener("click", borrarHistorial);
  $("#grupo-nuevo").addEventListener("click", abrirDialogoGrupo);
  $("#form-grupo").addEventListener("submit", crearGrupo);
  $("#grupo-salir").addEventListener("click", salirDeGrupo);
  addEventListener("pagehide", guardarYa);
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
  if (ws && ws.readyState === WebSocket.OPEN) return ws.send(JSON.stringify({ tipo: "login", nombre: intento }));

  const protocolo = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocolo}://${location.host}/api/ws`);
  ws = socket;
  socket.onopen = () => socket.send(JSON.stringify({ tipo: "login", nombre: intento }));
  socket.onmessage = (evento) => recibir(JSON.parse(evento.data));
  socket.onclose = () => {
    if (socket !== ws || !nombre) return;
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
    case "error":
      if (reingresando) falloReingreso();
      else if (nombre) avisar(msg.texto, true);
      else $("#chat-error").textContent = msg.texto;
      break;
    case "sistema":
      guardarEntrada(msg.grupo ? `g:${msg.grupo}` : "", { sistema: true, texto: msg.texto, hora: hora(msg) });
      break;
    default:
      if (msg.origen !== nombre) sonar();
      guardarEntrada(claveDe(msg), { msg: { tipo: msg.tipo, origen: msg.origen, destino: msg.destino, texto: msg.texto, grupo: msg.grupo, hora: hora(msg) } });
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

// un privado con alguien desconectado queda bloqueado
const privadoBloqueado = () => destino.startsWith("u:") && !usuarios.includes(destino.slice(2));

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
}

function borrarTodo() {
  historial.clear();
  sinLeer.clear();
  destino = "";
  borrar(CLAVE_GUARDADO);
}

function salirDelChat() {
  if (!confirm("¿Salir del chat? Se borrará el historial guardado en este navegador.")) return;
  const socket = ws;
  nombre = null;
  ws = null;
  socket?.close();
  olvidarChat();
  historial.clear();
  sinLeer.clear();
  grupos = [];
  usuarios = [];
  destino = "";
  $("#chat-sala").hidden = true;
  $("#chat-entrada").hidden = false;
  $("#chat-nombre").value = "";
  $("#chat-nombre").focus();
}

function borrarHistorial() {
  const entradas = historial.get(destino);
  if (!entradas?.length) return;
  const conversacion = $("#chat-titulo").textContent;
  if (!confirm(`¿Borrar el historial de "${conversacion}" solo en este navegador?`)) return;
  historial.delete(destino);
  sinLeer.delete(destino);
  abrirConversacion(destino, false);
  avisar("Se borró el historial de este chat.");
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
  $("#chat-yo").textContent = nombre;
  $("#chat-yo-avatar").replaceWith(Object.assign(avatar(nombre), { id: "chat-yo-avatar" }));
  abrirConversacion(destino, false);
}

function avatar(texto, clase = "") {
  let h = 0;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) % 360;
  const nodo = el("span", { class: `avatar ${clase}`.trim(), "aria-hidden": "true" }, [...texto][0]?.toUpperCase() ?? "?");
  nodo.style.setProperty("--tono", h);
  return nodo;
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
      ? [...enLinea.map((u) => item(`u:${u}`, u, { icono: avatar(u, "en-linea") })), ...previos.map((u) => item(`u:${u}`, `${u} (desconectado)`, { icono: avatar(u), apagado: true }))]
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
  const bloqueado = privadoBloqueado();
  $("#chat-texto").disabled = bloqueado;
  $("#chat-form button[type=submit]").disabled = bloqueado;
  if (bloqueado) { $("#chat-texto").placeholder = `${destino.slice(2)} está desconectado`; return; }
  $("#chat-texto").placeholder = grupo ? `Mensaje para ${grupo.nombre}` : destino.startsWith("u:") ? `Mensaje privado para ${destino.slice(2)}` : "Mensaje para todos";
}

function abrirConversacion(clave, enfocar = true) {
  destino = clave;
  sinLeer.delete(clave);
  dibujarLateral();
  dibujarCabecera();
  const caja = $("#chat-mensajes");
  caja.replaceChildren(...(historial.get(clave) ?? []).map(crearNodo));
  if (!caja.children.length) caja.append(el("p", { class: "vacio" }, "Aún no hay mensajes. ¡Escribe el primero!"));
  caja.scrollTop = caja.scrollHeight;
  if (enfocar) $("#chat-texto").focus();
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
  if (clave.startsWith("u:") || clave !== destino) dibujarLateral();
  guardarPronto();
}

function crearNodo(entrada) {
  if (entrada.sistema) return el("div", { class: "sistema" }, entrada.texto);
  const { msg } = entrada;
  const mio = msg.origen === nombre;
  const mostrarQuien = !mio && msg.tipo !== "privado";
  return el("div", { class: `burbuja ${mio ? "mio" : ""} ${msg.tipo === "privado" ? "privado" : ""}`.trim() },
    mostrarQuien ? el("div", { class: "quien", style: `--tono:${tono(msg.origen)}` }, msg.origen) : null,
    el("div", { class: "texto-msg" }, msg.texto),
    msg.hora ? el("div", { class: "hora" }, msg.hora) : null
  );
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
