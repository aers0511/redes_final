// correo.js - bandeja, filtros, lector, redactar y administracion de la cuenta
import { api, postFormulario } from "./api.js";
import { el, avisar, formatoFecha } from "./dom.js";
import { leer, guardar, borrar } from "./almacen.js";
import { pref } from "./preferencias.js";
import { iniciarContactos, abrirContactos, agregarContacto, separarRemitente } from "./contactos.js";

const $ = (s) => document.querySelector(s);
const ESTADO = "ns:correo-estado"; // { leidos: {clave: 1}, destacados: {clave: 1} }
const BORRADOR = "ns:borrador";
const MAX_MARCAS = 800;

let protocolo = leer("ns:protocolo") === "pop3" ? "pop3" : "imap";
let cargado = false;
let correos = [];     // los de la bandeja actual
let abierto = null;   // correo completo que se esta leyendo
let temporizadorBorrador = null;

const marcas = () => leer(ESTADO, { leidos: {}, destacados: {} });
const clave = (id) => `${protocolo}:${id}`;
const esLeido = (id) => Boolean(marcas().leidos[clave(id)]);
const esDestacado = (id) => Boolean(marcas().destacados[clave(id)]);

function marcar(tipo, id, valor) {
  const m = marcas();
  if (valor) m[tipo][clave(id)] = 1; else delete m[tipo][clave(id)];
  const llaves = Object.keys(m[tipo]);
  if (llaves.length > MAX_MARCAS) for (const k of llaves.slice(0, llaves.length - MAX_MARCAS)) delete m[tipo][k]; // evita crecer sin limite
  guardar(ESTADO, m);
}

export function iniciarCorreo() {
  document.querySelectorAll("[data-protocolo]").forEach((b) => b.classList.toggle("activo", b.dataset.protocolo === protocolo));
  document.querySelectorAll("[data-protocolo]").forEach((boton) =>
    boton.addEventListener("click", () => {
      protocolo = boton.dataset.protocolo;
      guardar("ns:protocolo", protocolo);
      document.querySelectorAll("[data-protocolo]").forEach((b) => b.classList.toggle("activo", b === boton));
      cargarBandeja();
    })
  );

  // filtros
  $("#correo-limite").value = String(leer("ns:correo-limite", 20));
  $("#correo-orden").value = leer("ns:correo-orden", "nuevo");
  for (const id of ["#correo-filtro", "#f-de", "#f-asunto", "#f-desde", "#f-hasta", "#f-nolei", "#f-dest", "#correo-orden"]) {
    $(id).addEventListener("input", () => { guardar("ns:correo-orden", $("#correo-orden").value); pintarLista(); });
  }
  $("#correo-limite").addEventListener("change", () => { guardar("ns:correo-limite", Number($("#correo-limite").value)); cargarBandeja(); });
  $("#f-limpiar").addEventListener("click", limpiarFiltros);
  $("#correo-filtros-btn").addEventListener("click", () => {
    const panel = $("#correo-filtros");
    panel.hidden = !panel.hidden;
    $("#correo-filtros-btn").setAttribute("aria-expanded", String(!panel.hidden));
  });

  $("#correo-actualizar").addEventListener("click", cargarBandeja);
  $("#correo-volver").addEventListener("click", () => $("#correo-panel").classList.remove("leyendo"));
  $("#correo-redactar").addEventListener("click", () => abrirRedactar());
  $("#correo-contactos").addEventListener("click", abrirContactos);
  $("#correo-cuenta").addEventListener("click", abrirCuenta);
  $("#redactar-contactos").addEventListener("click", abrirContactos);
  $("#form-redactar").addEventListener("submit", enviarCorreo);
  $("#form-redactar").addEventListener("input", () => { clearTimeout(temporizadorBorrador); temporizadorBorrador = setTimeout(guardarBorrador, 500); });
  $("#redactar-descartar").addEventListener("click", descartarBorrador);
  $("#cuenta-guardar").addEventListener("click", () => { guardar("ns:firma", $("#cuenta-firma").value); avisar("Firma guardada"); });
  $("#cuenta-limpiar-estado").addEventListener("click", () => {
    if (!confirm("¿Borrar las marcas de leído y destacado guardadas en este navegador?")) return;
    borrar(ESTADO);
    pintarLista();
    avisar("Marcas borradas");
  });

  iniciarContactos({ usar: usarContacto });
}

