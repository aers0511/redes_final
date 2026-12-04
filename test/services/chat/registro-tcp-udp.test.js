const assert = require("node:assert/strict");
const { test } = require("node:test");
const { once } = require("node:events");
const net = require("node:net");
const dgram = require("node:dgram");
const ChatHub = require("../../../src/services/chat/chatHub");
const LogService = require("../../../src/services/logs/logService");
const ServidorTcp = require("../../../src/services/chat/servidorTcp");
const ServidorUdp = require("../../../src/services/chat/servidorUdp");
const LimitadorRafagas = require("../../../src/domain/limitadorRafagas");

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const eventos = (hub, protocolo) => hub.logs.historial.filter((e) => e.protocolo === protocolo);

test("TCP registra inicio del servicio, conexión, login, mensajes inválidos y cierre con bytes", async (t) => {
  t.mock.method(console, "log", () => {});
  const hub = new ChatHub(new LogService());
  const servidor = new ServidorTcp(hub, 0).iniciar();
  await once(servidor, "listening");

  const cliente = net.connect(servidor.address().port, "127.0.0.1");
  cliente.on("data", () => {});
  await once(cliente, "connect");
  cliente.write("Ana\n");
  await esperar(100);
  cliente.write("{malo\n");
  await esperar(100);
  cliente.end();
  await once(cliente, "close");
  await esperar(100);
  servidor.close();

  assert.deepEqual(eventos(hub, "TCP").map((e) => e.evento),
    ["Servicio iniciado", "Abierto", "Inicio de sesión de chat", "Mensaje inválido", "Cerrado"]);
  assert.equal(eventos(hub, "TCP").find((e) => e.evento === "Mensaje inválido").nivel, "warn");
  assert.match(eventos(hub, "TCP").at(-1).detalle, /B recibidos, \d+ B enviados/);
});

test("UDP registra cada datagrama y agrupa a cada origen en una sesión activa", async (t) => {
  t.mock.method(console, "log", () => {});
  const hub = new ChatHub(new LogService());
  const socket = new ServidorUdp(hub, 0).iniciar();
  await once(socket, "listening");

  const cliente = dgram.createSocket("udp4");
  for (const texto of ["PING", "hola"]) {
    cliente.send(texto, socket.address().port, "127.0.0.1");
    await once(cliente, "message"); // la respuesta confirma que el servidor ya registró
  }
  cliente.close();

  const udp = eventos(hub, "UDP");
  assert.ok(udp.some((e) => e.evento === "Datagrama PING" && e.nivel === "info"));
  assert.ok(udp.some((e) => e.evento === "Datagrama desconocido HOLA" && e.nivel === "warn"));
  const activas = [...hub.logs.activos.values()].filter((a) => a.protocolo === "UDP");
  assert.equal(activas.length, 1);
  assert.match(activas[0].detalle, /2 datagramas/);
  socket.close();
});

test("el limitador deja pasar el máximo por ventana y avisa cuántos se callaron", () => {
  let ahora = 0;
  const limitador = new LimitadorRafagas({ maximo: 2, ventanaMs: 1000, ahora: () => ahora });
  assert.deepEqual([1, 2, 3, 4].map(() => limitador.evaluar("1.1.1.1").registrar), [true, true, false, false]);
  ahora = 1500;
  assert.deepEqual(limitador.evaluar("1.1.1.1"), { registrar: true, omitidosPrevios: 2 });
});
