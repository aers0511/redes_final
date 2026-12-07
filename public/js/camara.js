// camara.js - tomar una foto con la camara y entregarla como archivo
const $ = (s) => document.querySelector(s);
let flujo = null;
let blobFoto = null;
let alEnviar = null;

export function iniciarCamara() {
  $("#camara-cancelar").addEventListener("click", cerrar);
  $("#dlg-camara").addEventListener("close", apagar);
  $("#camara-capturar").addEventListener("click", capturar);
  $("#camara-repetir").addEventListener("click", repetir);
  $("#camara-enviar").addEventListener("click", () => {
    if (blobFoto) alEnviar(new File([blobFoto], `foto-${Date.now()}.jpg`, { type: "image/jpeg" }));
    cerrar();
  });
}

export async function abrirCamara(callback, { titulo = "Tomar foto", boton = "Enviar foto", circular = false } = {}) {
  alEnviar = callback;
  $("#dlg-camara .camara").classList.toggle("circular", circular);
  $("#dlg-camara h3").textContent = titulo;
  $("#camara-enviar").textContent = boton;
  $("#camara-error").textContent = "";
  repetir();
  $("#dlg-camara").showModal();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("sin-medios");
    flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } }, audio: false });
    $("#camara-video").srcObject = flujo;
  } catch (error) {
    $("#camara-error").textContent =
      error.message === "sin-medios" ? "La cámara necesita HTTPS (o localhost)."
        : error.name === "NotAllowedError" ? "Permiso denegado: permite la cámara en el navegador."
          : "No se pudo abrir la cámara.";
    $("#camara-capturar").disabled = true;
  }
}

function capturar() {
  const video = $("#camara-video");
  if (!video.videoWidth) return;
  const lienzo = document.createElement("canvas");
  lienzo.width = video.videoWidth;
  lienzo.height = video.videoHeight;
  const ctx = lienzo.getContext("2d");
  ctx.translate(lienzo.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0);
  lienzo.toBlob((blob) => {
    blobFoto = blob;
    $("#camara-foto").src = URL.createObjectURL(blob);
    $("#camara-foto").hidden = false;
    $("#camara-video").hidden = true;
    for (const [id, oculto] of [["#camara-capturar", true], ["#camara-repetir", false], ["#camara-enviar", false]]) $(id).hidden = oculto;
  }, "image/jpeg", 0.85);
}

function repetir() {
  if (blobFoto) URL.revokeObjectURL($("#camara-foto").src);
  blobFoto = null;
  $("#camara-foto").hidden = true;
  $("#camara-video").hidden = false;
  $("#camara-capturar").hidden = false;
  $("#camara-repetir").hidden = true;
  $("#camara-enviar").hidden = true;
}

function apagar() {
  flujo?.getTracks().forEach((p) => p.stop());
  flujo = null;
  $("#camara-video").srcObject = null;
  $("#camara-capturar").disabled = false;
}

function cerrar() {
  $("#dlg-camara").close();
}
