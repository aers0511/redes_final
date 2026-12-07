
// ftpService.js - el "Drive": cada operación abre una conexión FTP, hace su trabajo y la cierra.
const ftp = require("basic-ftp");
const fs = require("fs");
const path = require("path");
const { Readable, Writable } = require("stream");
const ArchivoDTO = require("../../dto/archivo.dto");
const { ErrorApp, ValidacionError, ServicioError } = require("../../domain/excepciones");

const CARACTERES_PROHIBIDOS = /[\r\n\0]/;

class FtpService {
  constructor(config, raiz = "/") {
    this.config = config;
    if (CARACTERES_PROHIBIDOS.test(String(raiz))) {
      throw new ValidacionError("Raíz FTP no permitida");
    }
    this.raiz = path.posix.normalize("/" + String(raiz || "/").replace(/^\/+/, ""));
  }

  listar(ruta) {
    const destino = this._limpiarRuta(ruta);
    return this._usar(async (cliente) => {
      const archivos = (await cliente.list(destino)).map(ArchivoDTO.desdeFtp);
      return archivos.sort((a, b) => b.esCarpeta - a.esCarpeta || a.nombre.localeCompare(b.nombre));
    });
  }

  subir(buffer, rutaCarpeta, nombre) {
    const destino = path.posix.join(this._limpiarRuta(rutaCarpeta), this._limpiarNombre(nombre));
    return this._usar((cliente) => cliente.uploadFrom(Readable.from([buffer]), destino));
  }

  anexar(buffer, rutaCarpeta, nombre) {
    const destino = path.posix.join(this._limpiarRuta(rutaCarpeta), this._limpiarNombre(nombre));
    return this._usar((cliente) => cliente.appendFrom(Readable.from([buffer]), destino));
  }

  descargar(ruta, salida, inicio = 0) {
    const origen = this._limpiarRuta(ruta);
    return this._usar((cliente) => cliente.downloadTo(salida, origen, inicio));
  }

  tamano(ruta) {
    const origen = this._limpiarRuta(ruta);
    return this._usar((cliente) => cliente.size(origen));
  }

  leerBuffer(ruta, maximo = 64 * 1024) {
    const origen = this._limpiarRuta(ruta);
    return this._usar(async (cliente) => {
      const partes = [];
      let total = 0;
      const salida = new Writable({
        write(chunk, encoding, callback) {
          total += chunk.length;
          if (total > maximo) {
            return callback(new Error("El archivo de metadatos supera el tamaño permitido"));
          }
          partes.push(Buffer.from(chunk));
          callback();
        },
      });
      await cliente.downloadTo(salida, origen);
      return Buffer.concat(partes);
    });
  }

  vista(ruta, salida, maximo, alListo) {
    const origen = this._limpiarRuta(ruta);
    return this._usar(async (cliente) => {
      const tamano = await cliente.size(origen);
      if (tamano > maximo) {
        throw new ValidacionError("El archivo es demasiado grande para previsualizarlo");
      }
      alListo(tamano);
      await cliente.downloadTo(salida, origen);
    });
  }

  crearCarpeta(rutaPadre, nombre) {
    const destino = path.posix.join(this._limpiarRuta(rutaPadre), this._limpiarNombre(nombre));
    return this._usar((cliente) => cliente.ensureDir(destino));
  }

  renombrar(ruta, nombre) {
    const origen = this._limpiarRuta(ruta);
    const nombreOriginal = path.posix.basename(origen);
    if (!nombreOriginal) {
      throw new ValidacionError("No se puede renombrar la raíz");
    }

    const nombreNuevo = this._limpiarNombre(nombre);

    return this._usar(async (cliente) => {
      const carpeta = path.posix.dirname(origen);
      const archivos = await cliente.list(carpeta);
      const original = archivos.find((archivo) => archivo.name === nombreOriginal);
      if (!original) {
        throw new ValidacionError("El archivo o carpeta ya no existe");
      }

      const extension = original.isDirectory ? "" : path.posix.extname(nombreOriginal);
      const nombreDestino = nombreNuevo + extension;
      const destino = path.posix.join(carpeta, nombreDestino);

      if (destino === origen) {
        throw new ValidacionError("Ya tiene ese nombre");
      }
      if (archivos.some((archivo) => archivo.name === nombreDestino)) {
        throw new ValidacionError("Ya existe un archivo o carpeta con ese nombre");
      }

      return cliente.rename(origen, destino);
    });
  }

  borrar(ruta, esCarpeta) {
    const destino = this._limpiarRuta(ruta);
    if (destino === "/") {
      throw new ValidacionError("No se puede borrar la raíz");
    }
    return this._usar((cliente) =>
      esCarpeta ? cliente.removeDir(destino) : cliente.remove(destino)
    );
  }

  async _usar(accion) {
    const cliente = new ftp.Client(15000);

    try {
      // El certificado de Azure se utiliza como CA de confianza.
      // Si no se configura FTP_CA_FILE, Node conserva su almacén
      // normal de certificados de confianza.
      const secureOptions = this.config.caFile
        ? { ca: fs.readFileSync(this.config.caFile) }
        : undefined;

      await cliente.access({
        host: this.config.host,
        port: this.config.puerto,
        user: this.config.usuario,
        password: this.config.password,
        secure: this.config.secure,
        secureOptions,
      });

      // Cada instancia queda confinada a su propia carpeta del FTP.
      if (this.raiz !== "/") {
        await cliente.ensureDir(this.raiz);
      }

      return await accion(cliente);
    } catch (error) {
      if (error instanceof ErrorApp) throw error;
      throw new ServicioError(`Error con el servidor FTP: ${error.message}`);
    } finally {
      cliente.close();
    }
  }

  _limpiarRuta(ruta = "/") {
    if (CARACTERES_PROHIBIDOS.test(ruta)) {
      throw new ValidacionError("Ruta no permitida");
    }

    const relativa = path.posix.normalize("/" + String(ruta).replace(/^\/+/, ""));
    if (this.raiz === "/") return relativa;

    return path.posix.join(this.raiz, relativa.replace(/^\/+/, ""));
  }

  _limpiarNombre(nombre = "") {
    const limpio = path.posix.basename(String(nombre).trim());
    if (!limpio || limpio === "." || limpio === ".." || CARACTERES_PROHIBIDOS.test(limpio)) {
      throw new ValidacionError("Nombre no permitido");
    }
    return limpio;
  }
}

module.exports = FtpService;
