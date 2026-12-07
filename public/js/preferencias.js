// preferencias.js - personalizacion de toda la app.
// Todo sale de ESQUEMA: cada opcion dice como se llama, que valores tiene y como se aplica.
// Para agregar una opcion nueva solo se agrega una linea al esquema (y su CSS si hace falta).
import { leer, guardar, borrar } from "./almacen.js";
import { el } from "./dom.js";
import { modoTema, fijarTema } from "./tema.js";
import { montarSelectorAvatar } from "./perfil-ui.js";

const $ = (s) => document.querySelector(s);
const CLAVE = "ns:prefs";
const raiz = document.documentElement;

// colores disponibles: nombre -> tono HSL ("gris" es grafito)
const COLORES = { azul: null, verde: 152, morado: 270, rosa: 330, naranja: 24, rojo: 355, grafito: "gris" };
const colores = (extra = []) => [...extra, ...Object.keys(COLORES).map((c) => [c, c])];
const tamanos = [[14, "Pequeño"], [15, "Normal"], [17, "Grande"], [19, "Muy grande"]];
const siNo = (v) => (v ? "si" : "no");

// tipo: opciones | interruptor | colores.
//   attr  -> pone data-<attr> en <html> (el CSS hace el resto)
//   css   -> pone una variable CSS
//   leer/escribir -> la opcion vive en otro lugar (por ejemplo ya existia en localStorage)
//   alCambiar -> codigo propio para aplicarla
const ESQUEMA = [
  { seccion: "general", titulo: "General", campos: [
    { id: "tema", etiqueta: "Tema", tipo: "opciones", opciones: [["auto", "Automático"], ["claro", "Claro"], ["oscuro", "Oscuro"]], defecto: "auto", leer: modoTema, escribir: fijarTema },
    { id: "acento", etiqueta: "Color de acento", tipo: "colores", opciones: colores(), defecto: "azul", alCambiar: aplicarAcento },
    { id: "texto", etiqueta: "Tamaño del texto", tipo: "opciones", opciones: tamanos, defecto: 15, css: ["--tam-texto", (v) => `${v}px`] },
    { id: "esquinas", etiqueta: "Esquinas", tipo: "opciones", opciones: [["recta", "Rectas"], ["normal", "Normales"], ["suave", "Muy redondeadas"]], defecto: "normal", css: ["--radio", (v) => ({ recta: "4px", normal: "12px", suave: "20px" })[v]] },
    { id: "densidad", etiqueta: "Densidad", tipo: "opciones", opciones: [["comoda", "Cómoda"], ["compacta", "Compacta"]], defecto: "comoda", attr: "densidad" },
    { id: "animaciones", etiqueta: "Animaciones", tipo: "opciones", opciones: [["normal", "Normales"], ["reducidas", "Reducidas"]], defecto: "normal", attr: "animaciones" },
  ] },
  { seccion: "correo", titulo: "Correo", campos: [
    { id: "correoAvatares", etiqueta: "Mostrar avatares en la bandeja", tipo: "interruptor", defecto: true, attr: "correoAvatares", valorAttr: siNo },
    { id: "correoImagenes", etiqueta: "Cargar imágenes de los correos (desactívalo por privacidad)", tipo: "interruptor", defecto: true },
    { id: "correoAncho", etiqueta: "Ancho de lectura", tipo: "opciones", opciones: [["comodo", "Cómodo"], ["completo", "Completo"]], defecto: "comodo", attr: "correoAncho" },
    { id: "correoLetra", etiqueta: "Letra del lector", tipo: "opciones", opciones: [["sans", "Normal"], ["serif", "Serif"], ["mono", "Monoespaciada"]], defecto: "sans", css: ["--fuente-lector", (v) => ({ sans: "inherit", serif: "Georgia, 'Times New Roman', serif", mono: "ui-monospace, Menlo, Consolas, monospace" })[v]] },
  ] },
  { seccion: "drive", titulo: "Drive", campos: [
    { id: "driveVista", etiqueta: "Vista", tipo: "opciones", opciones: [["lista", "Lista"], ["cuadricula", "Miniaturas"]], defecto: "lista", leer: () => (leer("ns:drive-vista") === "cuadricula" ? "cuadricula" : "lista"), escribir: (v) => guardar("ns:drive-vista", v) },
    { id: "driveMiniatura", etiqueta: "Tamaño de las miniaturas", tipo: "opciones", opciones: [["chica", "Chicas"], ["media", "Medianas"], ["grande", "Grandes"]], defecto: "media", css: [["--drive-col", "--mini"], (v) => ({ chica: ["140px", "36px"], media: ["176px", "44px"], grande: ["230px", "64px"] })[v]] },
    { id: "driveDatos", etiqueta: "Mostrar tamaño y fecha", tipo: "interruptor", defecto: true, attr: "driveDatos", valorAttr: siNo },
  ] },
  { seccion: "chat", titulo: "Chat", campos: [
    { id: "chatSonido", etiqueta: "Sonido de mensajes nuevos", tipo: "interruptor", defecto: true, leer: () => leer("ns:sonido", true) !== false, escribir: (v) => guardar("ns:sonido", v) },
    { id: "chatColor", etiqueta: "Color de mis mensajes", tipo: "colores", opciones: colores([["acento", "acento"]]), defecto: "acento", alCambiar: aplicarColorChat },
    { id: "chatFondo", etiqueta: "Fondo de la conversación", tipo: "opciones", opciones: [["ninguno", "Liso"], ["puntos", "Puntos"], ["cuadricula", "Cuadrícula"], ["degradado", "Degradado"]], defecto: "ninguno", attr: "chatFondo" },
    { id: "chatTexto", etiqueta: "Tamaño de los mensajes", tipo: "opciones", opciones: tamanos, defecto: 15, css: ["--tam-chat", (v) => `${v}px`] },
    { id: "chatHora", etiqueta: "Mostrar la hora en cada mensaje", tipo: "interruptor", defecto: true, attr: "chatHora", valorAttr: siNo },
    { id: "chatAvatares", etiqueta: "Mostrar fotos de perfil junto a los nombres", tipo: "interruptor", defecto: true, attr: "chatAvatares", valorAttr: siNo },
  ] },
  { seccion: "logs", titulo: "Logs", campos: [
    { id: "logsFilas", etiqueta: "Filas que se muestran en el historial", tipo: "opciones", opciones: [[100, "100"], [300, "300"], [1000, "1000"]], defecto: 300 },
    { id: "logsCompacto", etiqueta: "Tabla compacta", tipo: "interruptor", defecto: false, attr: "logsCompacto", valorAttr: siNo },
  ] },
];

