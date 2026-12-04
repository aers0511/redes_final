const assert = require("node:assert/strict");
const express = require("express");
const { test } = require("node:test");
const ChatController = require("../../src/controllers/chatController");
const { ValidacionError } = require("../../src/domain/excepciones");
const ChatHub = require("../../src/services/chat/chatHub");
const crearRutas = require("../../src/routes");

const crearMedio = (hub, mime = "audio/webm;codecs=opus") => {
  const meta = hub.archivos.guardar({ buffer: Buffer.from("media"), nombre: "nota.webm", mime });
  const referencia = mime.startsWith("audio/") || mime.startsWith("video/")
    ? hub.archivos.crearReferencia(meta.id, "ana", "")
    : null;
  return { meta, referencia };
};

const respuestaFalsa = () => ({
  cabeceras: {},
  setHeader(nombre, valor) { this.cabeceras[nombre.toLowerCase()] = valor; },
  attachment(nombre) { this.setHeader("Content-Disposition", `attachment; filename="${nombre}"`); },
  end(buffer) { this.buffer = buffer; },
});

const crearApp = (controller) => {
  const app = express();
  app.use("/api", crearRutas({
    authController: { requiereSesion: (_req, _res, next) => next() },
    correoController: {},
    driveController: {},
    chatController: controller,
    logsController: { flujo: (_req, res) => res.end() },
    logs: {},
  }));
  return app;
};

test("sirve audio autorizado en línea sin cachear la referencia revocable", async () => {
  const hub = new ChatHub();
  const controller = new ChatController(hub);
  const { meta, referencia } = crearMedio(hub);
  const res = respuestaFalsa();

  await controller.descargarArchivo({ params: { id: meta.id }, query: { referencia } }, res);

  assert.equal(res.cabeceras["content-type"], meta.mime);
  assert.equal(res.cabeceras["content-disposition"], "inline");
  assert.equal(res.cabeceras["cache-control"], "no-store");
  assert.equal(res.cabeceras["x-content-type-options"], "nosniff");
  assert.deepEqual(res.buffer, Buffer.from("media"));
});

test("sirve videos por fragmentos HTTP Range para permitir buscar y reanudar", async () => {
  const hub = new ChatHub();
  const controller = new ChatController(hub);
  const meta = hub.archivos.guardar({ buffer: Buffer.from("0123456789"), nombre: "nota.mp4", mime: "video/mp4" });
  const referencia = hub.archivos.crearReferencia(meta.id, "ana", "");
  const res = respuestaFalsa();

  await controller.descargarArchivo({ params: { id: meta.id }, query: { referencia }, headers: { range: "bytes=2-5" } }, res);

  assert.equal(res.statusCode, 206);
  assert.equal(res.cabeceras["accept-ranges"], "bytes");
  assert.equal(res.cabeceras["content-range"], "bytes 2-5/10");
  assert.equal(res.cabeceras["content-length"], "4");
  assert.equal(res.buffer.toString(), "2345");
});

test("rechaza referencias multimedia ausentes, inválidas o revocadas", async () => {
  const hub = new ChatHub();
  const controller = new ChatController(hub);
  const { meta, referencia } = crearMedio(hub);
  const res = respuestaFalsa();

  await assert.rejects(
    controller.descargarArchivo({ params: { id: meta.id }, query: {} }, res),
    ValidacionError
  );
  await assert.rejects(
    controller.descargarArchivo({ params: { id: meta.id }, query: { referencia: "incorrecta" } }, res),
    ValidacionError
  );
  hub.archivos.revocarReferencia(meta.id, referencia);
  await assert.rejects(
    controller.descargarArchivo({ params: { id: meta.id }, query: { referencia } }, res),
    ValidacionError
  );
});

test("mantiene la descarga actual para adjuntos que no son audio ni video", async () => {
  const hub = new ChatHub();
  const controller = new ChatController(hub);
  const { meta } = crearMedio(hub, "application/pdf");
  const res = respuestaFalsa();

  await controller.descargarArchivo({ params: { id: meta.id }, query: {} }, res);

  assert.equal(res.cabeceras["content-type"], "application/octet-stream");
  assert.match(res.cabeceras["content-disposition"], /^attachment;/);
});

test("la ruta DELETE revoca la referencia correcta y no una referencia de otro archivo", async () => {
  const hub = new ChatHub();
  const controller = new ChatController(hub);
  const primero = crearMedio(hub);
  const segundo = crearMedio(hub);
  const server = crearApp(controller).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  try {
    const url = `http://127.0.0.1:${port}/api/chat/archivo`;
    const incorrecta = await fetch(`${url}/${segundo.meta.id}/referencia/${primero.referencia}`, { method: "DELETE" });
    assert.equal(incorrecta.status, 400);
    assert.equal(hub.archivos.autorizar(primero.meta.id, primero.referencia), true);

    const correcta = await fetch(`${url}/${primero.meta.id}/referencia/${primero.referencia}`, { method: "DELETE" });
    assert.equal(correcta.status, 200);
    assert.equal(hub.archivos.autorizar(primero.meta.id, primero.referencia), false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
