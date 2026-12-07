// stickers.js - panel de stickers compartidos: elegir uno para enviarlo o crear uno nuevo.
// Los stickers viven en el servidor para siempre y cualquiera puede usarlos.
// Al crearlos la imagen se reduce a PNG (formato que todos los dispositivos saben generar).
import { el, avisar } from "./dom.js";
import { api, postFormulario } from "./api.js";

const LADO_MAX = 512;
const MAX_BYTES = 1024 * 1024;
const $ = (s) => document.querySelector(s);

export const urlSticker = (id) => `/api/chat/stickers/${encodeURIComponent(id)}`;

async function prepararImagen(archivo) {
  if (!archivo.type.startsWith("image/")) throw new Error("Elige una imagen");
  if (archivo.type === "image/gif") {
    if (archivo.size > MAX_BYTES) throw new Error("El GIF pesa más de 1 MB");
    return archivo;
  }
  const url = URL.createObjectURL(archivo);
  try {
    const imagen = new Image();
    imagen.src = url;
    await imagen.decode();
    let lado = Math.min(LADO_MAX, Math.max(imagen.naturalWidth, imagen.naturalHeight));
    for (;;) {
      const escala = lado / Math.max(imagen.naturalWidth, imagen.naturalHeight);
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.max(1, Math.round(imagen.naturalWidth * escala));
      lienzo.height = Math.max(1, Math.round(imagen.naturalHeight * escala));
      lienzo.getContext("2d").drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
      const blob = await new Promise((resolver) => lienzo.toBlob(resolver, "image/png"));
      if (!blob) throw new Error("No se pudo preparar la imagen");
      if (blob.size <= MAX_BYTES) return new File([blob], "sticker.png", { type: "image/png" });
      lado = Math.floor(lado * 0.7);
      if (lado < 96) throw new Error("La imagen es demasiado pesada");
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

// enviar(id) manda el sticker a la conversacion abierta
export function iniciarStickers({ enviar }) {
  const panel = $("#chat-stickers");
  const entrada = $("#sticker-archivo");
  if (!panel || !entrada || !$("#chat-sticker")) return { recargar: () => {} }; // HTML viejo en cache: no tumbar la app
  let cargado = false;

  async function pintar() {
    let lista = [];
    try { lista = (await api("/api/chat/stickers")).stickers; }
    catch (error) { avisar(error.message, true); }
    cargado = true;
    const nuevo = el("button", { type: "button", class: "sticker-nuevo", title: "Crear sticker", "aria-label": "Crear sticker", onclick: () => entrada.click() }, "+");
    panel.replaceChildren(nuevo, ...lista.map((s) =>
      el("button", { type: "button", class: "sticker-opcion", "aria-label": "Enviar sticker", onclick: () => { panel.hidden = true; enviar(s.id); } },
        el("img", { src: urlSticker(s.id), alt: "Sticker", loading: "lazy" }))));
    if (!lista.length) panel.append(el("p", { class: "vacio" }, "Aún no hay stickers. Toca + para crear el primero."));
  }

  $("#chat-sticker").addEventListener("click", () => {
    $("#chat-emojis").hidden = true;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) void pintar();
  });
  $("#chat-emoji").addEventListener("click", () => { panel.hidden = true; });

  entrada.addEventListener("change", async () => {
    const archivo = entrada.files[0];
    entrada.value = "";
    if (!archivo) return;
    try {
      const datos = new FormData();
      datos.append("archivo", await prepararImagen(archivo));
      await postFormulario("/api/chat/stickers", datos);
      avisar("Sticker creado: ya lo puede usar cualquiera");
      void pintar();
    } catch (error) {
      avisar(error.message, true);
    }
  });
  return { recargar: () => cargado && !panel.hidden && pintar() };
}
