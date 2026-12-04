const TIPOS_MENSAJE = new Set(["publico", "privado", "grupo"]);

export function mensajesPorLeer(entradas, lector) {
  if (!Array.isArray(entradas) || typeof lector !== "string" || !lector) return [];
  const claveLector = lector.toLowerCase();
  const ids = new Set();

  for (const entrada of entradas) {
    const mensaje = entrada?.msg;
    if (entrada?.sistema || !mensaje || !TIPOS_MENSAJE.has(mensaje.tipo) ||
        typeof mensaje.origen !== "string" || mensaje.origen.toLowerCase() === claveLector ||
        typeof mensaje.mensajeId !== "string" || !mensaje.mensajeId) continue;
    ids.add(mensaje.mensajeId);
    if (ids.size === 200) break;
  }

  return [...ids];
}

export function aplicarEstadoLectura(historial, mensajeId, estado, lector) {
  if (!(historial instanceof Map) || typeof mensajeId !== "string" || !mensajeId ||
      !["pendiente", "leido"].includes(estado) || typeof lector !== "string" || !lector) return false;
  const claveLector = lector.toLowerCase();

  for (const entradas of historial.values()) {
    if (!Array.isArray(entradas)) continue;
    const entrada = entradas.find((item) =>
      item?.msg?.mensajeId === mensajeId &&
      typeof item.msg.origen === "string" &&
      item.msg.origen.toLowerCase() === claveLector
    );
    if (!entrada || entrada.msg.estadoLectura === estado) continue;
    entrada.msg.estadoLectura = estado;
    return true;
  }

  return false;
}
