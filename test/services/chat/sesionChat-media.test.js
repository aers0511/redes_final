const assert = require("node:assert/strict");
const { test } = require("node:test");
const ChatHub = require("../../../src/services/chat/chatHub");
const SesionChat = require("../../../src/services/chat/sesionChat");

test("rechaza miniaturas de video que no sean WebP base64 no vacío", () => {
  const hub = new ChatHub();
  const mensajes = [];
  const sesion = new SesionChat(hub, {
    enviar: (mensaje) => mensajes.push(mensaje),
    ip: "127.0.0.1",
    protocolo: "test",
  });
  sesion.recibir({ nombre: "ana" });
  const meta = hub.archivos.guardar({
    buffer: Buffer.from("video"),
    nombre: "nota.webm",
    mime: "video/webm",
  });

  for (const miniatura of ["https://example.test/thumbnail.webp", "data:image/webp;base64,"]) {
    sesion.recibir({ tipo: "publico", adjunto: { id: meta.id, miniatura } });
    assert.equal(mensajes.at(-1).tipo, "error");
    assert.match(mensajes.at(-1).texto, /miniatura.*no es válida/i);
  }
});

test("rechaza forma de onda y duración mal formadas o incompatibles con el MIME", () => {
  const hub = new ChatHub();
  const mensajes = [];
  const sesion = new SesionChat(hub, {
    enviar: (mensaje) => mensajes.push(mensaje),
    ip: "127.0.0.1",
    protocolo: "test",
  });
  sesion.recibir({ nombre: "ana" });
  const audio = hub.archivos.guardar({
    buffer: Buffer.from("audio"),
    nombre: "nota.webm",
    mime: "audio/webm",
  });
  const video = hub.archivos.guardar({
    buffer: Buffer.from("video"),
    nombre: "nota.webm",
    mime: "video/webm",
  });
  const imagen = hub.archivos.guardar({
    buffer: Buffer.from("imagen"),
    nombre: "foto.webp",
    mime: "image/webp",
  });
  const formaOnda = Array(48).fill(35);
  const invalidos = [
    { id: audio.id, formaOnda: formaOnda.slice(1), duracionMs: 1_000 },
    { id: audio.id, formaOnda: [...formaOnda.slice(0, 47), 100.5], duracionMs: 1_000 },
    { id: audio.id, formaOnda, duracionMs: 300_001 },
    { id: video.id, formaOnda, duracionMs: 1_000 },
    { id: video.id, duracionMs: 30_001 },
    { id: imagen.id, duracionMs: 1_000 },
  ];

  for (const adjunto of invalidos) {
    sesion.recibir({ tipo: "publico", adjunto });
    assert.equal(mensajes.at(-1).tipo, "error");
    assert.match(mensajes.at(-1).texto, /metadatos|forma de onda|duración/i);
  }
});
