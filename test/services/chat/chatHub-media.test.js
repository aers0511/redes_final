const assert = require("node:assert/strict");
const { test } = require("node:test");
const ChatHub = require("../../../src/services/chat/chatHub");

const entrar = (hub, nombre) => {
  const mensajes = [];
  const canal = {
    enviar: (mensaje) => mensajes.push(mensaje),
    ip: "127.0.0.1",
    protocolo: "test",
  };
  hub.entrar(nombre, canal);
  return { canal, mensajes };
};

const nota = (hub) =>
  hub.archivos.guardar({
    buffer: Buffer.from("nota"),
    nombre: "nota.webm",
    mime: "audio/webm;codecs=opus",
  });

const ultimoMensaje = (cliente, tipo) =>
  cliente.mensajes.filter((mensaje) => mensaje.tipo === tipo).at(-1);

test("entrega al chat público una referencia única a cada participante conectado", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  const carla = entrar(hub, "carla");
  const meta = nota(hub);

  hub.publico("ana", "", meta);

  const mensajes = [ana, bob, carla].map((cliente) => ultimoMensaje(cliente, "publico"));
  const referencias = mensajes.map((mensaje) => mensaje.adjunto.referencia);
  assert.equal(new Set(referencias).size, 3);
  assert.ok(referencias.every((ref) => hub.archivos.autorizar(meta.id, ref)));
});

test("distribuye la miniatura del video a los participantes junto con su referencia", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  const meta = hub.archivos.guardar({
    buffer: Buffer.from("video"),
    nombre: "nota.webm",
    mime: "video/webm;codecs=vp8,opus",
  });
  const miniatura = "data:image/webp;base64,dGh1bWJuYWls";

  hub.publico("ana", "", { ...meta, miniatura, duracionMs: 2_500, formaOnda: Array(48).fill(20) });

  for (const cliente of [ana, bob]) {
    const adjunto = ultimoMensaje(cliente, "publico").adjunto;
    assert.equal(adjunto.miniatura, miniatura);
    assert.equal(adjunto.duracionMs, 2_500);
    assert.equal(adjunto.formaOnda, undefined);
    assert.ok(hub.archivos.autorizar(meta.id, adjunto.referencia));
  }
});

test("distribuye forma de onda y duración de audio junto con referencias individuales", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  const meta = nota(hub);
  const formaOnda = Array.from({ length: 48 }, (_, indice) => indice * 2);

  hub.publico("ana", "", { ...meta, formaOnda, duracionMs: 1_250, miniatura: "no es de audio" });

  const audioAna = ultimoMensaje(ana, "publico").adjunto;
  const audioBob = ultimoMensaje(bob, "publico").adjunto;
  assert.deepEqual(audioAna.formaOnda, formaOnda);
  assert.deepEqual(audioBob.formaOnda, formaOnda);
  assert.equal(audioAna.duracionMs, 1_250);
  assert.equal(audioBob.duracionMs, 1_250);
  assert.equal(audioAna.miniatura, undefined);
  assert.equal(audioBob.miniatura, undefined);
  assert.notEqual(audioAna.referencia, audioBob.referencia);
});

test("entrega un adjunto privado solo al emisor y al destinatario con referencias distintas", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  const carla = entrar(hub, "carla");
  const meta = nota(hub);

  hub.privado("ana", "bob", "", meta);

  const referenciaAna = ultimoMensaje(ana, "privado").adjunto.referencia;
  const referenciaBob = ultimoMensaje(bob, "privado").adjunto.referencia;
  assert.notEqual(referenciaAna, referenciaBob);
  assert.ok(hub.archivos.autorizar(meta.id, referenciaAna));
  assert.ok(hub.archivos.autorizar(meta.id, referenciaBob));
  assert.equal(carla.mensajes.some((mensaje) => mensaje.adjunto?.id === meta.id), false);
});

test("al salir de un grupo se revoca solo la referencia de quien sale", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  const carla = entrar(hub, "carla");
  const outsider = entrar(hub, "dana");
  hub.crearGrupo("ana", "Equipo", ["bob", "carla"]);
  const grupo = [...hub.grupos.values()][0];
  const meta = nota(hub);

  hub.mensajeGrupo("ana", grupo.id, "", meta);
  const referenciaAna = ultimoMensaje(ana, "grupo").adjunto.referencia;
  const referenciaBob = ultimoMensaje(bob, "grupo").adjunto.referencia;
  const referenciaCarla = ultimoMensaje(carla, "grupo").adjunto.referencia;
  assert.equal(outsider.mensajes.some((mensaje) => mensaje.adjunto?.id === meta.id), false);

  hub.salirGrupo("bob", grupo.id);

  assert.equal(hub.archivos.autorizar(meta.id, referenciaBob), false);
  assert.equal(hub.archivos.autorizar(meta.id, referenciaAna), true);
  assert.equal(hub.archivos.autorizar(meta.id, referenciaCarla), true);
});

test("al vencer la gracia de reconexión se revocan todas las referencias del participante", () => {
  const hub = new ChatHub();
  entrar(hub, "ana");
  const meta = nota(hub);
  const referencia = hub.archivos.crearReferencia(meta.id, "ana", "");
  const setTimeoutOriginal = global.setTimeout;
  let alVencer;
  global.setTimeout = (callback) => {
    alVencer = callback;
    return { unref() {} };
  };

  try {
    hub.salir("ana");
    assert.equal(hub.archivos.autorizar(meta.id, referencia), true);
    alVencer();
  } finally {
    global.setTimeout = setTimeoutOriginal;
  }

  assert.equal(hub.archivos.autorizar(meta.id, referencia), false);
});
