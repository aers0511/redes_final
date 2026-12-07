
// settings.js - lee las variables del archivo .env y las junta en un solo objeto
require("dotenv").config({ quiet: true });

const numero = (valor, porDefecto) =>
  valor === undefined || valor === "" ? porDefecto : Number(valor);

const usuarioCorreo = process.env.CORREO_USUARIO || "";

module.exports = {
  web: {
    puerto: numero(process.env.PORT, 3000),
    clave: process.env.APP_CLAVE || "",
    secreto: process.env.SESSION_SECRET || "",
  },
  chat: {
    puertoTcp: numero(process.env.CHAT_TCP_PORT, 5000),
    puertoUdp: numero(process.env.CHAT_UDP_PORT, 5001),
  },
  turn: {
    enabled: process.env.TURN_ENABLED === "true",
    host: process.env.TURN_HOST || "",
    puerto: numero(process.env.TURN_PORT, 3478),
    secreto: process.env.TURN_SHARED_SECRET || "",
    ttl: numero(process.env.TURN_TTL, 3600),
  },

  ftp: {
    host: process.env.FTP_HOST || "127.0.0.1",
    puerto: numero(process.env.FTP_PORT, 21),
    usuario: process.env.FTP_USUARIO || "",
    password: process.env.FTP_PASSWORD || "",
    secure: process.env.FTP_SECURE === "true",
    caFile: process.env.FTP_CA_FILE || "",
    driveRoot: process.env.FTP_DRIVE_ROOT || "/files/Drive",
    chatRoot: process.env.FTP_CHAT_ROOT || "/files/NetSuite/Chat",
    logsRoot: process.env.FTP_LOGS_ROOT || "/files/NetSuite/Logs",
  },
  logs: {
    persistir: process.env.LOGS_PERSISTIR !== "false",
    zonaHoraria: process.env.LOGS_ZONA_HORARIA || "America/Hermosillo",
    retencionDias: numero(process.env.LOGS_RETENCION_DIAS, 30),
  },
  correo: {
    usuario: usuarioCorreo,
    password: process.env.CORREO_PASSWORD || "",
    smtp: {
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      puerto: numero(process.env.SMTP_PORT, 587),
    },
    imap: {
      host: process.env.IMAP_HOST || "imap.gmail.com",
      puerto: numero(process.env.IMAP_PORT, 993),
    },
    pop3: {
      host: process.env.POP3_HOST || "pop.gmail.com",
      puerto: numero(process.env.POP3_PORT, 995),
      usuario: process.env.POP3_USUARIO || usuarioCorreo,
    },
  },
};
