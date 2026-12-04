export const DURACION_MAXIMA_AUDIO_MS = 5 * 60 * 1000;
export const DURACION_MAXIMA_VIDEO_MS = 30 * 1000;
export const TAMANO_MAXIMO_BYTES = 8 * 1024 * 1024;
const TAMANO_MAXIMO_MINIATURA_BYTES = 12 * 1024;
const NUMERO_BARRAS = 48;
const FORMA_ONDA_NEUTRA = Object.freeze(Array(NUMERO_BARRAS).fill(35));
const TIEMPO_MAXIMO_DECODIFICACION_MS = 3_000;

const FORMATOS = {
  audio: ["audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"],
  video: ["video/webm;codecs=vp8,opus", "video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4"],
};

export function seleccionarMime(tipo, isTypeSupported) {
  const candidatos = FORMATOS[tipo];
  if (!candidatos) throw new Error("Tipo de nota no compatible.");
  if (typeof isTypeSupported !== "function") throw new Error("El navegador no ofrece un formato compatible.");
  const mime = candidatos.find((candidato) => isTypeSupported(candidato));
  if (!mime) throw new Error(`El navegador no ofrece un formato compatible para la nota de ${tipo}.`);
  return mime;
}

export function calcularFormaOnda(muestras) {
  const total = muestras?.length ?? 0;
  if (!Number.isInteger(total) || total < 1) return [...FORMA_ONDA_NEUTRA];

  return Array.from({ length: NUMERO_BARRAS }, (_, indice) => {
    const inicio = Math.floor(indice * total / NUMERO_BARRAS);
    const fin = Math.min(total, Math.max(inicio + 1, Math.floor((indice + 1) * total / NUMERO_BARRAS)));
    let pico = 0;
    for (let muestra = inicio; muestra < fin; muestra += 1) {
      if (Number.isFinite(muestras[muestra])) pico = Math.max(pico, Math.abs(muestras[muestra]));
    }
    return Math.max(12, Math.min(100, Math.round(pico * 100)));
  });
}

export async function crearFormaOnda(blob) {
  if (typeof globalThis.AudioContext !== "function" || typeof blob?.arrayBuffer !== "function") {
    return [...FORMA_ONDA_NEUTRA];
  }

  let contexto;
  let temporizadorDecodificacion;
  try {
    contexto = new globalThis.AudioContext();
    const datos = await blob.arrayBuffer();
    const audio = await Promise.race([
      contexto.decodeAudioData(datos),
      new Promise((_, rechazar) => {
        temporizadorDecodificacion = setTimeout(
          () => rechazar(new Error("La decodificación de audio tardó demasiado.")),
          TIEMPO_MAXIMO_DECODIFICACION_MS,
        );
      }),
    ]);
    return calcularFormaOnda(audio.getChannelData(0));
  } catch (error) {
    console.warn("[chat] no se pudo analizar la nota de voz; se usará una forma de onda neutral:", error);
    return [...FORMA_ONDA_NEUTRA];
  } finally {
    clearTimeout(temporizadorDecodificacion);
    if (contexto && contexto.state !== "closed") {
      try {
        await contexto.close();
      } catch (error) {
        console.warn("[chat] no se pudo cerrar AudioContext:", error);
      }
    }
  }
}

export async function convertirFotoWebp(archivo) {
  if (archivo.type === "image/gif") return archivo;
  if (!archivo.type.startsWith("image/")) throw new Error("El archivo seleccionado no es una imagen.");

  let url;
  try {
    url = URL.createObjectURL(archivo);
    const imagen = new Image();
    imagen.src = url;
    await imagen.decode();

    const ancho = imagen.naturalWidth;
    const alto = imagen.naturalHeight;
    if (!ancho || !alto) throw new Error("No se pudo leer la imagen.");

    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const contexto = lienzo.getContext("2d");
    if (!contexto) throw new Error("El navegador no pudo preparar la imagen.");
    contexto.drawImage(imagen, 0, 0, ancho, alto);

    const blob = await new Promise((resolve, reject) => {
      lienzo.toBlob((resultado) => {
        if (!resultado || resultado.type !== "image/webp") {
          reject(new Error("Este navegador no pudo convertir la foto a WebP; no se envió en otro formato."));
          return;
        }
        resolve(resultado);
      }, "image/webp", 0.82);
    });

    const nombreBase = archivo.name.replace(/\.[^.]+$/, "") || "foto";
    return new File([blob], `${nombreBase}.webp`, { type: "image/webp", lastModified: Date.now() });
  } catch (error) {
    if (error instanceof Error && /no se envió en otro formato/i.test(error.message)) throw error;
    throw new Error("No se pudo procesar la foto para enviarla como WebP.", { cause: error });
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

export async function crearMiniaturaVideo(blob) {
  if (!blob?.type.startsWith("video/")) throw new Error("No se pudo preparar la miniatura del video.");

  let url;
  let video;
  try {
    url = URL.createObjectURL(blob);
    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";

    await new Promise((resolve, reject) => {
      const limite = setTimeout(() => reject(new Error("El video tardó demasiado en procesarse.")), 10_000);
      video.addEventListener("loadeddata", () => {
        clearTimeout(limite);
        resolve();
      }, { once: true });
      video.addEventListener("error", () => {
        clearTimeout(limite);
        reject(new Error("El navegador no pudo leer el video."));
      }, { once: true });
      video.src = url;
      video.load();
    });

    if (!video.videoWidth || !video.videoHeight) throw new Error("El video no contiene un fotograma válido.");
    const escala = Math.min(1, 240 / video.videoWidth, 135 / video.videoHeight);
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(video.videoWidth * escala));
    lienzo.height = Math.max(1, Math.round(video.videoHeight * escala));

    const dibujar = () => {
      const contexto = lienzo.getContext("2d");
      if (!contexto) throw new Error("El navegador no pudo preparar la miniatura.");
      contexto.drawImage(video, 0, 0, lienzo.width, lienzo.height);
    };
    const codificar = (calidad) => new Promise((resolve, reject) => {
      lienzo.toBlob((resultado) => {
        if (!resultado || resultado.type !== "image/webp") {
          reject(new Error("El navegador no pudo crear una miniatura WebP."));
          return;
        }
        resolve(resultado);
      }, "image/webp", calidad);
    });

    dibujar();
    let miniatura = await codificar(0.6);
    if (miniatura.size > TAMANO_MAXIMO_MINIATURA_BYTES) {
      lienzo.width = Math.max(1, Math.floor(lienzo.width / 2));
      lienzo.height = Math.max(1, Math.floor(lienzo.height / 2));
      dibujar();
      miniatura = await codificar(0.45);
    }
    if (miniatura.size > TAMANO_MAXIMO_MINIATURA_BYTES) throw new Error("La miniatura supera el tamaño permitido.");

    const bytes = new Uint8Array(await miniatura.arrayBuffer());
    const binario = String.fromCharCode(...bytes);
    return `data:image/webp;base64,${btoa(binario)}`;
  } catch (error) {
    throw new Error("No se pudo crear la miniatura del video.", { cause: error });
  } finally {
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    if (url) URL.revokeObjectURL(url);
  }
}

function errorDeCaptura(error) {
  if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
    return new Error("No se concedió permiso para usar el micrófono o la cámara.", { cause: error });
  }
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return new Error("No se encontró un micrófono o una cámara disponible.", { cause: error });
  }
  return new Error("No se pudo iniciar la grabación. Comprueba los permisos y el dispositivo.", { cause: error });
}

