import assert from "node:assert/strict";
import { test } from "node:test";
import { aplicarEstadoLectura, mensajesPorLeer } from "../../public/js/recibos-chat.mjs";

test("selecciona IDs entrantes únicos y excluye mensajes propios y del sistema", () => {
  const entradas = [
    { msg: { tipo: "publico", origen: "bob", mensajeId: "a" } },
    { msg: { tipo: "privado", origen: "ANA", mensajeId: "b" } },
    { sistema: true, texto: "Aviso" },
    { msg: { tipo: "grupo", origen: "carla", mensajeId: "c" } },
    { msg: { tipo: "publico", origen: "bob", mensajeId: "a" } },
    { msg: { tipo: "llamada", origen: "bob", mensajeId: "d" } },
    { msg: { tipo: "publico", origen: "bob" } },
  ];

  assert.deepEqual(mensajesPorLeer(entradas, "ana"), ["a", "c"]);
});

test("limita el lote de recibos a 200 mensajes", () => {
  const entradas = Array.from({ length: 205 }, (_, i) => ({
    msg: { tipo: "publico", origen: "bob", mensajeId: `mensaje-${i}` },
  }));

  const resultado = mensajesPorLeer(entradas, "ana");

  assert.equal(resultado.length, 200);
  assert.equal(resultado[0], "mensaje-0");
  assert.equal(resultado[199], "mensaje-199");
});

test("actualiza solo el mensaje propio correspondiente y rechaza cambios repetidos", () => {
  const enviado = { msg: { tipo: "publico", origen: "ana", mensajeId: "m1", estadoLectura: "pendiente" } };
  const recibido = { msg: { tipo: "publico", origen: "bob", mensajeId: "m1", estadoLectura: "pendiente" } };
  const historial = new Map([["", [enviado]], ["u:bob", [recibido]]]);

  assert.equal(aplicarEstadoLectura(historial, "m1", "leido", "ana"), true);
  assert.equal(enviado.msg.estadoLectura, "leido");
  assert.equal(recibido.msg.estadoLectura, "pendiente");
  assert.equal(aplicarEstadoLectura(historial, "m1", "leido", "ana"), false);
  assert.equal(aplicarEstadoLectura(historial, "desconocido", "leido", "ana"), false);
});
