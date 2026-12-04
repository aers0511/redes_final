// contactos.js - libreta de contactos de correo (se guarda en localStorage de este navegador)
import { el, avisar } from "./dom.js";
import { leer, guardar } from "./almacen.js";

const $ = (s) => document.querySelector(s);
const CLAVE = "ns:contactos";
let editando = null;
let alUsar = () => {};

export const listarContactos = () => leer(CLAVE, []);

const guardarTodos = (lista) => {
  guardar(CLAVE, lista);
  rellenarDatalist();
};

export function rellenarDatalist() {
  $("#lista-contactos").replaceChildren(
    ...listarContactos().map((c) => el("option", { value: c.correo }, c.nombre || c.correo))
  );
}

// "Ana Perez <ana@x.com>" -> { nombre: "Ana Perez", correo: "ana@x.com" }
export function separarRemitente(texto = "") {
  const m = /^\s*"?(.*?)"?\s*<([^>]+)>\s*$/.exec(texto);
  return m ? { nombre: m[1].trim(), correo: m[2].trim() } : { nombre: "", correo: texto.trim() };
}

export function agregarContacto({ nombre = "", correo }) {
  const direccion = String(correo).trim().toLowerCase();
  if (!direccion) return null;
  const lista = listarContactos();
  const existente = lista.find((c) => c.correo === direccion);
  if (existente) {
    if (nombre.trim()) existente.nombre = nombre.trim();
    guardarTodos(lista);
    return "actualizado";
  }
  lista.push({ id: crypto.randomUUID(), nombre: nombre.trim(), correo: direccion });
  guardarTodos(lista);
  return "nuevo";
}

export function iniciarContactos({ usar }) {
  alUsar = usar;
  $("#form-contacto").addEventListener("submit", enviarFormulario);
  $("#contacto-cancelar").addEventListener("click", () => limpiarFormulario());
  $("#contactos-buscar").addEventListener("input", pintar);
  $("#contactos-exportar").addEventListener("click", exportar);
  rellenarDatalist();
}

export function abrirContactos() {
  limpiarFormulario();
  $("#contactos-buscar").value = "";
  pintar();
  $("#dlg-contactos").showModal();
}

function enviarFormulario(evento) {
  evento.preventDefault();
  const f = evento.target;
  const nombre = f.elements.nombre.value.trim();
  const correo = f.elements.correo.value.trim().toLowerCase();
  const lista = listarContactos();
  if (editando) {
    const c = lista.find((x) => x.id === editando);
    if (lista.some((x) => x.correo === correo && x.id !== editando)) return avisar("Ya tienes un contacto con ese correo", true);
    Object.assign(c, { nombre, correo });
    guardarTodos(lista);
    avisar("Contacto actualizado");
  } else {
    avisar(agregarContacto({ nombre, correo }) === "nuevo" ? "Contacto guardado" : "Contacto actualizado");
  }
  limpiarFormulario();
  pintar();
}

function limpiarFormulario() {
  editando = null;
  $("#form-contacto").reset();
  $("#contacto-guardar").textContent = "Añadir";
  $("#contacto-cancelar").hidden = true;
}

function pintar() {
  const q = $("#contactos-buscar").value.trim().toLowerCase();
  const lista = listarContactos()
    .filter((c) => !q || `${c.nombre} ${c.correo}`.toLowerCase().includes(q))
    .sort((a, b) => (a.nombre || a.correo).localeCompare(b.nombre || b.correo));
  const redactando = $("#dlg-redactar").open;

  $("#contactos-lista").replaceChildren(
    ...(lista.length
      ? lista.map((c) =>
          el("div", { class: "miembro contacto" },
            el("span", { class: "avatar", style: `--tono:${tono(c.correo)}`, "aria-hidden": "true" }, [...(c.nombre || c.correo)][0].toUpperCase()),
            el("span", { class: "crece" }, el("strong", {}, c.nombre || c.correo), el("small", { class: "suave bloque" }, c.nombre ? c.correo : "")),
            el("button", { class: "texto", type: "button", onclick: () => alUsar(c) }, redactando ? "Añadir" : "Escribir"),
            el("button", { class: "texto", type: "button", onclick: () => editar(c) }, "Editar"),
            el("button", { class: "texto peligro", type: "button", onclick: () => eliminar(c) }, "Eliminar")
          )
        )
      : [el("p", { class: "vacio" }, q ? "Sin resultados." : "Aún no tienes contactos guardados.")])
  );
}

function editar(c) {
  editando = c.id;
  const f = $("#form-contacto");
  f.elements.nombre.value = c.nombre;
  f.elements.correo.value = c.correo;
  $("#contacto-guardar").textContent = "Guardar";
  $("#contacto-cancelar").hidden = false;
  f.elements.nombre.focus();
}

function eliminar(c) {
  if (!confirm(`¿Eliminar a ${c.nombre || c.correo}?`)) return;
  guardarTodos(listarContactos().filter((x) => x.id !== c.id));
  pintar();
}

function exportar() {
  const celda = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = [["nombre", "correo"], ...listarContactos().map((c) => [c.nombre, c.correo])];
  const blob = new Blob(["﻿" + filas.map((f) => f.map(celda).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const enlace = el("a", { href: URL.createObjectURL(blob), download: "contactos.csv" });
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
}

function tono(texto) {
  let h = 0;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
