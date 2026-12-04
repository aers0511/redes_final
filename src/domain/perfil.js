// perfil.js - reglas para la foto de perfil (avatar) del chat.
// Un avatar puede ser un emoji, un icono de la lista del cliente o una foto chiquita en base64.
const { ValidacionError } = require("./excepciones");

const MAX_FOTO = 24 * 1024; // la foto ya viene reducida (96x96), asi que 24 KB sobra
const PATRON_FOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const PATRON_ICONO = /^[a-z]{3,12}$/;

// regresa un avatar limpio o lanza ValidacionError (o null si no mandaron nada)
function validarAvatar(avatar) {
  if (avatar == null) return null;
  if (typeof avatar !== "object") throw new ValidacionError("Foto de perfil inválida");

  const { tipo, valor } = avatar;
  const tono = Number.isInteger(avatar.tono) && avatar.tono >= 0 && avatar.tono < 360 ? avatar.tono : null;
  const texto = String(valor ?? "");

  if (tipo === "emoji" && texto.length <= 12 && /\p{Extended_Pictographic}/u.test(texto)) return { tipo, valor: texto, tono };
  if (tipo === "icono" && PATRON_ICONO.test(texto)) return { tipo, valor: texto, tono };
  if (tipo === "foto" && texto.length <= MAX_FOTO && PATRON_FOTO.test(texto)) return { tipo, valor: texto, tono: null };
  throw new ValidacionError("Foto de perfil inválida");
}

module.exports = { validarAvatar };
