// authController.js - login, logout y revisar sesion
const { DURACION_MS } = require("../services/auth/authService");
const { AutenticacionError, ErrorApp } = require("../domain/excepciones");

const COOKIE = "ns_sesion";
const MAX_INTENTOS = 5;
const VENTANA_MS = 60 * 1000;

const leerCookie = (req, nombre) => {
  const cookies = (req.headers.cookie || "").split(";");
  for (const c of cookies) {
    const [clave, ...valor] = c.trim().split("=");
    if (clave === nombre) return valor.join("=");
  }
  return null;
};

class AuthController {
  constructor(auth) {
    this.auth = auth;
    this.intentos = new Map(); // ip -> { cuenta, desde } para frenar adivinar la clave
  }

  login = async (req, res) => {
    this._limitarIntentos(req.ip);
    if (!this.auth.claveCorrecta(req.body?.clave ?? "")) {
      throw new AutenticacionError("Clave incorrecta");
    }
    res.cookie(COOKIE, this.auth.crearToken(), {
      httpOnly: true,
      sameSite: "strict",
      secure: req.secure, // true cuando entra por https (nginx manda X-Forwarded-Proto)
      maxAge: DURACION_MS,
    });
    return null;
  };

  logout = async (req, res) => {
    res.clearCookie(COOKIE);
    return null;
  };

  sesion = async () => null; // si llega aqui es porque el middleware ya valido la cookie

  // middleware que protege las rutas privadas
  requiereSesion = (req, res, next) => {
    if (this.auth.tokenValido(leerCookie(req, COOKIE))) return next();
    res.status(401).json({ ok: false, mensaje: "Inicia sesión para continuar", datos: null });
  };

  _limitarIntentos(ip) {
    const ahora = Date.now();
    const registro = this.intentos.get(ip);
    if (!registro || ahora - registro.desde > VENTANA_MS) {
      this.intentos.set(ip, { cuenta: 1, desde: ahora });
      return;
    }
    registro.cuenta += 1;
    if (registro.cuenta > MAX_INTENTOS) throw new ErrorApp("Demasiados intentos, espera un minuto", 429);
  }
}

module.exports = AuthController;
