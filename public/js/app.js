// app.js - login, menu y arranque de cada seccion
import { api, post } from "./api.js";
import { iniciarCorreo, mostrarCorreo } from "./correo.js";
import { iniciarDrive, mostrarDrive } from "./drive.js";
import { iniciarChat, reanudarChat, olvidarChat } from "./chat.js";
import { iniciarLogs, mostrarLogs } from "./logs.js";
import { iniciarTema } from "./tema.js";
import { iniciarPreferencias } from "./preferencias.js";
import { montarSelectorAvatar } from "./perfil-ui.js";
import { leer, guardar } from "./almacen.js";

const $ = (s) => document.querySelector(s);
const alMostrar = { correo: mostrarCorreo, drive: mostrarDrive, chat: () => {}, logs: mostrarLogs };

function mostrarLogin() {
  $("#app").hidden = true;
  $("#nombre-inicio").hidden = true;
  $("#login").hidden = false;
  $("#login-clave").focus();
}

function mostrarApp() {
  $("#login").hidden = true;
  if (!leer("ns:chat")?.nombre) {
    $("#nombre-inicio").hidden = false;
    $("#nombre-inicio-input").focus();
    return;
  }
  $("#nombre-inicio").hidden = true;
  $("#app").hidden = false;
  const vista = leer("ns:vista");
  cambiarVista(vista in alMostrar ? vista : "correo");
  reanudarChat(); // si habia un chat abierto antes de recargar, vuelve a entrar
}

function cambiarVista(vista) {
  document.querySelectorAll(".menu-item").forEach((b) => b.classList.toggle("activo", b.dataset.vista === vista));
  document.querySelectorAll(".vista").forEach((s) => (s.hidden = s.id !== `vista-${vista}`));
  guardar("ns:vista", vista);
  alMostrar[vista]();
}

async function iniciarSesion(evento) {
  evento.preventDefault();
  $("#login-error").textContent = "";
  try {
    await post("/api/login", { clave: $("#login-clave").value });
    $("#login-clave").value = "";
    mostrarApp();
  } catch (error) {
    $("#login-error").textContent = error.message;
  }
}

async function cerrarSesion() {
  await post("/api/logout", {}).catch(() => {});
  olvidarChat();
  location.reload(); // recargar corta tambien el WebSocket del chat
}

function entrarConNombreInicial(evento) {
  evento.preventDefault();
  $("#chat-nombre").value = $("#nombre-inicio-input").value.trim();
  $("#nombre-inicio").hidden = true;
  $("#app").hidden = false;
  cambiarVista("chat");
  $("#chat-entrada").requestSubmit();
}

async function arrancar() {
  iniciarTema();
  iniciarPreferencias();
  // la foto de perfil se elige en la pantalla de nombre (y se guarda sola)
  const selectorInicio = montarSelectorAvatar($("#inicio-avatar"), () => $("#nombre-inicio-input").value.trim());
  $("#nombre-inicio-input").addEventListener("input", selectorInicio.repintar); // la inicial sigue lo que escribes
  iniciarCorreo();
  iniciarDrive();
  iniciarChat();
  iniciarLogs();

  $("#form-login").addEventListener("submit", iniciarSesion);
  $("#form-nombre-inicio").addEventListener("submit", entrarConNombreInicial);
  $("#salir").addEventListener("click", cerrarSesion);
  document.querySelectorAll(".menu-item").forEach((b) => b.addEventListener("click", () => cambiarVista(b.dataset.vista)));
  document.querySelectorAll("[data-cerrar]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
  document.addEventListener("sesion-expirada", mostrarLogin);

  try {
    await api("/api/sesion");
    mostrarApp();
  } catch {
    mostrarLogin();
  }
}

arrancar();
