
// llamadasController.js
const crypto = require("crypto");

function crearLlamadasController(turn) {
  return {
    async credenciales() {
      if (!turn.enabled || !turn.host || !turn.secreto) {
        const error = new Error("El servicio de llamadas TURN no está configurado.");
        error.codigo = 503;
        throw error;
      }

      const ttl = turn.ttl;
      const expiracion = Math.floor(Date.now() / 1000) + ttl;
      const username = `${expiracion}:${crypto.randomBytes(12).toString("hex")}`;

      const credential = crypto
        .createHmac("sha1", turn.secreto)
        .update(username)
        .digest("base64");

      return {
        urls: [
          `turn:${turn.host}:${turn.puerto}?transport=udp`,
          `turn:${turn.host}:${turn.puerto}?transport=tcp`,
        ],
        username,
        credential,
        ttl,
      };
    },
  };
}

module.exports = crearLlamadasController;
