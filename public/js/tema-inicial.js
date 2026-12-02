// tema-inicial.js - se carga en el <head> (sin módulos) para pintar el tema antes de mostrar la página
(function () {
  var tema = null;
  try { tema = localStorage.getItem("ns:tema"); } catch (e) { /* sin almacenamiento */ }
  if (tema !== "claro" && tema !== "oscuro") {
    tema = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
  }
  document.documentElement.dataset.tema = tema;
})();
