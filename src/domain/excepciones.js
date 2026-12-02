// excepciones.js - errores propios, cada uno trae su codigo HTTP
class ErrorApp extends Error {
  constructor(mensaje, codigo = 500) {
    super(mensaje);
    this.name = this.constructor.name;
    this.codigo = codigo;
  }
}

class ValidacionError extends ErrorApp {
  constructor(mensaje) { super(mensaje, 400); }
}

class AutenticacionError extends ErrorApp {
  constructor(mensaje) { super(mensaje, 401); }
}

class ProtocoloError extends ErrorApp {
  constructor(mensaje) { super(mensaje, 400); }
}

// cuando falla un servidor externo (FTP, correo)
class ServicioError extends ErrorApp {
  constructor(mensaje) { super(mensaje, 502); }
}

module.exports = { ErrorApp, ValidacionError, AutenticacionError, ProtocoloError, ServicioError };
