// tema.js - modo claro / oscuro (se recuerda en localStorage)

const raiz = document.documentElement;

export function iniciarTema() {
  document.querySelectorAll("[data-tema-boton]").forEach((boton) =>
    boton.addEventListener("click", () => {
      const nuevo = raiz.dataset.tema === "oscuro" ? "claro" : "oscuro";
      raiz.dataset.tema = nuevo;
      try { localStorage.setItem("ns:tema", nuevo); } catch { /* sin almacenamiento */ }
    })
  );
}
