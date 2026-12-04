// logs.js - registro de protocolos en tiempo real (llega por Server-Sent Events) + historial con IP
import { api } from "./api.js";
import { el } from "./dom.js";
import { pref } from "./preferencias.js";

const $ = (s) => document.querySelector(s);

let fuente = null;
let historial = [];           // entradas, de la mas vieja a la mas nueva
let activos = [];
let servicios = [];
let filtroProtocolos = new Set(); // vacio = todos
let pausado = false;
let pendientes = [];
let pintando = false;
let reloj = null;

export function iniciarLogs() {
  $("#logs-filtro").addEventListener("input", pintar);
  document.addEventListener("prefs", (e) => e.detail.id === "logsFilas" && pintar());
  $("#logs-pausa").addEventListener("click", alternarPausa);
  $("#logs-limpiar").addEventListener("click", () => { historial = []; pendientes = []; pintar(); });
  $("#logs-exportar").addEventListener("click", exportarCsv);
}

export function mostrarLogs() {
  if (!fuente) conectar();
  if (!reloj) reloj = setInterval(() => !$("#vista-logs").hidden && pintarActivos(), 1000);
}

export function cerrarLogs() {
  fuente?.close();
  fuente = null;
  clearInterval(reloj);
  reloj = null;
}

function conectar() {
  estado("Conectando…", false);
  fuente = new EventSource("/api/logs/flujo");
  fuente.addEventListener("open", () => estado("En vivo", true));
  fuente.addEventListener("error", () => {
    estado("Reconectando…", false);
    api("/api/sesion").catch(() => {}); // si la sesion caduco, la app vuelve al login
  });
  fuente.addEventListener("inicio", (e) => {
    const datos = JSON.parse(e.data);
    historial = datos.historial;
    activos = datos.activos;
    servicios = datos.servicios ?? servicios;
    pendientes = [];
    pintar();
  });
  fuente.addEventListener("log", (e) => {
    const entrada = JSON.parse(e.data);
    if (pausado) { pendientes.push(entrada); pintarPausa(); return; }
    agregar(entrada);
  });
  fuente.addEventListener("activos", (e) => {
    activos = JSON.parse(e.data);
    pintarActivos();
    pintarProtocolos();
  });
}

function agregar(entrada) {
  historial.push(entrada);
  if (historial.length > 1000) historial.shift();
  pintar();
}

function estado(texto, vivo) {
  const pill = $("#logs-estado");
  pill.textContent = pausado ? "En pausa" : texto;
  pill.classList.toggle("viva", vivo && !pausado);
}

function alternarPausa() {
  pausado = !pausado;
  if (!pausado) { for (const e of pendientes.splice(0)) historial.push(e); pintar(); }
  pintarPausa();
  estado(fuente?.readyState === EventSource.OPEN ? "En vivo" : "Reconectando…", fuente?.readyState === EventSource.OPEN);
}

function pintarPausa() {
  $("#logs-pausa").textContent = pausado ? (pendientes.length ? `Reanudar (${pendientes.length} nuevos)` : "Reanudar") : "Pausar";
}

// agrupa varios cambios seguidos en un solo repintado
function pintar() {
  if (pintando) return;
  pintando = true;
  requestAnimationFrame(() => {
    pintando = false;
    pintarProtocolos();
    pintarActivos();
    pintarHistorial();
  });
}

/* ---------- partes de la pantalla ---------- */

const hora = (iso) => {
  const f = new Date(iso);
  const hoy = new Date().toDateString() === f.toDateString();
  return hoy ? f.toLocaleTimeString("es-MX", { hour12: false }) : f.toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
};

const duracion = (iso) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
};

const etiqueta = (protocolo) => el("span", { class: "proto", "data-proto": protocolo }, protocolo);

function pintarProtocolos() {
  const nombres = [...new Set([...servicios.map((s) => s.protocolo), ...historial.map((e) => e.protocolo)])];
  const detalle = Object.fromEntries(servicios.map((s) => [s.protocolo, s.detalle]));
  $("#logs-protocolos").replaceChildren(
    ...nombres.map((p) => {
      const enCurso = activos.filter((a) => a.protocolo === p).length;
      const total = historial.filter((e) => e.protocolo === p).length;
      return el("button", { type: "button", class: "tarjeta-proto" + (filtroProtocolos.has(p) ? " elegido" : "") + (enCurso ? " activo" : ""), "data-proto": p, "aria-pressed": String(filtroProtocolos.has(p)),
          onclick: () => { filtroProtocolos.has(p) ? filtroProtocolos.delete(p) : filtroProtocolos.add(p); pintar(); } },
        el("span", { class: "tp-nombre" }, el("i", { class: "led", "aria-hidden": "true" }), p),
        el("small", {}, detalle[p] ?? ""),
        el("span", { class: "tp-num" }, el("b", {}, enCurso), " activos · ", el("b", {}, total), " eventos")
      );
    })
  );
}

function pintarActivos() {
  const lista = activos.filter(pasaProtocolo);
  $("#logs-n-activos").textContent = lista.length;
  $("#logs-activos").replaceChildren(
    ...(lista.length
      ? [...lista].reverse().map((a) =>
          el("tr", {}, el("td", {}, etiqueta(a.protocolo)), el("td", { class: "mono" }, a.ip), el("td", {}, a.usuario || "—"), el("td", {}, a.detalle), el("td", { class: "mono" }, duracion(a.desde))))
      : [el("tr", {}, el("td", { colspan: "5", class: "vacio-tabla" }, "Nada en ejecución en este momento"))])
  );
}

const pasaProtocolo = (e) => filtroProtocolos.size === 0 || filtroProtocolos.has(e.protocolo);

function filtradas() {
  const q = $("#logs-filtro").value.trim().toLowerCase();
  return historial.filter((e) => pasaProtocolo(e) && (!q || `${e.ip} ${e.usuario} ${e.evento} ${e.detalle} ${e.protocolo}`.toLowerCase().includes(q)));
}

function pintarHistorial() {
  const lista = filtradas();
  $("#logs-n-historial").textContent = lista.length;
  const filas = lista.slice(-pref("logsFilas")).reverse().map((e) =>
    el("tr", { class: `nivel-${e.nivel}` },
      el("td", { class: "mono" }, hora(e.t)),
      el("td", {}, etiqueta(e.protocolo)),
      el("td", {}, e.evento),
      el("td", { class: "mono" }, e.ip || "—"),
      el("td", {}, e.usuario || "—"),
      el("td", { class: "detalle" }, e.detalle)
    )
  );
  $("#logs-historial").replaceChildren(...(filas.length ? filas : [el("tr", {}, el("td", { colspan: "6", class: "vacio-tabla" }, "Sin eventos que coincidan"))]));
}

function exportarCsv() {
  const celda = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = [["fecha", "protocolo", "nivel", "evento", "ip", "usuario", "detalle"], ...filtradas().map((e) => [e.t, e.protocolo, e.nivel, e.evento, e.ip, e.usuario, e.detalle])];
  const blob = new Blob(["﻿" + filas.map((f) => f.map(celda).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const enlace = el("a", { href: URL.createObjectURL(blob), download: `logs-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv` });
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
}
