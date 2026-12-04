const assert = require("node:assert/strict");
const { test } = require("node:test");
const ChatHub = require("../../../src/services/chat/chatHub");
const SesionChat = require("../../../src/services/chat/sesionChat");

const crearSesion = (hub, nombre) => {
  const mensajes = [];
  const sesion = new SesionChat(hub, {
    enviar: (mensaje) => mensajes.push(mensaje),
    ip: "127.0.0.1",
    protocolo: "test",
  });
  sesion.recibir({ nombre });
  return { sesion, mensajes };
};

const ultimo = (mensajes, tipo) =>
  mensajes.filter((mensaje) => mensaje.tipo === tipo).at(-1);

test("usa la identidad autenticada al confirmar mensajes leídos", () => {
  const hub = new ChatHub();
  const ana = crearSesion(hub, "ana");
  const bob = crearSesion(hub, "bob");

  ana.sesion.recibir({ tipo: "publico", texto: "Hola" });
  const mensaje = ultimo(bob.mensajes, "publico");

  bob.sesion.recibir({
    tipo: "marcar_leidos",
    mensajes: [mensaje.mensajeId],
    nombre: "ana",
  });

  assert.equal(ultimo(ana.mensajes, "estado_lectura").estadoLectura, "leido");
  assert.equal(bob.mensajes.some((item) => item.tipo === "error"), false);
});

test("rechaza listas de recibos inválidas o mayores de 200 IDs", () => {
  const hub = new ChatHub();
  const bob = crearSesion(hub, "bob");

  bob.sesion.recibir({ tipo: "marcar_leidos", mensajes: "id" });
  assert.equal(ultimo(bob.mensajes, "error").tipo, "error");
  assert.match(ultimo(bob.mensajes, "error").texto, /recibos|mensajes/i);

  bob.sesion.recibir({ tipo: "marcar_leidos", mensajes: Array(201).fill("id") });
  assert.equal(ultimo(bob.mensajes, "error").tipo, "error");
  assert.match(ultimo(bob.mensajes, "error").texto, /200/i);

  bob.sesion.recibir({ tipo: "marcar_leidos", mensajes: ["", 4] });
  assert.equal(ultimo(bob.mensajes, "error").tipo, "error");
});

test("el inicio de sesión reenvía estados de lectura de mensajes propios", () => {
  const hub = new ChatHub();
  const ana = crearSesion(hub, "ana");
  const bob = crearSesion(hub, "bob");
  ana.sesion.recibir({ tipo: "publico", texto: "Hola" });
  const mensaje = ultimo(bob.mensajes, "publico");
  bob.sesion.recibir({ tipo: "marcar_leidos", mensajes: [mensaje.mensajeId] });

  ana.sesion.cerrar();
  const reconectada = crearSesion(hub, "ana");

  assert.equal(ultimo(reconectada.mensajes, "estado_lectura").mensajeId, mensaje.mensajeId);
  assert.equal(ultimo(reconectada.mensajes, "estado_lectura").estadoLectura, "leido");
});
