const assert = require("node:assert/strict");
const { test } = require("node:test");
const AlmacenArchivos = require("../../../src/services/chat/almacenArchivos");

const crearFtpFalso = () => {
  const archivos = new Map();
  return {
    archivos,
    async crearCarpeta() {},
    async subir(buffer, carpeta, nombre) { archivos.set(`${carpeta}/${nombre}`, Buffer.from(buffer)); },
    async leerBuffer(ruta) {
      const archivo = archivos.get(ruta);
      if (!archivo) throw new Error("550 File not found");
      return Buffer.from(archivo);
    },
  };
};

test("guarda binario y metadatos en FTP y permite validar referencias desde otra instancia", async () => {
  const ftp = crearFtpFalso();
  const secreto = "secreto-de-prueba-largo";
  const primero = new AlmacenArchivos(ftp, secreto);
  const meta = await primero.guardar({ buffer: Buffer.from("video de prueba"), nombre: "nota.mp4", mime: "video/mp4" });
  const token = primero.crearReferencia(meta.id, "ana", "u:ana:bob");

  const segundo = new AlmacenArchivos(ftp, secreto);
  const recuperado = await segundo.obtener(meta.id);
  assert.equal(recuperado.nombre, "nota.mp4");
  assert.equal(recuperado.mime, "video/mp4");
  assert.equal(recuperado.tamano, Buffer.byteLength("video de prueba"));
  assert.equal(segundo.autorizar(meta.id, token), true);
  assert.equal(segundo.autorizar("000000000000000000000000", token), false);
  assert.equal(new AlmacenArchivos(ftp, "otro-secreto").autorizar(meta.id, token), false);
});