export function mostrarCorreo() {
  if (!cargado) cargarBandeja();
}

/* ---------- bandeja ---------- */

async function cargarBandeja() {
  const lista = $("#correo-lista");
  lista.replaceChildren(el("li", { class: "vacio" }, "Cargando…"));
  $("#correo-conteo").textContent = "";
  limpiarLector();
  try {
    correos = await api(`/api/correo?protocolo=${protocolo}&limite=${$("#correo-limite").value}`);
    cargado = true;
    pintarLista();
  } catch (error) {
    correos = [];
    lista.replaceChildren(el("li", { class: "vacio" }, error.message));
  }
}

function limpiarLector() {
  abierto = null;
  $("#correo-contenido").replaceChildren(el("p", { class: "vacio" }, "Elige un correo para leerlo."));
}

function limpiarFiltros() {
  for (const id of ["#correo-filtro", "#f-de", "#f-asunto", "#f-desde", "#f-hasta"]) $(id).value = "";
  $("#f-nolei").checked = false;
  $("#f-dest").checked = false;
  pintarLista();
}

function filtrados() {
  const texto = $("#correo-filtro").value.trim().toLowerCase();
  const de = $("#f-de").value.trim().toLowerCase();
  const asunto = $("#f-asunto").value.trim().toLowerCase();
  const desde = $("#f-desde").value ? new Date($("#f-desde").value + "T00:00:00") : null;
  const hasta = $("#f-hasta").value ? new Date($("#f-hasta").value + "T23:59:59") : null;
  const soloNoLeidos = $("#f-nolei").checked;
  const soloDestacados = $("#f-dest").checked;

  const lista = correos.filter((c) => {
    const fecha = c.fecha ? new Date(c.fecha) : null;
    return (
      (!texto || `${c.de} ${c.asunto}`.toLowerCase().includes(texto)) &&
      (!de || (c.de || "").toLowerCase().includes(de)) &&
      (!asunto || (c.asunto || "").toLowerCase().includes(asunto)) &&
      (!desde || (fecha && fecha >= desde)) &&
      (!hasta || (fecha && fecha <= hasta)) &&
      (!soloNoLeidos || !esLeido(c.id)) &&
      (!soloDestacados || esDestacado(c.id))
    );
  });
  if ($("#correo-orden").value === "viejo") lista.reverse();
  return lista;
}

function pintarLista() {
  const lista = $("#correo-lista");
  if (!cargado) return;
  const visibles = filtrados();
  const hayFiltro = visibles.length !== correos.length;
  $("#correo-conteo").textContent = correos.length ? `${visibles.length}${hayFiltro ? ` de ${correos.length}` : ""} correos · ${correos.filter((c) => !esLeido(c.id)).length} sin leer` : "";

  if (!correos.length) return lista.replaceChildren(el("li", { class: "vacio" }, "No hay correos en la bandeja."));
  if (!visibles.length) return lista.replaceChildren(el("li", { class: "vacio" }, "Ningún correo coincide con los filtros."));
  lista.replaceChildren(...visibles.map(crearItem));
}

function crearItem(correo) {
  const remitente = separarRemitente(correo.de);
  const nombre = remitente.nombre || remitente.correo || "Sin remitente";
  const estrella = el("button", { class: "estrella" + (esDestacado(correo.id) ? " activa" : ""), type: "button", title: "Destacar", "aria-label": "Destacar", "aria-pressed": String(esDestacado(correo.id)) }, "★");
  const item = el("li", { tabindex: "0", class: (esLeido(correo.id) ? "" : "sin-leer ") + (abierto?.id === correo.id ? "activo" : "") },
    el("span", { class: "avatar", style: `--tono:${tonoDe(remitente.correo || nombre)}`, "aria-hidden": "true" }, [...nombre][0].toUpperCase()),
    el("div", { class: "item-texto" },
      el("div", { class: "de" }, nombre),
      el("div", { class: "asunto" }, correo.asunto),
      el("div", { class: "fecha" }, formatoFecha(correo.fecha))
    ),
    estrella
  );
  estrella.addEventListener("click", (e) => {
    e.stopPropagation();
    marcar("destacados", correo.id, !esDestacado(correo.id));
    pintarLista();
  });
  const abrir = () => leerCorreo(correo.id);
  item.addEventListener("click", abrir);
  item.addEventListener("keydown", (e) => e.key === "Enter" && abrir());
  return item;
}

