// logsController.js - manda el registro de protocolos al navegador en tiempo real (Server-Sent Events)
const settings = require("../config/settings");

// protocolos del sistema, para mostrarlos aunque todavia no hayan tenido actividad
const SERVICIOS = [
  { protocolo: "HTTP", detalle: `API web · puerto ${settings.web.puerto}` },
  { protocolo: "WebSocket", detalle: "Chat del navegador · /api/ws" },
  { protocolo: "TCP", detalle: `Chat · puerto ${settings.chat.puertoTcp}` },
  { protocolo: "UDP", detalle: `Estado · puerto ${settings.chat.puertoUdp}` },
  { protocolo: "WebRTC", detalle: "Llamadas de voz y video" },
  { protocolo: "SMTP", detalle: `${settings.correo.smtp.host}:${settings.correo.smtp.puerto}` },
  { protocolo: "IMAP", detalle: `${settings.correo.imap.host}:${settings.correo.imap.puerto}` },
  { protocolo: "POP3", detalle: `${settings.correo.pop3.host}:${settings.correo.pop3.puerto}` },
  { protocolo: "FTP", detalle: `${settings.ftp.host}:${settings.ftp.puerto}` },
];

class LogsController {
  constructor(logs) {
    this.logs = logs;
  }

  flujo = (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // nginx no debe acumular los eventos
    });
    const enviar = (evento, datos) => res.write(`event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`);

    enviar("inicio", { ...this.logs.snapshot(), servicios: SERVICIOS });
    const alLog = (entrada) => enviar("log", entrada);
    const alActivos = () => enviar("activos", [...this.logs.activos.values()]);
    this.logs.on("log", alLog);
    this.logs.on("activos", alActivos);
    const latido = setInterval(() => res.write(": ping\n\n"), 20000);

    req.on("close", () => {
      clearInterval(latido);
      this.logs.off("log", alLog);
      this.logs.off("activos", alActivos);
    });
  };
}

module.exports = LogsController;
