// app.js - login, menu y arranque de cada seccion
import { api, post } from "./api.js";
import { iniciarCorreo, mostrarCorreo } from "./correo.js";
import { iniciarDrive, mostrarDrive } from "./drive.js";
import { iniciarChat } from "./chat.js";

const $ = (s) => document.querySelector(s);
const alMostrar = { correo: mostrarCorreo, drive: mostrarDrive, chat: () => {} };

function mostrarLogin() {
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#login-clave").focus();
}

function mostrarApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  cambiarVista("correo");
}

function cambiarVista(vista) {
  document.querySelectorAll(".menu-item").forEach((b) => b.classList.toggle("activo", b.dataset.vista === vista));
  document.querySelectorAll(".vista").forEach((s) => (s.hidden = s.id !== `vista-${vista}`));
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
  location.reload(); // recargar corta tambien el WebSocket del chat
}

async function arrancar() {
  iniciarCorreo();
  iniciarDrive();
  iniciarChat();

  $("#form-login").addEventListener("submit", iniciarSesion);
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
