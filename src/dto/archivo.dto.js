// archivo.dto.js - un archivo o carpeta del Drive
class ArchivoDTO {
  constructor({ nombre, tamano, esCarpeta, modificado }) {
    this.nombre = nombre;
    this.tamano = tamano;
    this.esCarpeta = esCarpeta;
    this.modificado = modificado;
  }

  static desdeFtp(info) {
    return new ArchivoDTO({
      nombre: info.name,
      tamano: info.size,
      esCarpeta: info.isDirectory,
      modificado: info.modifiedAt ? info.modifiedAt.toISOString() : null,
    });
  }
}

module.exports = ArchivoDTO;
