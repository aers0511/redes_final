// usuario.js - reglas para el nombre que se usa en el chat
const { ValidacionError } = require("./excepciones");

const PATRON_NOMBRE = /^[\p{L}\p{N}_-]{2,20}$/u;

function validarNombre(nombre) {
  const limpio = String(nombre ?? "").trim();
  if (!PATRON_NOMBRE.test(limpio)) {
    throw new ValidacionError("El nombre debe tener de 2 a 20 letras, números, _ o -");
  }
  return limpio;
}

module.exports = { validarNombre };
