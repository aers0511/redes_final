const assert = require("node:assert/strict");
const { test } = require("node:test");
const AlmacenLogsFtp = require("../../../src/services/logs/almacenLogsFtp");
const LogService = require("../../../src/services/logs/logService");
const { ValidacionError } = require("../../../src/domain/excepciones");

// FTP en memoria con la misma interfaz que usa el almacen
const crearFtpFalso = () => {
  const archivos = new Map();
  const ftp = {
    archivos, caido: false,
    async anexar(buffer, carpeta, nombre) {
      if (ftp.caido) throw new Error("FTP caído");
      archivos.set(nombre, Buffer.concat([archivos.get(nombre) ?? Buffer.alloc(0), Buffer.from(buffer)]));
    },
    async listar() { return [...archivos.keys()].map((nombre) => ({ nombre, esCarpeta: false })); },
    async leerBuffer(ruta) {
      const archivo = archivos.get(ruta.replace(/^\//, ""));
      if (!archivo) throw new Error("550 File not found");
      return archivo;
    },
    async borrar(ruta) { archivos.delete(ruta.replace(/^\//, "")); },
  };
  return ftp;
};

const entrada = (id, t, protocolo = "TCP", evento = "Abierto") => ({ id, t, protocolo, nivel: "info", evento, ip: "10.0.0.1", usuario: "", detalle: "" });

test("guarda un archivo por día y el historial se recupera tras reiniciar sin duplicar", async () => {
  const ftp = crearFtpFalso();
  const almacen = new AlmacenLogsFtp(ftp, { zonaHoraria: "UTC" });
  almacen.agregar(entrada(1, "2026-12-03T10:00:00.000Z"));
  almacen.agregar(entrada(2, "2026-12-04T09:00:00.000Z", "UDP", "Datagrama PING"));
  await almacen.vaciar();
  assert.deepEqual([...ftp.archivos.keys()].sort(), ["logs-2026-12-03.jsonl", "logs-2026-12-04.jsonl"]);

  // "reinicio": un LogService nuevo recupera lo guardado antes de su arranque
  const logs = new LogService();
  logs.arranque = "2026-12-05T00:00:00.000Z";
  logs.hidratar(await new AlmacenLogsFtp(ftp).cargarRecientes(10));
  assert.deepEqual(logs.historial.map((e) => e.id), [1, 2]);

  logs.hidratar([entrada(9, "2026-12-05T01:00:00.000Z")]); // posterior al arranque: ya estaría en memoria
  assert.equal(logs.historial.length, 2);
});

test("si el FTP falla las entradas esperan y se guardan en orden al volver; el tope descarta las más viejas", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "log", () => {});
  const ftp = crearFtpFalso();
  const almacen = new AlmacenLogsFtp(ftp, { zonaHoraria: "UTC", maxPendientes: 3 });
  ftp.caido = true;
  for (let i = 1; i <= 4; i++) almacen.agregar(entrada(i, `2026-12-04T10:00:0${i}.000Z`));
  await almacen.vaciar(); // no debe lanzar
  assert.equal(almacen.pendientes.length, 3);
  assert.equal(almacen.perdidas, 1);

  ftp.caido = false;
  await almacen.vaciar();
  const ids = ftp.archivos.get("logs-2026-12-04.jsonl").toString().trim().split("\n").map((l) => JSON.parse(l).id);
  assert.deepEqual(ids, [2, 3, 4]);
});

test("consulta un día con filtros, valida la fecha y depura los archivos viejos", async () => {
  const ftp = crearFtpFalso();
  const almacen = new AlmacenLogsFtp(ftp, { zonaHoraria: "UTC", retencionDias: 30 });
  almacen.agregar(entrada(1, "2026-12-04T10:00:00.000Z", "TCP"));
  almacen.agregar(entrada(2, "2026-12-04T10:00:01.000Z", "UDP", "Datagrama PING"));
  await almacen.vaciar();
  ftp.archivos.set("logs-2020-01-01.jsonl", Buffer.from("{}\n"));
  ftp.archivos.set("notas.txt", Buffer.from("no es un log"));

  const dia = await almacen.consultarDia("2026-12-04", { protocolo: "UDP" });
  assert.deepEqual(dia.entradas.map((e) => e.id), [2]);
  await assert.rejects(almacen.consultarDia("../secreto"), ValidacionError);
  assert.deepEqual(await almacen.listarFechas(), ["2026-12-04", "2020-01-01"]);

  await almacen.depurar();
  assert.equal(ftp.archivos.has("logs-2020-01-01.jsonl"), false);
  assert.equal(ftp.archivos.has("notas.txt"), true); // solo toca archivos de log
});
