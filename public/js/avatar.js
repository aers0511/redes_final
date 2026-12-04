// avatar.js - como se dibuja la foto de perfil (emoji, icono o foto) y como se prepara una foto.
// El servidor solo guarda { tipo, valor, tono }; aqui se decide como se ve.
import { el, icono } from "./dom.js";

// colores (tono HSL) para el fondo de los avatares de emoji e icono
export const TONOS = [0, 25, 45, 90, 150, 175, 200, 225, 255, 285, 320, 350];

export const EMOJIS_PERFIL = [
  "😀", "😎", "🤓", "🥳", "😺", "🐶", "🦊", "🐼", "🐸", "🦁", "🐯", "🐵",
  "🦄", "🐙", "🦋", "🐢", "🌵", "🌻", "🍕", "🍔", "🍩", "⚽", "🎮", "🎧",
  "🎸", "🚀", "🛸", "👾", "🤖", "👻", "💀", "🎃", "🔥", "⭐", "🌈", "🍀",
  "🌙", "☕", "🧠", "💡", "🎨", "📚", "💻", "🏆",
];

// los id deben ser solo letras minusculas (asi lo valida el servidor)
export const ICONOS = {
  estrella: ["M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9-4.3-4.1 5.9-.8z"],
  corazon: ["M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"],
  rayo: ["M13 3.5 5.5 13.5H11l-1 7 7.5-10H12z"],
  luna: ["M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"],
  sol: ["M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", "M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"],
  nube: ["M7 18.5a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.5 3.3 3.3 0 0 1-.6 6.5z"],
  hoja: ["M5 19c0-8 5-13 14-14 0 9-5 14-13 14z", "M5 19c2-4 5-6.5 8-8"],
  fuego: ["M12 3.5c1 3-3.5 4.8-3.5 9a3.5 3.5 0 0 0 7 0c0-1.4-.5-2.2-1.2-3.2.1 1.3-.6 2-1.3 2 .6-3-.2-5.4-1-7.8z"],
  musica: ["M9 18V6l10-2v12", "M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z", "M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"],
  codigo: ["m8.5 8-4 4 4 4M15.5 8l4 4-4 4M13.5 6l-3 12"],
  globo: ["M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z", "M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"],
  cohete: ["M12 3c3 2 4.5 5.5 4 9l-2 3h-4l-2-3c-.5-3.5 1-7 4-9z", "M9.5 15 7 18.5l3-.5M14.5 15l2.5 3.5-3-.5M12 9.5h.01"],
  cafe: ["M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z", "M16 10h1.5a2 2 0 0 1 0 4H16M8 4.5v2M11.5 4.5v2"],
  control: ["M7 8h10a4 4 0 0 1 4 4v1.5a3 3 0 0 1-5.3 1.9L15 14H9l-.7 1.4A3 3 0 0 1 3 13.5V12a4 4 0 0 1 4-4z", "M8 10.5v3M6.5 12h3M16 11.5h.01M18 13h.01"],
  camara: ["M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.2-2h6.6l1.2 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z", "M12 9.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6z"],
  libro: ["M5 4.5h10a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z", "M5 16.5a3 3 0 0 1 3-3h10"],
};

export function tonoDeNombre(texto) {
  let h = 0;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

// avatar = { tipo: "emoji" | "icono" | "foto", valor, tono } o null (se usa la inicial del nombre)
export function crearAvatar(nombre, avatar = null, clase = "") {
  const nodo = el("span", { class: `avatar ${clase}`.trim(), "aria-hidden": "true" });
  nodo.style.setProperty("--tono", avatar?.tono ?? tonoDeNombre(nombre));

  if (avatar?.tipo === "foto") {
    nodo.classList.add("con-foto");
    nodo.append(el("img", { src: avatar.valor, alt: "" }));
  } else if (avatar?.tipo === "emoji") {
    nodo.classList.add("con-emoji");
    nodo.append(avatar.valor);
  } else if (avatar?.tipo === "icono" && ICONOS[avatar.valor]) {
    nodo.classList.add("con-icono");
    nodo.append(icono(ICONOS[avatar.valor]));
  } else {
    nodo.append([...nombre][0]?.toUpperCase() ?? "?");
  }
  return nodo;
}

// recorta la foto al centro (cuadrada), la reduce y la regresa como texto base64.
// Asi viaja ligera por el chat (unos 5 KB en vez de varios MB).
export async function procesarFoto(archivo, lado = 96) {
  const imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = lado;
  const corte = Math.min(imagen.width, imagen.height);
  lienzo.getContext("2d").drawImage(imagen, (imagen.width - corte) / 2, (imagen.height - corte) / 2, corte, corte, 0, 0, lado, lado);
  imagen.close?.();

  let calidad = 0.75;
  let url = lienzo.toDataURL("image/jpeg", calidad);
  while (url.length > 20000 && calidad > 0.3) url = lienzo.toDataURL("image/jpeg", (calidad -= 0.15)); // el servidor acepta hasta 24 KB
  return url;
}
