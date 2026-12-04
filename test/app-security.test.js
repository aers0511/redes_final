const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.APP_CLAVE = "browser-preview-test";
process.env.SESSION_SECRET = "browser-preview-session-secret";

const crearAplicacion = require("../src/app");

test("permite reproducir vistas previas multimedia desde URLs blob", async (t) => {
  const { app } = crearAplicacion({ servirArchivos: true });
  const servidor = app.listen(0);
  t.after(() => new Promise((resolve) => servidor.close(resolve)));
  await new Promise((resolve) => servidor.once("listening", resolve));

  const respuesta = await fetch(`http://localhost:${servidor.address().port}/index.html`);

  assert.match(respuesta.headers.get("content-security-policy"), /media-src 'self' blob:/);
});
