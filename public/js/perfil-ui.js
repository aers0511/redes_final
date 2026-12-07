// perfil-ui.js - selector de foto de perfil: tomar foto, elegir imagen, emoji o icono.
// Se usa en la pantalla de entrada y en "Personalizar". Cada cambio se guarda solo.
import { el, avisar } from "./dom.js";
import { leer, guardar } from "./almacen.js";
import { crearAvatar, procesarFoto, EMOJIS_PERFIL, ICONOS, TONOS } from "./avatar.js";
import { abrirCamara } from "./camara.js";

const CLAVE = "ns:perfil";

export const perfilGuardado = () => leer(CLAVE);

// guarda el avatar y avisa a quien lo necesite (el chat lo manda al servidor)
export function guardarPerfil(avatar) {
  guardar(CLAVE, avatar);
  document.dispatchEvent(new CustomEvent("perfil-cambio", { detail: { avatar } }));
}

// obtenerNombre sirve para que la vista previa muestre la inicial correcta
export function montarSelectorAvatar(contenedor, obtenerNombre = () => "") {
  let avatar = perfilGuardado();
  let pestana = { foto: "foto", emoji: "emoji", icono: "icono" }[avatar?.tipo] ?? "foto";
  let tono = avatar?.tono ?? TONOS[7];

  const aplicar = (nuevo) => { avatar = nuevo; guardarPerfil(avatar); pintar(); };

  async function conFoto(archivo) {
    if (!archivo) return;
    try { aplicar({ tipo: "foto", valor: await procesarFoto(archivo), tono: null }); }
    catch { avisar("No se pudo usar esa imagen", true); }
  }

  const galeria = el("input", { type: "file", accept: "image/*", hidden: true });
  galeria.addEventListener("change", () => { conFoto(galeria.files[0]); galeria.value = ""; });

  function panel() {
    if (pestana === "foto") {
      s
      return el("div", { class: "avatar-acciones" },
        el("button", { type: "button", class: "primario", onclick: () => abrirCamara(conFoto, { titulo: "Foto de perfil", boton: "Usar esta foto", circular: true }) }, "Tomar foto"),
        el("button", { type: "button", class: "secundario", onclick: () => galeria.click() }, "Elegir imagen"));
    }
    const opciones = pestana === "emoji"
      ? EMOJIS_PERFIL.map((e) => el("button", { type: "button", class: "opcion-avatar" + (avatar?.valor === e ? " elegido" : ""), "aria-label": e, onclick: () => aplicar({ tipo: "emoji", valor: e, tono }) }, e))
      : Object.entries(ICONOS).map(([id, rutas]) => {
        const boton = el("button", { type: "button", class: "opcion-avatar" + (avatar?.valor === id ? " elegido" : ""), "aria-label": id, onclick: () => aplicar({ tipo: "icono", valor: id, tono }) }, crearAvatar("", { tipo: "icono", valor: id, tono }));
        return boton;
      });
    const colores = TONOS.map((t) => {
      const boton = el("button", { type: "button", class: "color" + (t === tono ? " elegido" : ""), "aria-label": `Color ${t}`, onclick: () => { tono = t; if (avatar && avatar.tipo !== "foto") aplicar({ ...avatar, tono }); else pintar(); } });
      boton.style.background = `hsl(${t} 55% 48%)`;
      return boton;
    });
    return el("div", {}, el("div", { class: "rejilla-avatar" }, ...opciones), el("div", { class: "fila-colores", "aria-label": "Color de fondo" }, ...colores));
  }

  function pintar() {
    const pestanas = [["foto", "Foto"], ["emoji", "Emoji"], ["icono", "Icono"]].map(([id, texto]) =>
      el("button", { type: "button", class: id === pestana ? "activo" : "", onclick: () => { pestana = id; pintar(); } }, texto));
    contenedor.replaceChildren(
      crearAvatar(obtenerNombre() || "?", avatar, "grande"),
      el("div", { class: "segmentos" }, ...pestanas),
      panel(),
      avatar ? el("button", { type: "button", class: "texto peligro", onclick: () => aplicar(null) }, "Quitar foto de perfil") : "Sin foto de perfil",
      galeria
    );
  }

  pintar();
  return { repintar: () => { avatar = perfilGuardado(); pintar(); } }; // por si cambio desde otro lugar
}
