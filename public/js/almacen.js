// almacen.js - localStorage sin que un error (modo privado, cuota llena) tumbe la página
export function leer(clave, porDefecto = null) {
  try {
    const crudo = localStorage.getItem(clave);
    return crudo == null ? porDefecto : JSON.parse(crudo);
  } catch {
    return porDefecto;
  }
}

export function guardar(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin espacio o sin permiso */ }
}

export function borrar(clave) {
  try { localStorage.removeItem(clave); } catch { /* nada */ }
}
