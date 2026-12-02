// correo.js - bandeja, lector y redactar
import { api, postFormulario } from "./api.js";
import { el, avisar, formatoFecha } from "./dom.js";
import { leer, guardar } from "./almacen.js";

const $ = (s) => document.querySelector(s);
let protocolo = leer("ns:protocolo") === "pop3" ? "pop3" : "imap";
let cargado = false;

export function iniciarCorreo() {
  document.querySelectorAll("[data-protocolo]").forEach((b) => b.classList.toggle("activo", b.dataset.protocolo === protocolo));
  $("#correo-filtro").addEventListener("input", filtrar);
  document.querySelectorAll("[data-protocolo]").forEach((boton) =>
    boton.addEventListener("click", () => {
      protocolo = boton.dataset.protocolo;
      guardar("ns:protocolo", protocolo);
      document.querySelectorAll("[data-protocolo]").forEach((b) => b.classList.toggle("activo", b === boton));
      cargarBandeja();
    })
  );
  $("#correo-actualizar").addEventListener("click", cargarBandeja);
  $("#correo-volver").addEventListener("click", () => $("#correo-panel").classList.remove("leyendo"));
  $("#correo-redactar").addEventListener("click", () => $("#dlg-redactar").showModal());
  $("#form-redactar").addEventListener("submit", enviarCorreo);
}

export function mostrarCorreo() {
  if (!cargado) cargarBandeja();
}

async function cargarBandeja() {
  const lista = $("#correo-lista");
  lista.replaceChildren(el("li", { class: "vacio" }, "Cargando…"));
  $("#correo-contenido").replaceChildren(el("p", { class: "vacio" }, "Elige un correo para leerlo."));
  try {
    const correos = await api(`/api/correo?protocolo=${protocolo}`);
    cargado = true;
    if (correos.length === 0) {
      lista.replaceChildren(el("li", { class: "vacio" }, "No hay correos en la bandeja."));
      return;
    }
    lista.replaceChildren(...correos.map(crearItem));
    filtrar();
  } catch (error) {
    lista.replaceChildren(el("li", { class: "vacio" }, error.message));
  }
}

function filtrar() {
  const q = $("#correo-filtro").value.trim().toLowerCase();
  document.querySelectorAll("#correo-lista li[data-buscar]").forEach((li) => (li.hidden = !li.dataset.buscar.includes(q)));
}

function crearItem(correo) {
  const item = el("li", { tabindex: "0", "data-buscar": `${correo.de} ${correo.asunto}`.toLowerCase() },
    el("div", { class: "de" }, correo.de || "Sin remitente"),
    el("div", { class: "asunto" }, correo.asunto),
    el("div", { class: "fecha" }, formatoFecha(correo.fecha))
  );
  const abrir = () => leerCorreo(correo.id, item);
  item.addEventListener("click", abrir);
  item.addEventListener("keydown", (e) => e.key === "Enter" && abrir());
  return item;
}

async function leerCorreo(id, item) {
  document.querySelectorAll("#correo-lista li").forEach((li) => li.classList.toggle("activo", li === item));
  $("#correo-panel").classList.add("leyendo");
  const contenido = $("#correo-contenido");
  contenido.replaceChildren(el("p", { class: "vacio" }, "Abriendo…"));
  try {
    const correo = await api(`/api/correo/${id}?protocolo=${protocolo}`);
    contenido.replaceChildren(
      el("h3", {}, correo.asunto),
      el("div", { class: "meta" }, `De ${correo.de}`, el("br"), `Para ${correo.para}`, el("br"), formatoFecha(correo.fecha)),
      correo.html ? crearMarco(correo.html) : el("pre", {}, correo.texto || "(Este correo no tiene texto)")
    );
  } catch (error) {
    contenido.replaceChildren(el("p", { class: "vacio" }, error.message));
  }
}

async function enviarCorreo(evento) {
  evento.preventDefault();
  const formulario = evento.target;
  const boton = formulario.querySelector("[type=submit]");
  boton.disabled = true;
  try {
    await postFormulario("/api/correo/enviar", new FormData(formulario));
    avisar("Correo enviado");
    formulario.reset();
    $("#dlg-redactar").close();
  } catch (error) {
    avisar(error.message, true);
  } finally {
    boton.disabled = false;
  }
}

// el HTML del correo va en un iframe sin scripts (sandbox) y con CSP, asi no puede ejecutar nada
function crearMarco(html) {
  const csp = "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'";
  const marco = el("iframe", {
    class: "correo-html",
    sandbox: "allow-same-origin allow-popups allow-popups-to-escape-sandbox", // sin allow-scripts
    referrerpolicy: "no-referrer",
  });
  marco.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><style>body{margin:0;font:15px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>${html}`;
  marco.addEventListener("load", () => {
    const alto = () => (marco.style.height = marco.contentDocument.documentElement.scrollHeight + "px");
    // ocultar imagenes rotas o de 1 pixel (rastreo) para que no salgan como link o icono roto
    marco.contentDocument.querySelectorAll("img").forEach((i) => {
      if (i.complete && i.naturalWidth <= 1) i.style.display = "none";
      i.addEventListener("error", () => { i.style.display = "none"; alto(); });
      i.addEventListener("load", alto);
    });
    alto();
  });
  return marco;
}
