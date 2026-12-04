import assert from "node:assert/strict";
import { File } from "node:buffer";
import { test } from "node:test";
import {
  crearGrabacion,
  convertirFotoWebp,
  calcularFormaOnda,
  crearFormaOnda,
  crearMiniaturaVideo,
  DURACION_MAXIMA_AUDIO_MS,
  DURACION_MAXIMA_VIDEO_MS,
  seleccionarMime,
  TAMANO_MAXIMO_BYTES,
} from "../../public/js/notas-multimedia.mjs";

const reemplazarGlobal = (nombre, valor) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, nombre);
  Object.defineProperty(globalThis, nombre, { value: valor, writable: true, configurable: true });
  return () => {
    if (original) Object.defineProperty(globalThis, nombre, original);
    else delete globalThis[nombre];
  };
};

const reemplazarUrl = (t, cambios) => {
  const originales = new Map(Object.keys(cambios).map((nombre) => [nombre, Object.getOwnPropertyDescriptor(URL, nombre)]));
  for (const [nombre, valor] of Object.entries(cambios)) {
    Object.defineProperty(URL, nombre, { value: valor, writable: true, configurable: true });
  }
  t.after(() => {
    for (const [nombre, descriptor] of originales) Object.defineProperty(URL, nombre, descriptor);
  });
};

class GrabadoraFalsa {
  static formatos = new Set();
  static ultima = null;
  static isTypeSupported(mime) { return this.formatos.has(mime); }

  constructor(flujo, opciones) {
    this.flujo = flujo;
    this.opciones = opciones;
    this.mimeType = opciones.mimeType;
    this.estado = "inactive";
    this.listeners = new Map();
    GrabadoraFalsa.ultima = this;
  }

  get state() { return this.estado; }

  addEventListener(tipo, listener) {
    if (!this.listeners.has(tipo)) this.listeners.set(tipo, []);
    this.listeners.get(tipo).push(listener);
  }

  emitir(tipo, evento = {}) {
    for (const listener of this.listeners.get(tipo) ?? []) listener(evento);
  }

  start(intervalo) {
    this.intervalo = intervalo;
    this.estado = "recording";
  }

  stop() {
    if (this.estado !== "recording") return;
    this.estado = "inactive";
    this.emitir("dataavailable", { data: new Blob(["grabado"], { type: this.mimeType }) });
    this.emitir("stop");
  }
}

test("prefiere WebM con Opus para las notas de voz", () => {
  assert.equal(
    seleccionarMime("audio", (mime) => mime === "audio/webm;codecs=opus"),
    "audio/webm;codecs=opus"
  );
});

test("usa MP4/AAC solo cuando es el primer formato soportado para audio", () => {
  assert.equal(
    seleccionarMime("audio", (mime) => mime === "audio/mp4;codecs=mp4a.40.2"),
    "audio/mp4;codecs=mp4a.40.2"
  );
});

test("prefiere WebM con VP8 y Opus para las notas de video", () => {
  assert.equal(
    seleccionarMime("video", (mime) => mime === "video/webm;codecs=vp8,opus"),
    "video/webm;codecs=vp8,opus"
  );
});

test("rechaza la grabación si el navegador no informa ningún formato compatible", () => {
  assert.throws(() => seleccionarMime("audio", () => false), /formato compatible/i);
});

test("rechaza tipos de grabación desconocidos", () => {
  assert.throws(() => seleccionarMime("imagen", () => true), /tipo de nota/i);
});

test("expone exactamente los límites de cinco minutos y treinta segundos", () => {
  assert.equal(DURACION_MAXIMA_AUDIO_MS, 300_000);
  assert.equal(DURACION_MAXIMA_VIDEO_MS, 30_000);
});

test("reduce el audio a 48 picos enteros entre cero y cien", () => {
  const canal = new Float32Array(96);
  canal[0] = 0.5;
  canal[95] = 1;

  const forma = calcularFormaOnda(canal);

  assert.equal(forma.length, 48);
  assert.equal(forma[0], 50);
  assert.equal(forma[47], 100);
  assert.ok(forma.every((altura) => Number.isInteger(altura) && altura >= 0 && altura <= 100));
});

