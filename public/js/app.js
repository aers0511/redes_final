// app.js - login, menu y arranque de cada seccion
import { api, post } from "./api.js";
import { iniciarCorreo, mostrarCorreo } from "./correo.js";
import { iniciarDrive, mostrarDrive } from "./drive.js";
import { iniciarChat, reanudarChat, olvidarChat, revocarMedios, cancelarGrabacionActiva, marcarChatVisible } from "./chat.js";
import { iniciarLogs, mostrarLogs } from "./logs.js";
import { iniciarTema } from "./tema.js";
import { iniciarPreferencias } from "./preferencias.js";
import { montarSelectorAvatar } from "./perfil-ui.js";
import { leer, guardar } from "./almacen.js";

const $ = (s) => document.querySelector(s);
const alMostrar = { correo: mostrarCorreo, drive: mostrarDrive, chat: marcarChatVisible, logs: mostrarLogs };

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
  if (vista !== "chat") cancelarGrabacionActiva();
  document.querySelectorAll("details.toolbar-overflow[open]").forEach((menu) => { menu.open = false; });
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
  const referenciasFallidas = await revocarMedios();
  if (referenciasFallidas) alert("Algunas notas no pudieron revocarse y podrían seguir disponibles hasta que caduquen.");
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

function iniciarMenuMas() {
  const menu = $("#menu-mas");
  const movil = matchMedia("(max-width: 760px)");
  const ajustarMenu = () => { menu.open = !movil.matches; };
  let eraMovil = movil.matches;

  ajustarMenu();
  window.addEventListener("resize", () => {
    if (eraMovil === movil.matches) return;
    eraMovil = movil.matches;
    ajustarMenu();
  });
  menu.addEventListener("click", (evento) => {
    const boton = evento.target.closest(".menu-mas-panel button");
    if (movil.matches && boton && !boton.matches("[data-tema-boton]")) menu.open = false;
  });
}

function iniciarMenuColapsable() {
  const app = $("#app");
  const boton = $("#menu-colapsar");
  const escritorio = matchMedia("(min-width: 761px)");

  const establecerColapsado = (colapsado) => {
    const activo = escritorio.matches && colapsado;
    app.classList.toggle("menu-compacto", activo);
    const etiqueta = activo ? "Expandir menú" : "Contraer menú";
    boton.setAttribute("aria-expanded", String(!activo));
    boton.setAttribute("aria-label", etiqueta);
    boton.title = etiqueta;
  };

  boton.addEventListener("click", () => {
    establecerColapsado(!app.classList.contains("menu-compacto"));
  });
  escritorio.addEventListener("change", (evento) => {
    if (!evento.matches && app.classList.contains("menu-compacto")) {
      establecerColapsado(false);
    }
  });
}

function iniciarMenusDeAcciones() {
  const menus = document.querySelectorAll("details.toolbar-overflow");
  let eraMovil = matchMedia("(max-width: 760px)").matches;

  menus.forEach((menu) => {
    const resumen = menu.querySelector("summary");
    menu.addEventListener("toggle", () => { resumen.setAttribute("aria-expanded", String(menu.open)); });
    menu.addEventListener("click", (evento) => {
      if (!evento.target.closest(".toolbar-overflow-panel button")) return;
      menu.open = false;
      if (!document.querySelector("dialog[open]")) menu.querySelector("summary").focus();
    });
  });

  window.addEventListener("resize", () => {
    const esMovil = matchMedia("(max-width: 760px)").matches;
    if (eraMovil === esMovil) return;
    eraMovil = esMovil;
    menus.forEach((menu) => {
      const focoEnMenu = menu.contains(document.activeElement);
      menu.open = false;
      if (focoEnMenu) menu.querySelector("summary").focus();
    });
  });
}

async function arrancar() {
  iniciarTema();
  iniciarMenuMas();
  iniciarMenuColapsable();
  iniciarMenusDeAcciones();
  iniciarPreferencias();
  // la foto de perfil se elige en la pantalla de nombre (y se guarda sola)
  const selectorInicio = montarSelectorAvatar($("#inicio-avatar"), () => $("#nombre-inicio-input").value.trim());
  $("#nombre-inicio-input").addEventListener("input", selectorInicio.repintar); // la inicial sigue lo que escribes
  iniciarCorreo();
  iniciarDrive();
  try { iniciarChat(); } catch (error) { console.error(error); }
  iniciarLogs();

  $("#form-login").addEventListener("submit", iniciarSesion);
  $("#form-nombre-inicio").addEventListener("submit", entrarConNombreInicial);
  $("#salir").addEventListener("click", cerrarSesion);
  document.addEventListener("cerrar-sesion", cerrarSesion);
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
