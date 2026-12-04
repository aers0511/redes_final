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

const ultimo = (cliente, tipo) =>
  cliente.mensajes.filter((mensaje) => mensaje.tipo === tipo).at(-1);

test("asigna un id y deja pendiente un mensaje público no leído", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");

  hub.publico("ana", "Hola");

  const mensaje = ultimo(bob, "publico");
  assert.match(mensaje.mensajeId, /^[0-9a-f-]{36}$/i);
  assert.equal(mensaje.estadoLectura, "pendiente");
  assert.equal(ultimo(ana, "publico").mensajeId, mensaje.mensajeId);
});

test("espera a todos los destinatarios conectados de un grupo", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  const carla = entrar(hub, "carla");
  hub.crearGrupo("ana", "Equipo", ["bob", "carla"]);
  const grupo = [...hub.grupos.values()][0];

  hub.mensajeGrupo("ana", grupo.id, "Hola equipo");
  const mensaje = ultimo(bob, "grupo");

  hub.marcarLeidos("bob", [mensaje.mensajeId]);
  assert.equal(ultimo(ana, "grupo").estadoLectura, "pendiente");

  hub.marcarLeidos("carla", [mensaje.mensajeId]);
  assert.equal(ultimo(ana, "estado_lectura").mensajeId, mensaje.mensajeId);
  assert.equal(ultimo(ana, "estado_lectura").estadoLectura, "leido");
});

test("no incluye miembros desconectados ni bloqueados en los lectores esperados", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  const carla = entrar(hub, "carla");

  hub.bloquear("ana", "bob");
  hub.publico("ana", "Hola");
  const mensaje = ultimo(carla, "publico");

  assert.equal(bob.mensajes.some((item) => item.tipo === "publico"), false);
  assert.throws(() => hub.marcarLeidos("bob", [mensaje.mensajeId]), /no puedes marcar/i);
  hub.marcarLeidos("carla", [mensaje.mensajeId]);
  assert.equal(ultimo(ana, "estado_lectura").estadoLectura, "leido");

  const offlineHub = new ChatHub();
  const emisor = entrar(offlineHub, "emisor");
  const desconectado = entrar(offlineHub, "desconectado");
  offlineHub.salir("desconectado");
  offlineHub.publico("emisor", "Mensaje en vivo");
  const pendiente = ultimo(emisor, "publico");

  assert.equal(desconectado.mensajes.some((item) => item.mensajeId === pendiente.mensajeId), false);
  assert.equal(pendiente.estadoLectura, "pendiente");
  assert.throws(() => offlineHub.marcarLeidos("desconectado", [pendiente.mensajeId]), /no puedes marcar/i);
});

test("espera solo al destinatario conectado de un mensaje privado", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  const carla = entrar(hub, "carla");

  hub.privado("ana", "bob", "Hola");
  const mensaje = ultimo(bob, "privado");

  assert.equal(carla.mensajes.some((item) => item.tipo === "privado"), false);
  hub.marcarLeidos("bob", [mensaje.mensajeId]);
  assert.equal(ultimo(ana, "estado_lectura").estadoLectura, "leido");
});

test("mantiene pendiente un mensaje sin destinatarios conectados", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");

  hub.publico("ana", "Solo en la conversación");

  const mensaje = ultimo(ana, "publico");
  assert.equal(mensaje.estadoLectura, "pendiente");
  assert.equal(ana.mensajes.some((item) => item.tipo === "estado_lectura"), false);
  assert.throws(() => hub.marcarLeidos("ana", [mensaje.mensajeId]), /no puedes marcar/i);
});

test("ignora confirmaciones duplicadas y rechaza confirmaciones de no destinatarios", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  entrar(hub, "carla");
  hub.bloquear("ana", "carla");
  hub.publico("ana", "Hola");
  const mensaje = ultimo(bob, "publico");

  assert.throws(() => hub.marcarLeidos("carla", [mensaje.mensajeId]), /no puedes marcar/i);
  hub.marcarLeidos("bob", [mensaje.mensajeId, mensaje.mensajeId]);
  hub.marcarLeidos("bob", [mensaje.mensajeId]);

  assert.equal(ana.mensajes.filter((item) => item.tipo === "estado_lectura").length, 1);
  assert.equal(ultimo(ana, "estado_lectura").estadoLectura, "leido");
});

test("quita del conjunto esperado a quien sale del grupo sin marcar leído al quedar vacía la audiencia", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  entrar(hub, "bob");
  entrar(hub, "carla");
  hub.crearGrupo("ana", "Equipo", ["bob", "carla"]);
  const grupo = [...hub.grupos.values()][0];
  hub.mensajeGrupo("ana", grupo.id, "Pendiente");
  const mensaje = ultimo(ana, "grupo");

  hub.salirGrupo("bob", grupo.id);
  hub.salirGrupo("carla", grupo.id);

  assert.equal(ultimo(ana, "estado_lectura")?.mensajeId, undefined);
  assert.throws(() => hub.marcarLeidos("bob", [mensaje.mensajeId]), /no puedes marcar/i);
});

test("quita del conjunto esperado a quien vence su gracia de reconexión", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  entrar(hub, "bob");
  const carla = entrar(hub, "carla");
  hub.crearGrupo("ana", "Equipo", ["bob", "carla"]);
  const grupo = [...hub.grupos.values()][0];
  hub.publico("ana", "Público");
  hub.mensajeGrupo("ana", grupo.id, "Grupo");
  const publico = ultimo(carla, "publico");
  const mensajeGrupo = ultimo(carla, "grupo");
  let vencer;
  const originalSetTimeout = global.setTimeout;
  global.setTimeout = (callback) => {
    vencer = callback;
    return { unref() {} };
  };

  try {
    hub.salir("bob");
  } finally {
    global.setTimeout = originalSetTimeout;
  }

  hub.marcarLeidos("carla", [publico.mensajeId, mensajeGrupo.mensajeId]);
  assert.equal(ultimo(ana, "estado_lectura"), undefined);
  vencer();

  const estados = ana.mensajes
    .filter((item) => item.tipo === "estado_lectura")
    .map((item) => [item.mensajeId, item.estadoLectura]);
  assert.deepEqual(estados, [
    [publico.mensajeId, "leido"],
    [mensajeGrupo.mensajeId, "leido"],
  ]);
  assert.throws(() => hub.marcarLeidos("bob", [publico.mensajeId]), /no puedes marcar/i);
});

test("reenvía al emisor el estado actualizado al reconectarse", () => {
  const hub = new ChatHub();
  const ana = entrar(hub, "ana");
  const bob = entrar(hub, "bob");
  hub.publico("ana", "Hola");
  const mensaje = ultimo(bob, "publico");
  hub.marcarLeidos("bob", [mensaje.mensajeId]);

  hub.salir("ana");
  const reconectada = entrar(hub, "ana");
  hub.enviarEstadosLecturaA("ana");

  assert.equal(ultimo(reconectada, "estado_lectura").mensajeId, mensaje.mensajeId);
  assert.equal(ultimo(reconectada, "estado_lectura").estadoLectura, "leido");
});