test("usa una forma de onda neutral si Web Audio no está disponible", async (t) => {
  const restaurarAudioContext = reemplazarGlobal("AudioContext", undefined);
  t.after(restaurarAudioContext);

  const forma = await crearFormaOnda(new Blob(["audio"], { type: "audio/webm" }));

  assert.equal(forma.length, 48);
  assert.ok(forma.every((altura) => Number.isInteger(altura) && altura >= 0 && altura <= 100));
  assert.equal(new Set(forma).size, 1);
});

test("decodifica el audio para obtener picos y cierra AudioContext", async (t) => {
  let contextoCerrado = false;
  const restaurarAudioContext = reemplazarGlobal("AudioContext", class {
    async decodeAudioData(datos) {
      assert.ok(datos instanceof ArrayBuffer);
      const canal = new Float32Array(96);
      canal[0] = 0.5;
      canal[95] = 1;
      return { getChannelData: () => canal };
    }
    async close() { contextoCerrado = true; }
  });
  t.after(restaurarAudioContext);

  const forma = await crearFormaOnda(new Blob(["audio"], { type: "audio/webm" }));

  assert.equal(forma[0], 50);
  assert.equal(forma[47], 100);
  assert.equal(contextoCerrado, true);
});

test("convierte fotos estáticas a WebP con calidad 0.82 y conserva sus dimensiones", async (t) => {
  let argumentos;
  let dibujada = false;
  let urlRevocada = "";
  const restaurarImagen = reemplazarGlobal("Image", class {
    naturalWidth = 1280;
    naturalHeight = 720;
    decode() { return Promise.resolve(); }
    set src(valor) { this.url = valor; }
  });
  const restaurarDocumento = reemplazarGlobal("document", {
    createElement: (nombre) => {
      assert.equal(nombre, "canvas");
      return {
        getContext: () => ({ drawImage: () => { dibujada = true; } }),
        toBlob(callback, tipo, calidad) {
          argumentos = { tipo, calidad, ancho: this.width, alto: this.height };
          callback(new Blob(["webp"], { type: "image/webp" }));
        },
      };
    },
  });
  reemplazarUrl(t, {
    createObjectURL: () => "blob:foto",
    revokeObjectURL: (url) => { urlRevocada = url; },
  });
  t.after(restaurarDocumento);
  t.after(restaurarImagen);
  const archivo = new File(["jpeg"], "foto.jpg", { type: "image/jpeg" });

  const resultado = await convertirFotoWebp(archivo);

  assert.equal(resultado.type, "image/webp");
  assert.equal(resultado.name, "foto.webp");
  assert.equal(argumentos.tipo, "image/webp");
  assert.equal(argumentos.calidad, 0.82);
  assert.equal(argumentos.ancho, 1280);
  assert.equal(argumentos.alto, 720);
  assert.equal(dibujada, true);
  assert.equal(urlRevocada, "blob:foto");
});

test("conserva los GIF animados sin convertirlos", async () => {
  const gif = new File(["gif"], "animacion.gif", { type: "image/gif" });
  assert.equal(await convertirFotoWebp(gif), gif);
});

test("no envía una foto original si el navegador no produce WebP", async (t) => {
  const restaurarImagen = reemplazarGlobal("Image", class {
    naturalWidth = 1;
    naturalHeight = 1;
    decode() { return Promise.resolve(); }
    set src(_valor) {}
  });
  const restaurarDocumento = reemplazarGlobal("document", {
    createElement: () => ({
      getContext: () => ({ drawImage() {} }),
      toBlob: (callback) => callback(new Blob(["png"], { type: "image/png" })),
    }),
  });
  reemplazarUrl(t, { createObjectURL: () => "blob:foto", revokeObjectURL() {} });
  t.after(restaurarDocumento);
  t.after(restaurarImagen);
  const archivo = new File(["jpeg"], "foto.jpg", { type: "image/jpeg" });

  await assert.rejects(convertirFotoWebp(archivo), /no se envió en otro formato/i);
});