const campos = ESQUEMA.flatMap((s) => s.campos);
let valores = { ...Object.fromEntries(campos.map((c) => [c.id, c.defecto])), ...leer(CLAVE, {}) };
let seccion = "perfil";
let selectorPerfil = null;

export const pref = (id) => {
  const campo = campos.find((c) => c.id === id);
  return campo?.leer ? campo.leer() : valores[id];
};

function fijar(campo, valor) {
  if (campo.escribir) campo.escribir(valor);
  else { valores[campo.id] = valor; guardar(CLAVE, valores); }
  aplicarCampo(campo, valor);
  document.dispatchEvent(new CustomEvent("prefs", { detail: { id: campo.id, valor } })); // los modulos que lo necesiten se enteran
}

/* ---------- aplicar ---------- */

function aplicarCampo(campo, valor = pref(campo.id)) {
  if (campo.attr) raiz.dataset[campo.attr] = campo.valorAttr ? campo.valorAttr(valor) : valor;
  if (campo.css) {
    const [nombres, convertir] = campo.css;
    const resultado = convertir(valor);
    [].concat(nombres).forEach((n, i) => raiz.style.setProperty(n, [].concat(resultado)[i]));
  }
  campo.alCambiar?.(valor);
}

// el acento cambia con el tema (en oscuro necesita ser mas claro)
function aplicarAcento() {
  const tono = COLORES[pref("acento")];
  const propiedades = ["--acento", "--acento-fuerte", "--seleccion", "--acento-texto"];
  if (tono == null) return propiedades.forEach((p) => raiz.style.removeProperty(p)); // azul: los colores originales
  const oscuro = raiz.dataset.tema === "oscuro";
  const [h, s] = tono === "gris" ? [220, 9] : [tono, 85];
  raiz.style.setProperty("--acento", `hsl(${h} ${s}% ${oscuro ? 70 : 46}%)`);
  raiz.style.setProperty("--acento-fuerte", `hsl(${h} ${s}% ${oscuro ? 78 : 38}%)`);
  raiz.style.setProperty("--seleccion", `hsl(${h} ${s}% ${oscuro ? 70 : 46}% / ${oscuro ? 0.16 : 0.1})`);
  raiz.style.setProperty("--acento-texto", oscuro ? "#0b1020" : "#ffffff");
}

function aplicarColorChat(nombre = pref("chatColor")) {
  const tono = COLORES[nombre];
  if (nombre === "acento" || tono == null) { // "azul" aqui es el azul original, no el acento actual
    if (nombre === "azul") { raiz.style.setProperty("--burbuja-mia", "#3b6cf6"); raiz.style.setProperty("--burbuja-mia-texto", "#fff"); return; }
    raiz.style.removeProperty("--burbuja-mia"); raiz.style.removeProperty("--burbuja-mia-texto"); return;
  }
  const [h, s] = tono === "gris" ? [220, 9] : [tono, 70];
  raiz.style.setProperty("--burbuja-mia", `hsl(${h} ${s}% 42%)`);
  raiz.style.setProperty("--burbuja-mia-texto", "#fff");
}

