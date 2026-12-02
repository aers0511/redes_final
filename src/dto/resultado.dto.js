// resultado.dto.js - formato unico de respuesta de la API: { ok, mensaje, datos }
class ResultadoDTO {
  constructor(ok, mensaje, datos = null) {
    this.ok = ok;
    this.mensaje = mensaje;
    this.datos = datos;
  }

  static exito(datos = null, mensaje = "ok") { return new ResultadoDTO(true, mensaje, datos); }
  static fallo(mensaje) { return new ResultadoDTO(false, mensaje); }
}

module.exports = ResultadoDTO;
