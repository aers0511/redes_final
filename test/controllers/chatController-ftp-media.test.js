const assert = require("node:assert/strict");
const { test } = require("node:test");
const ChatController = require("../../src/controllers/chatController");
const AlmacenArchivos = require("../../src/services/chat/almacenArchivos");

const crearFtpFalso = () => {
  const archivos = new Map();
  return {
    async crearCarpeta() {},
    async subir(buffer, carpeta, nombre) { archivos.set(`${carpeta}/${nombre}`, Buffer.from(buffer)); },
    async leerBuffer(ruta) { return Buffer.from(archivos.get(ruta)); },
    async descargar(ruta, salida, inicio = 0) { salida.end(Buffer.from(archivos.get(ruta)).subarray(inicio)); },
  };
};
const crearRespuesta = () => ({
  headers: {}, chunks: [], statusCode: 200,
  setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
  status(c) { this.statusCode = c; return this; },
  write(chunk, callback) { this.chunks.push(Buffer.from(chunk)); callback?.(); return true; },
  end(chunk) { if (chunk) this.chunks.push(Buffer.from(chunk)); this.ended = true; },
  destroy(error) { this.destroyed = true; this.error = error; },
  attachment(nombre) { this.setHeader("Content-Disposition", `attachment; filename="${nombre}"`); },
  get buffer() { return Buffer.concat(this.chunks); },
});

test("sirve video desde FTP con HTTP Range para permitir previsualización y búsqueda", async () => {
  const ftp = crearFtpFalso();
  const archivos = new AlmacenArchivos(ftp, "secreto-test");
  const meta = await archivos.guardar({ buffer: Buffer.from("0123456789"), nombre: "video.mp4", mime: "video/mp4" });
  const referencia = archivos.crearReferencia(meta.id, "ana", "u:ana:bob");
  const controller = new ChatController({ archivos }, ftp);
  const res = crearRespuesta();

  await controller.descargarArchivo({ params: { id: meta.id }, query: { referencia }, headers: { range: "bytes=2-5" } }, res);

  assert.equal(res.statusCode, 206);
  assert.equal(res.headers["content-range"], "bytes 2-5/10");
  assert.equal(res.headers["content-length"], 4);
  assert.equal(res.buffer.toString(), "2345");
});