function aplicarTodo() {
  campos.forEach((c) => aplicarCampo(c));
}

/* ---------- ventana "Personalizar" ---------- */

export function iniciarPreferencias() {
  aplicarTodo();
  document.addEventListener("tema-cambio", aplicarAcento);
  $("#abrir-prefs").addEventListener("click", () => abrirPrefs());
  $("#prefs-reset").addEventListener("click", restablecer);
}

export function abrirPrefs(destino = seccion) {
  seccion = destino;
  pintar();
  if (!$("#dlg-prefs").open) $("#dlg-prefs").showModal();
}

function restablecer() {
  if (!confirm("¿Volver todas las opciones de personalización a sus valores originales?")) return;
  borrar(CLAVE);
  valores = Object.fromEntries(campos.map((c) => [c.id, c.defecto]));
  for (const c of campos) { if (c.escribir) c.escribir(c.defecto); fijarSinGuardar(c); }
  pintar();
}

function fijarSinGuardar(campo) {
  aplicarCampo(campo, campo.defecto);
  document.dispatchEvent(new CustomEvent("prefs", { detail: { id: campo.id, valor: campo.defecto } }));
}

function pintar() {
  const secciones = [{ seccion: "perfil", titulo: "Perfil" }, ...ESQUEMA];
  $("#prefs-tabs").replaceChildren(...secciones.map((s) =>
    el("button", { type: "button", class: s.seccion === seccion ? "activo" : "", onclick: () => { seccion = s.seccion; pintar(); } }, s.titulo)));

  $("#prefs-tabs .activo")?.scrollIntoView({ block: "nearest", inline: "center" }); // en celular la pestana activa siempre se ve
  const cuerpo = $("#prefs-cuerpo");
  if (seccion === "perfil") {
    const caja = el("div", { class: "selector-avatar" });
    const actual = leer("ns:chat")?.nombre ?? "";
    const campoNombre = el("input", { type: "text", value: actual, minlength: "2", maxlength: "20", autocomplete: "nickname", "aria-label": "Tu nombre" });
    const formNombre = el("form", { class: "campo-pref" },
      el("span", { class: "etiqueta-pref" }, "Nombre"),
      el("div", { class: "fila-nombre" }, campoNombre, el("button", { type: "submit", class: "primario" }, "Cambiar")));
    formNombre.addEventListener("submit", (e) => {
      e.preventDefault();
      document.dispatchEvent(new CustomEvent("renombrar", { detail: { nombre: campoNombre.value } }));
    });
    const cerrar = el("button", { type: "button", class: "secundario peligro", onclick: () => { $("#dlg-prefs").close(); document.dispatchEvent(new Event("cerrar-sesion")); } }, "Cerrar sesión");
    cuerpo.replaceChildren(el("p", { class: "suave" }, "Así te ven los demás en el chat y en las llamadas."), caja, ...(actual ? [formNombre] : []), cerrar);
    selectorPerfil = montarSelectorAvatar(caja, () => leer("ns:chat")?.nombre ?? "");
    return;
  }
  const actual = ESQUEMA.find((s) => s.seccion === seccion);
  cuerpo.replaceChildren(...actual.campos.map(crearCampo));
}

function crearCampo(campo) {
  const valor = pref(campo.id);
  const cambiar = (nuevo) => { fijar(campo, nuevo); pintar(); };

  if (campo.tipo === "interruptor") {
    const caja = el("input", { type: "checkbox", ...(valor ? { checked: true } : {}) });
    caja.addEventListener("change", () => cambiar(caja.checked));
    return el("label", { class: "check campo-pref" }, caja, campo.etiqueta);
  }
  const control = campo.tipo === "colores"
    ? el("div", { class: "fila-colores" }, ...campo.opciones.map(([id]) => {
        const tono = COLORES[id];
        const boton = el("button", { type: "button", class: "color" + (id === valor ? " elegido" : ""), title: id, "aria-label": id, "aria-pressed": String(id === valor), onclick: () => cambiar(id) });
        boton.style.background = id === "acento" ? "conic-gradient(var(--acento), var(--superficie-2), var(--acento))" : id === "azul" ? "#3b6cf6" : tono === "gris" ? "hsl(220 9% 40%)" : `hsl(${tono} 70% 46%)`;
        return boton;
      }))
    : el("div", { class: "segmentos" }, ...campo.opciones.map(([v, texto]) =>
        el("button", { type: "button", class: v === valor ? "activo" : "", onclick: () => cambiar(v) }, texto)));
  return el("div", { class: "campo-pref" }, el("span", { class: "etiqueta-pref" }, campo.etiqueta), control);
}