const tonoDe = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

/* ---------- lector ---------- */

async function leerCorreo(id) {
  $("#correo-panel").classList.add("leyendo");
  const contenido = $("#correo-contenido");
  contenido.replaceChildren(el("p", { class: "vacio" }, "Abriendo…"));
  try {
    const correo = await api(`/api/correo/${id}?protocolo=${protocolo}`);
    abierto = correo;
    abierto.id = id;
    marcar("leidos", id, true);
    pintarLista();
    contenido.replaceChildren(
      el("h3", {}, correo.asunto),
      el("div", { class: "meta" }, `De ${correo.de}`, el("br"), `Para ${correo.para}`, el("br"), formatoFecha(correo.fecha)),
      acciones(correo, id),
      correo.html ? crearMarco(correo.html) : el("pre", {}, correo.texto || "(Este correo no tiene texto)")
    );
  } catch (error) {
    contenido.replaceChildren(el("p", { class: "vacio" }, error.message));
  }
}

function acciones(correo, id) {
  const remitente = separarRemitente(correo.de);
  const citado = () => `\n\n---\nEl ${formatoFecha(correo.fecha)}, ${correo.de} escribió:\n` + (correo.texto || "").split("\n").map((l) => `> ${l}`).join("\n");
  const botones = [
    el("button", { class: "secundario", type: "button", onclick: () => abrirRedactar({ para: remitente.correo, asunto: /^re:/i.test(correo.asunto) ? correo.asunto : `Re: ${correo.asunto}`, texto: citado() }) }, "Responder"),
    el("button", { class: "secundario", type: "button", onclick: () => abrirRedactar({ asunto: /^(fwd|rv):/i.test(correo.asunto) ? correo.asunto : `Fwd: ${correo.asunto}`, texto: citado() }) }, "Reenviar"),
    el("button", { class: "secundario", type: "button", onclick: () => { marcar("destacados", id, !esDestacado(id)); pintarLista(); leerCorreo(id); } }, esDestacado(id) ? "★ Quitar destacado" : "☆ Destacar"),
    el("button", { class: "secundario", type: "button", onclick: () => { marcar("leidos", id, false); pintarLista(); avisar("Marcado como no leído"); } }, "Marcar no leído"),
    el("button", { class: "secundario", type: "button", onclick: () => avisar(agregarContacto(remitente) === "nuevo" ? "Contacto guardado" : "Contacto actualizado") }, "Guardar contacto"),
  ];
  if (protocolo === "imap") botones.push(el("button", { class: "texto peligro", type: "button", onclick: () => eliminarCorreo(id, correo.asunto) }, "Eliminar"));
  return el("div", { class: "acciones-correo" }, ...botones);
}

async function eliminarCorreo(id, asunto) {
  if (!confirm(`¿Eliminar "${asunto}" del servidor? Esta acción no se puede deshacer.`)) return;
  try {
    await api(`/api/correo/${id}?protocolo=imap`, { method: "DELETE" });
    avisar("Correo eliminado");
    cargarBandeja(); // los ids no cambian en IMAP, pero se refresca la lista
  } catch (error) {
    avisar(error.message, true);
  }
}

/* ---------- redactar, borrador y firma ---------- */

function abrirRedactar(datos) {
  const f = $("#form-redactar");
  const guardado = leer(BORRADOR);
  if (datos) {
    f.elements.para.value = datos.para ?? "";
    f.elements.asunto.value = datos.asunto ?? "";
    f.elements.texto.value = datos.texto ?? "";
    $("#redactar-borrador").hidden = true;
  } else if (guardado && !f.elements.para.value && !f.elements.asunto.value && !f.elements.texto.value) {
    f.elements.para.value = guardado.para ?? "";
    f.elements.asunto.value = guardado.asunto ?? "";
    f.elements.texto.value = guardado.texto ?? "";
    $("#redactar-borrador").textContent = "Se recuperó tu borrador.";
    $("#redactar-borrador").hidden = false;
  }
  $("#redactar-firma").checked = Boolean(leer("ns:firma", ""));
  if (!$("#dlg-redactar").open) $("#dlg-redactar").showModal();
  (datos?.para ? f.elements.texto : f.elements.para).focus();
}

