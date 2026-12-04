// ip.js - saca la IP real del cliente (detras de nginx / Vercel llega en X-Forwarded-For)
const limpiar = (ip) => String(ip || "").replace(/^::ffff:/, "") || "desconocida";

// peticion de Express (ya usa "trust proxy")
const ipDeReq = (req) => limpiar(req.ip || req.socket?.remoteAddress);

// peticion cruda del upgrade de WebSocket
const ipDeUpgrade = (req) => limpiar((req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress);

module.exports = { limpiar, ipDeReq, ipDeUpgrade };
