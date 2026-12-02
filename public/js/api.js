// api.js - todas las llamadas al servidor pasan por aqui
export async function api(url, opciones = {}) {
  const respuesta = await fetch(url, { credentials: "same-origin", ...opciones });
  let cuerpo = null;
  try { cuerpo = await respuesta.json(); } catch { /* no venia JSON */ }

  if (respuesta.status === 401 && !url.endsWith("/login")) {
    document.dispatchEvent(new Event("sesion-expirada"));
  }
  if (!respuesta.ok || !cuerpo?.ok) throw new Error(cuerpo?.mensaje || `Error ${respuesta.status}`);
  return cuerpo.datos;
}

export const post = (url, datos) =>
  api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });

export const postFormulario = (url, formData) => api(url, { method: "POST", body: formData });