test("genera una miniatura WebP pequeña para el video y libera su URL temporal", async (t) => {
  let dibujado = false;
  let dimensiones;
  let urlRevocada = "";
  const video = {
    videoWidth: 640,
    videoHeight: 360,
    listeners: new Map(),
    addEventListener(tipo, listener) { this.listeners.set(tipo, listener); },
    load() { if (this.src) this.listeners.get("loadeddata")(); },
    pause() {},
    removeAttribute(nombre) { if (nombre === "src") this.src = ""; },
  };
  const restaurarDocumento = reemplazarGlobal("document", {
    createElement: (nombre) => {
      if (nombre === "video") return video;
      return {
        set width(valor) { this.ancho = valor; },
        get width() { return this.ancho; },
        set height(valor) { this.alto = valor; },
        get height() { return this.alto; },
        getContext: () => ({ drawImage: () => { dibujado = true; } }),
        toBlob(callback, tipo, calidad) {
          dimensiones = { ancho: this.width, alto: this.height, tipo, calidad };
          callback(new Blob(["miniatura"], { type: "image/webp" }));
        },
      };
    },
  });
  reemplazarUrl(t, {
    createObjectURL: () => "blob:video",
    revokeObjectURL: (url) => { urlRevocada = url; },
  });
  t.after(restaurarDocumento);

  const miniatura = await crearMiniaturaVideo(new Blob(["video"], { type: "video/webm" }));

  assert.match(miniatura, /^data:image\/webp;base64,/);
  assert.deepEqual(dimensiones, { ancho: 240, alto: 135, tipo: "image/webp", calidad: 0.6 });
  assert.equal(dibujado, true);
  assert.equal(urlRevocada, "blob:video");
});

test("graba audio con Opus y detiene la pista al enviar", async (t) => {
  let restricciones;
  let pistaDetenida = false;
  GrabadoraFalsa.formatos = new Set(["audio/webm;codecs=opus"]);
  const restaurarGrabadora = reemplazarGlobal("MediaRecorder", GrabadoraFalsa);
  const restaurarNavigator = reemplazarGlobal("navigator", {
    mediaDevices: {
      getUserMedia: async (solicitud) => {
        restricciones = solicitud;
        return { getTracks: () => [{ stop: () => { pistaDetenida = true; } }] };
      },
    },
  });
  t.after(restaurarNavigator);
  t.after(restaurarGrabadora);
  let recibida;
  let duracion;
  const controlador = await crearGrabacion("audio", { onCompleta: (blob, ms) => { recibida = blob; duracion = ms; } });

  assert.deepEqual(restricciones, { audio: { channelCount: 1 }, video: false });
  assert.equal(GrabadoraFalsa.ultima.opciones.audioBitsPerSecond, 64_000);
  assert.equal(GrabadoraFalsa.ultima.intervalo, 1000);
  controlador.detener();

  assert.equal(recibida.type, "audio/webm;codecs=opus");
  assert.ok(Number.isInteger(duracion) && duracion >= 1 && duracion <= DURACION_MAXIMA_AUDIO_MS);
  assert.equal(pistaDetenida, true);
});

test("cancelar la grabación no entrega un fragmento y apaga todas las pistas", async (t) => {
  let pistaDetenida = false;
  GrabadoraFalsa.formatos = new Set(["audio/webm;codecs=opus"]);
  const restaurarGrabadora = reemplazarGlobal("MediaRecorder", GrabadoraFalsa);
  const restaurarNavigator = reemplazarGlobal("navigator", {
    mediaDevices: {
      getUserMedia: async () => ({ getTracks: () => [{ stop: () => { pistaDetenida = true; } }] }),
    },
  });
  t.after(restaurarNavigator);
  t.after(restaurarGrabadora);
  let enviada = false;
  const controlador = await crearGrabacion("audio", { onCompleta: () => { enviada = true; } });
  controlador.cancelar();

  assert.equal(enviada, false);
  assert.equal(pistaDetenida, true);
});

test("descarta sin enviar una grabación que supera los 8 MB", async (t) => {
  GrabadoraFalsa.formatos = new Set(["audio/webm;codecs=opus"]);
  const restaurarGrabadora = reemplazarGlobal("MediaRecorder", GrabadoraFalsa);
  const restaurarNavigator = reemplazarGlobal("navigator", {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
  });
  t.after(restaurarNavigator);
  t.after(restaurarGrabadora);
  let error;
  let enviada = false;
  const controlador = await crearGrabacion("audio", {
    onCompleta: () => { enviada = true; },
    onError: (valor) => { error = valor; },
  });

  GrabadoraFalsa.ultima.emitir("dataavailable", { data: { size: TAMANO_MAXIMO_BYTES + 1 } });

  assert.match(error.message, /superó 8 MB/i);
  assert.equal(enviada, false);
  controlador.liberar();
});
