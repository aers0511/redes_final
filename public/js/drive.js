// drive.js - explorador de archivos (los datos vienen del FTP)
import { api, post, postFormulario } from "./api.js";
import { el, icono, avisar, formatoTamano, formatoFecha } from "./dom.js";

const $ = (s) => document.querySelector(s);
const ICONO_CARPETA = ["M3.5 7.5a2 2 0 0 1 2-2H10l2 2.5h6.5a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"];
const ICONO_ARCHIVO = ["M7 3.5h6.5L18 8v11.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z", "M13.5 3.5V8H18"];

let ruta = "/";
let cargado = false;

export function iniciarDrive() {
  $("#drive-subir").addEventListener("change", subirArchivo);
  $("#drive-carpeta").addEventListener("click", () => $("#dlg-carpeta").showModal());
  $("#form-carpeta").addEventListener("submit", crearCarpeta);
  $("#form-renombrar").addEventListener("submit", renombrar);
  $("#drive-filtro").addEventListener("input", filtrar);

  // arrastrar y soltar un archivo para subirlo
  const vista = $("#vista-drive");
  let capas = 0;
  vista.addEventListener("dragenter", (e) => { if (e.dataTransfer?.types.includes("Files")) { capas++; $("#drive-soltar").hidden = false; } });
  vista.addEventListener("dragleave", () => { if (--capas <= 0) { capas = 0; $("#drive-soltar").hidden = true; } });
  vista.addEventListener("dragover", (e) => e.preventDefault());
  vista.addEventListener("drop", (e) => {
    e.preventDefault();
    capas = 0;
    $("#drive-soltar").hidden = true;
    if (e.dataTransfer.files[0]) subir(e.dataTransfer.files[0]);
  });
}

function filtrar() {
  const q = $("#drive-filtro").value.trim().toLowerCase();
  document.querySelectorAll("#drive-lista .fila").forEach((f) => (f.hidden = !f.dataset.buscar.includes(q)));
}

export function mostrarDrive() {
  if (!cargado) cargar();
}

const unir = (base, nombre) => (base === "/" ? "" : base) + "/" + nombre;

async function cargar() {
  const filas = $("#drive-lista");
  dibujarRuta();
  filas.replaceChildren(el("div", { class: "cargando", role: "status", "aria-label": "Cargando" }));
  try {
    const archivos = await api(`/api/drive?ruta=${encodeURIComponent(ruta)}`);
    cargado = true;
    $("#drive-filtro").value = "";
    filas.replaceChildren(
      ...(archivos.length ? archivos.map(crearFila) : [el("p", { class: "vacio" }, "Esta carpeta está vacía. Sube un archivo para empezar.")])
    );
  } catch (error) {
    filas.replaceChildren(el("p", { class: "vacio" }, error.message));
  }
}

function dibujarRuta() {
  const partes = ruta.split("/").filter(Boolean);
  const migas = [el("button", { onclick: () => ir("/") }, "Drive")];
  partes.forEach((parte, i) => {
    const destino = "/" + partes.slice(0, i + 1).join("/");
    migas.push(el("span", {}, "/"), el("button", { onclick: () => ir(destino) }, parte));
  });
  $("#drive-ruta").replaceChildren(...migas);
}

function ir(destino) {
  ruta = destino;
  cargar();
}

function crearFila(archivo) {
  const rutaCompleta = unir(ruta, archivo.nombre);
  const nombre = archivo.esCarpeta
    ? el("button", { onclick: () => ir(rutaCompleta) }, archivo.nombre)
    : el("span", {}, archivo.nombre);

  const opciones = el("div", { class: "opciones" });
  if (!archivo.esCarpeta) {
    opciones.append(el("a", { class: "boton texto", href: `/api/drive/descargar?ruta=${encodeURIComponent(rutaCompleta)}`, download: archivo.nombre }, "Descargar"));
  }
  opciones.append(el("button", { class: "texto", onclick: () => abrirRenombrar(archivo, rutaCompleta) }, "Renombrar"));
  opciones.append(el("button", { class: "texto borrar", onclick: () => borrar(archivo, rutaCompleta) }, "Eliminar"));

  return el("div", { class: "fila", "data-buscar": archivo.nombre.toLowerCase() },
    el("div", { class: "nombre" }, icono(archivo.esCarpeta ? ICONO_CARPETA : ICONO_ARCHIVO), nombre),
    el("div", { class: "dato" }, archivo.esCarpeta ? "" : formatoTamano(archivo.tamano)),
    el("div", { class: "dato" }, formatoFecha(archivo.modificado)),
    opciones
  );
}

async function subirArchivo(evento) {
  const entrada = evento.target;
  await subir(entrada.files[0]);
  entrada.value = "";
}

async function subir(archivo) {
  if (!archivo) return;
  const datos = new FormData();
  datos.append("ruta", ruta);
  datos.append("archivo", archivo);
  avisar(`Subiendo ${archivo.name}…`);
  try {
    await postFormulario("/api/drive/subir", datos);
    avisar("Archivo subido");
    cargar();
  } catch (error) {
    avisar(error.message, true);
  }
}

async function crearCarpeta(evento) {
  evento.preventDefault();
  const formulario = evento.target;
  try {
    await post("/api/drive/carpeta", { ruta, nombre: new FormData(formulario).get("nombre") });
    formulario.reset();
    $("#dlg-carpeta").close();
    cargar();
  } catch (error) {
    avisar(error.message, true);
  }
}

function abrirRenombrar(archivo, rutaCompleta) {
  const punto = archivo.esCarpeta ? -1 : archivo.nombre.lastIndexOf(".");
  const extension = punto > 0 ? archivo.nombre.slice(punto) : "";
  const formulario = $("#form-renombrar");
  formulario.dataset.ruta = rutaCompleta;
  formulario.elements.nombre.value = extension
    ? archivo.nombre.slice(0, -extension.length)
    : archivo.nombre;
  $("#drive-renombrar-titulo").textContent = `Renombrar ${archivo.esCarpeta ? "carpeta" : "archivo"}`;
  formulario.elements.nombre.setAttribute(
    "aria-label",
    archivo.esCarpeta ? "Nombre de la carpeta" : "Nombre del archivo sin extensión"
  );
  $("#drive-renombrar-ayuda").textContent = archivo.esCarpeta
    ? "Puedes cambiar el nombre completo de la carpeta."
    : "La extensión del archivo no se puede cambiar.";
  $("#drive-renombrar-extension").textContent = extension;
  $("#dlg-renombrar").showModal();
  formulario.elements.nombre.focus();
  formulario.elements.nombre.select();
}

async function renombrar(evento) {
  evento.preventDefault();
  const formulario = evento.target;
  try {
    await post("/api/drive/renombrar", {
      ruta: formulario.dataset.ruta,
      nombre: new FormData(formulario).get("nombre"),
    });
    formulario.reset();
    $("#dlg-renombrar").close();
    avisar("Elemento renombrado");
    cargar();
  } catch (error) {
    avisar(error.message, true);
  }
}

async function borrar(archivo, rutaCompleta) {
  if (!confirm(`¿Eliminar "${archivo.nombre}"?`)) return;
  try {
    await post("/api/drive/borrar", { ruta: rutaCompleta, esCarpeta: archivo.esCarpeta });
    avisar("Eliminado");
    cargar();
  } catch (error) {
    avisar(error.message, true);
  }
}
