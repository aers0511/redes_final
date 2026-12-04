const assert = require("node:assert/strict");
const { test } = require("node:test");
const AlmacenArchivos = require("../../../src/services/chat/almacenArchivos");

const MIME_PERMITIDOS = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "audio/webm",
  "audio/webm;codecs=opus",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "video/webm",
  "video/webm;codecs=vp8,opus",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
];

const guardar = (almacen, mime = "audio/webm;codecs=opus", contenido = "nota") =>
  almacen.guardar({ buffer: Buffer.from(contenido), nombre: "nota", mime });

test("conserva solo MIME explícitos para imágenes y reproducción multimedia", () => {
  const almacen = new AlmacenArchivos();

  for (const mime of MIME_PERMITIDOS) {
    const meta = guardar(almacen, mime);
    assert.equal(almacen.obtener(meta.id).mime, mime);
  }

  const meta = guardar(almacen, "audio/x-desconocido");
  assert.equal(almacen.obtener(meta.id).mime, "application/octet-stream");
});

test("una referencia autoriza únicamente el archivo al que pertenece", () => {
  const almacen = new AlmacenArchivos();
  const primero = guardar(almacen);
  const segundo = guardar(almacen);
  const referencia = almacen.crearReferencia(primero.id, "ana", "g:1");

  assert.equal(almacen.autorizar(primero.id, referencia), true);
  assert.equal(almacen.autorizar(segundo.id, referencia), false);
  assert.equal(almacen.autorizar(primero.id, "referencia-invalida"), false);
});

test("revoca las referencias de una persona y conversación sin afectar a otras", () => {
  const almacen = new AlmacenArchivos();
  const meta = guardar(almacen);
  const anaGrupoUno = almacen.crearReferencia(meta.id, "ana", "g:1");
  const anaGrupoDos = almacen.crearReferencia(meta.id, "ana", "g:2");
  const luisGrupoUno = almacen.crearReferencia(meta.id, "luis", "g:1");

  assert.equal(almacen.revocarParticipante("ana", "g:1"), 1);
  assert.equal(almacen.autorizar(meta.id, anaGrupoUno), false);
  assert.equal(almacen.autorizar(meta.id, anaGrupoDos), true);
  assert.equal(almacen.autorizar(meta.id, luisGrupoUno), true);
});

test("el archivo multimedia se libera cuando se revoca su última referencia", () => {
  const almacen = new AlmacenArchivos();
  const meta = guardar(almacen);
  const ana = almacen.crearReferencia(meta.id, "ana", "");
  const luis = almacen.crearReferencia(meta.id, "luis", "");

  assert.equal(almacen.revocarReferencia(meta.id, ana), true);
  assert.ok(almacen.obtener(meta.id));
  assert.equal(almacen.revocarReferencia(meta.id, luis), true);
  assert.equal(almacen.obtener(meta.id), null);
});

test("una referencia vencida deja de autorizar y libera el archivo", () => {
  const almacen = new AlmacenArchivos();
  const meta = guardar(almacen);
  const referencia = almacen.crearReferencia(meta.id, "ana", "");
  almacen.archivos.get(meta.id).expira = Date.now() - 1;

  assert.equal(almacen.autorizar(meta.id, referencia), false);
  assert.equal(almacen.obtener(meta.id), null);
  assert.equal(almacen.total, 0);
});

test("si se agota la cuota rechaza el archivo nuevo y conserva los ya referenciados", () => {
  const almacen = new AlmacenArchivos();
  const meta = guardar(almacen);
  const referencia = almacen.crearReferencia(meta.id, "ana", "");
  almacen.total = 200 * 1024 * 1024;

  assert.throws(
    () => guardar(almacen, "audio/webm;codecs=opus", "nuevo"),
    /almacenamiento|espacio|límite/i
  );
  assert.ok(almacen.obtener(meta.id));
  assert.equal(almacen.autorizar(meta.id, referencia), true);
});