function guardarBorrador() {
  const f = $("#form-redactar");
  const borrador = { para: f.elements.para.value, asunto: f.elements.asunto.value, texto: f.elements.texto.value };
  if (borrador.para || borrador.asunto || borrador.texto) {
    guardar(BORRADOR, borrador);
    $("#redactar-borrador").textContent = "Borrador guardado en este navegador.";
    $("#redactar-borrador").hidden = false;
  }
}

function descartarBorrador() {
  borrar(BORRADOR);
  $("#form-redactar").reset();
  $("#redactar-borrador").hidden = true;
  $("#dlg-redactar").close();
}

// desde la libreta de contactos
function usarContacto(contacto) {
  if (!$("#dlg-redactar").open) {
    $("#dlg-contactos").close();
    return abrirRedactar({ para: contacto.correo });
  }
  const campo = $("#form-redactar").elements.para;
  const actuales = campo.value.split(",").map((x) => x.trim()).filter(Boolean);
  if (actuales.includes(contacto.correo)) return avisar("Ya está en el destinatario");
  campo.value = [...actuales, contacto.correo].join(", ");
  guardarBorrador();
  avisar(`${contacto.nombre || contacto.correo} añadido`);
}

async function enviarCorreo(evento) {
  evento.preventDefault();
  const formulario = evento.target;
  const boton = formulario.querySelector("[type=submit]");
  boton.disabled = true;
  try {
    const datos = new FormData(formulario);
    const firma = leer("ns:firma", "").trim();
    if ($("#redactar-firma").checked && firma) datos.set("texto", `${datos.get("texto") || ""}\n\n-- \n${firma}`);
    await postFormulario("/api/correo/enviar", datos);
    avisar("Correo enviado");
    borrar(BORRADOR);
    formulario.reset();
    $("#redactar-borrador").hidden = true;
    $("#dlg-redactar").close();
  } catch (error) {
    avisar(error.message, true);
  } finally {
    boton.disabled = false;
  }
}

/* ---------- cuenta ---------- */

async function abrirCuenta() {
  $("#cuenta-firma").value = leer("ns:firma", "");
  $("#dlg-cuenta").showModal();
  const caja = $("#cuenta-datos");
  caja.replaceChildren(el("p", { class: "suave" }, "Cargando…"));
  try {
    const c = await api("/api/correo/cuenta");
    const fila = (servicio, etiqueta, d) => {
      const resultado = el("span", { class: "resultado suave" });
      const probar = el("button", { class: "secundario", type: "button" }, "Probar");
      probar.addEventListener("click", async () => {
        probar.disabled = true;
        resultado.className = "resultado suave";
        resultado.textContent = "Probando…";
        try {
          const r = await api(`/api/correo/probar?servicio=${servicio}`);
          resultado.className = "resultado ok";
          resultado.textContent = `Conectado · ${r.ms} ms`;
        } catch (error) {
          resultado.className = "resultado mal";
          resultado.textContent = error.message;
        } finally {
          probar.disabled = false;
        }
      });
      return el("div", { class: "cuenta-fila" }, el("div", {}, el("strong", {}, etiqueta), el("small", { class: "suave bloque" }, `${d.host}:${d.puerto}`)), resultado, probar);
    };
    caja.replaceChildren(
      el("div", { class: "cuenta-fila" }, el("div", {}, el("strong", {}, "Cuenta"), el("small", { class: "suave bloque" }, c.usuario || "(sin configurar)"))),
      fila("smtp", "SMTP · enviar", c.smtp),
      fila("imap", "IMAP · leer", c.imap),
      fila("pop3", "POP3 · leer", c.pop3)
    );
  } catch (error) {
    caja.replaceChildren(el("p", { class: "error" }, error.message));
  }
}

// el HTML del correo va en un iframe sin scripts (sandbox) y con CSP, asi no puede ejecutar nada
function crearMarco(html) {
  const csp = `default-src 'none'; img-src ${pref("correoImagenes") ? "https: data:" : "data:"}; style-src 'unsafe-inline'`;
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