export async function crearGrabacion(tipo, { onTiempo, onCompleta, onError } = {}) {
  if (typeof MediaRecorder === "undefined") throw new Error("Este navegador no permite grabar notas multimedia.");
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no ofrece acceso a la cámara o al micrófono.");

  const mime = seleccionarMime(tipo, (candidato) => MediaRecorder.isTypeSupported(candidato));
  const duracionMaxima = tipo === "audio" ? DURACION_MAXIMA_AUDIO_MS : DURACION_MAXIMA_VIDEO_MS;
  const restricciones = tipo === "audio"
    ? { audio: { channelCount: 1 }, video: false }
    : { audio: true, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } };

  let flujo;
  try {
    flujo = await navigator.mediaDevices.getUserMedia(restricciones);
  } catch (error) {
    throw errorDeCaptura(error);
  }

  let grabadora;
  try {
    const opciones = tipo === "audio"
      ? { mimeType: mime, audioBitsPerSecond: 64_000 }
      : { mimeType: mime, audioBitsPerSecond: 64_000, videoBitsPerSecond: 500_000 };
    grabadora = new MediaRecorder(flujo, opciones);
  } catch (error) {
    flujo.getTracks().forEach((pista) => pista.stop());
    throw new Error("No se pudo preparar la grabación en un formato compatible.", { cause: error });
  }

  const fragmentos = [];
  let bytes = 0;
  let cancelada = false;
  let finalizada = false;
  let errorNotificado = false;
  const inicio = Date.now();
  const limpiarTemporizadores = () => {
    clearInterval(intervalo);
    clearTimeout(limite);
  };
  const detenerPistas = () => {
    limpiarTemporizadores();
    flujo.getTracks().forEach((pista) => pista.stop());
  };
  const notificarError = (error) => {
    if (errorNotificado) return;
    errorNotificado = true;
    if (onError) onError(error);
  };

  const intervalo = setInterval(() => {
    if (onTiempo) onTiempo(Math.min(Date.now() - inicio, duracionMaxima));
  }, 250);
  const limite = setTimeout(() => {
    if (grabadora.state === "recording") grabadora.stop();
  }, duracionMaxima);

  grabadora.addEventListener("dataavailable", (evento) => {
    if (cancelada || finalizada || !evento.data?.size) return;
    bytes += evento.data.size;
    if (bytes > TAMANO_MAXIMO_BYTES) {
      fragmentos.length = 0;
      cancelada = true;
      notificarError(new Error("La grabación superó 8 MB. Intenta enviar una nota más corta."));
      if (grabadora.state === "recording") grabadora.stop();
      return;
    }
    fragmentos.push(evento.data);
  });
  grabadora.addEventListener("error", (evento) => {
    cancelada = true;
    notificarError(new Error("Ocurrió un error durante la grabación.", { cause: evento.error }));
    if (grabadora.state === "recording") grabadora.stop();
    else detenerPistas();
  });
  grabadora.addEventListener("stop", () => {
    if (finalizada) return;
    finalizada = true;
    detenerPistas();
    if (cancelada) return;
    if (!fragmentos.length) {
      notificarError(new Error("La grabación no produjo contenido."));
      return;
    }
    if (onCompleta) {
      const mimeGrabado = grabadora.mimeType || mime;
      onCompleta(new Blob(fragmentos, { type: mimeGrabado }), Math.max(1, Math.min(Date.now() - inicio, duracionMaxima)));
    }
  });

  try {
    grabadora.start(1000);
    if (onTiempo) onTiempo(0);
  } catch (error) {
    detenerPistas();
    throw new Error("No se pudo iniciar la grabación.", { cause: error });
  }

  return {
    detener() {
      if (grabadora.state === "recording") grabadora.stop();
    },
    cancelar() {
      if (finalizada) return;
      cancelada = true;
      fragmentos.length = 0;
      if (grabadora.state === "recording") grabadora.stop();
      else detenerPistas();
    },
    liberar() {
      this.cancelar();
    },
  };
}
