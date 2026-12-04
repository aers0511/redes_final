// tema.js - modo claro / oscuro / automatico (se recuerda en localStorage)
// "auto" = no hay nada guardado y se sigue el tema del sistema.
const raiz = document.documentElement;
const sistema = matchMedia("(prefers-color-scheme: dark)");

export function modoTema() {
  try {
    const guardado = localStorage.getItem("ns:tema");
    return guardado === "claro" || guardado === "oscuro" ? guardado : "auto";
  } catch { return "auto"; }
}

export function fijarTema(modo) {
  try {
    if (modo === "auto") localStorage.removeItem("ns:tema");
    else localStorage.setItem("ns:tema", modo);
  } catch { /* sin almacenamiento */ }
  raiz.dataset.tema = modo === "auto" ? (sistema.matches ? "oscuro" : "claro") : modo;
  document.dispatchEvent(new Event("tema-cambio")); // por ejemplo para recalcular el color de acento
}

export function iniciarTema() {
  document.querySelectorAll("[data-tema-boton]").forEach((boton) =>
    boton.addEventListener("click", () => fijarTema(raiz.dataset.tema === "oscuro" ? "claro" : "oscuro"))
  );
  sistema.addEventListener("change", () => modoTema() === "auto" && fijarTema("auto"));
}
