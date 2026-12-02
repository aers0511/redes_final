// authService.js - login simple con una clave compartida y cookie firmada (HMAC)
const crypto = require("crypto");

const DURACION_MS = 8 * 60 * 60 * 1000; // 8 horas

const hash = (texto) => crypto.createHash("sha256").update(String(texto)).digest();

class AuthService {
  constructor({ clave, secreto }) {
    this.clave = clave;
    this.secreto = secreto;
  }

  claveCorrecta(intento) {
    // comparamos hashes con timingSafeEqual para no filtrar nada por el tiempo de respuesta
    return crypto.timingSafeEqual(hash(intento), hash(this.clave));
  }

  crearToken() {
    const expira = Date.now() + DURACION_MS;
    return `${expira}.${this._firmar(expira)}`;
  }

  tokenValido(token) {
    if (!token) return false;
    const [expira, firma] = token.split(".");
    if (!firma) return false;

    const esperada = this._firmar(expira);
    if (firma.length !== esperada.length) return false;
    const coincide = crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada));
    return coincide && Number(expira) > Date.now();
  }

  _firmar(texto) {
    return crypto.createHmac("sha256", this.secreto).update(String(texto)).digest("hex");
  }
}

module.exports = { AuthService, DURACION_MS };
