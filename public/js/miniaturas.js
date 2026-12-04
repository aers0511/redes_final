// miniaturas.js - tipo de archivo, miniaturas de imagenes y vista previa de texto del Drive.
// Cada vista previa abre una conexion FTP en el servidor, asi que se piden de pocas en pocas
// (cola de MAX_A_LA_VEZ) y solo las que aparecen en pantalla.
const IMAGENES = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"]);
const TEXTOS = new Set(["txt", "md", "json", "csv", "log", "xml", "yml", "yaml", "js", "css", "html", "py", "java", "sql", "ini", "env"]);
const COLORES = [
  [["pdf"], "#e5484d"],
  [["doc", "docx", "odt", "rtf"], "#3b82f6"],
  [["xls", "xlsx", "ods", "csv"], "#16a34a"],
  [["ppt", "pptx", "odp"], "#f97316"],
  [["zip", "rar", "7z", "gz", "tar", "tgz"], "#a16207"],
  [["mp3", "wav", "ogg", "flac", "m4a"], "#a855f7"],
  [["mp4", "mov", "avi", "mkv", "webm"], "#ec4899"],
  [["svg", "ai", "psd", "fig"], "#0ea5e9"],
];
const MAX_A_LA_VEZ = 3;
const MAX_CACHE = 300;

export const extensionDe = (nombre) => {
  const i = nombre.lastIndexOf(".");
  return i > 0 ? nombre.slice(i + 1).toLowerCase() : "";
};

export function tipoDe(nombre) {
  const ext = extensionDe(nombre);
  const color = COLORES.find(([lista]) => lista.includes(ext))?.[1] ?? (TEXTOS.has(ext) ? "#64748b" : "#8b93a7");
  return {
    etiqueta: (ext || "archivo").slice(0, 4).toUpperCase(),
    color,
    vista: IMAGENES.has(ext) ? "imagen" : TEXTOS.has(ext) ? "texto" : null,
  };
}

const urlVista = (ruta) => `/api/drive/vista?ruta=${encodeURIComponent(ruta)}`;

/* ---------- cola de peticiones ---------- */

let enCurso = 0;
const espera = [];
function encolar(tarea) {
  return new Promise((resolver, rechazar) => {
    espera.push({ tarea, resolver, rechazar });
    siguiente();
  });
}
function siguiente() {
  while (enCurso < MAX_A_LA_VEZ && espera.length) {
    const { tarea, resolver, rechazar } = espera.shift();
    enCurso++;
    tarea().then(resolver, rechazar).finally(() => { enCurso--; siguiente(); });
  }
}

/* ---------- cache ---------- */

const cache = new Map(); // clave -> promesa de URL (imagen) o de texto
function recordar(clave, promesa) {
  cache.set(clave, promesa);
  if (cache.size > MAX_CACHE) {
    const [vieja, valor] = cache.entries().next().value;
    cache.delete(vieja);
    valor.then((v) => typeof v === "string" && v.startsWith("blob:") && URL.revokeObjectURL(v)).catch(() => {});
  }
  promesa.catch(() => cache.delete(clave)); // un fallo se puede reintentar
  return promesa;
}

// devuelve una URL blob con una imagen chica (240 px de ancho) lista para <img>
export function miniatura(ruta, modificado) {
  const clave = `min|${ruta}|${modificado}`;
  return cache.get(clave) ?? recordar(clave, encolar(async () => {
    const respuesta = await fetch(urlVista(ruta), { credentials: "same-origin" });
    if (!respuesta.ok) throw new Error("sin vista");
    const blob = await respuesta.blob();
    try {
      const bmp = await createImageBitmap(blob, { resizeWidth: 240, resizeQuality: "medium" });
      const lienzo = document.createElement("canvas");
      lienzo.width = bmp.width;
      lienzo.height = bmp.height;
      lienzo.getContext("2d").drawImage(bmp, 0, 0);
      bmp.close?.();
      const chica = await new Promise((r) => lienzo.toBlob(r, "image/jpeg", 0.75));
      return URL.createObjectURL(chica ?? blob);
    } catch {
      return URL.createObjectURL(blob); // el navegador no pudo reducirla: se usa tal cual
    }
  }));
}

// primeras lineas de un archivo de texto
export function fragmentoTexto(ruta, modificado) {
  const clave = `txt|${ruta}|${modificado}`;
  return cache.get(clave) ?? recordar(clave, encolar(async () => {
    const respuesta = await fetch(urlVista(ruta), { credentials: "same-origin" });
    if (!respuesta.ok) throw new Error("sin vista");
    return (await respuesta.text()).slice(0, 400);
  }));
}

// imagen completa o texto completo para la ventana de vista previa (sin cola ni cache: es una sola)
export async function contenidoCompleto(ruta, vista) {
  const respuesta = await fetch(urlVista(ruta), { credentials: "same-origin" });
  if (!respuesta.ok) {
    let mensaje = "No se pudo cargar la vista previa";
    try { mensaje = (await respuesta.json()).mensaje || mensaje; } catch { /* sin json */ }
    throw new Error(mensaje);
  }
  return vista === "imagen" ? URL.createObjectURL(await respuesta.blob()) : respuesta.text();
}

// carga la miniatura solo cuando el elemento entra en pantalla
let observador = null;
export function alAparecer(nodo, accion, raiz) {
  observador ??= new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      observador.unobserve(e.target);
      e.target._accion?.();
    }
  }, { root: raiz, rootMargin: "120px" });
  nodo._accion = accion;
  observador.observe(nodo);
}
