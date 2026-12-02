// base.js - cosas que comparten todos los controladores
const ResultadoDTO = require("../dto/resultado.dto");

// Envuelve un handler: si regresa datos los manda como ResultadoDTO,
// y si lanza un error lo convierte en una respuesta con el codigo correcto.
const manejar = (accion) => async (req, res) => {
  try {
    const datos = await accion(req, res);
    if (!res.headersSent) res.json(ResultadoDTO.exito(datos));
  } catch (error) {
    if (res.headersSent) return res.destroy(); // ya habia empezado una descarga
    const codigo = error.codigo || 500;
    if (codigo === 500) console.error(error);
    res.status(codigo).json(ResultadoDTO.fallo(codigo === 500 ? "Error interno del servidor" : error.message));
  }
};

// errores que pasan por express (por ejemplo multer o JSON mal formado)
const manejadorErrores = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === "LIMIT_FILE_SIZE") return res.status(413).json(ResultadoDTO.fallo("El archivo supera los 25 MB"));
  if (error.type === "entity.parse.failed") return res.status(400).json(ResultadoDTO.fallo("JSON inválido"));
  console.error(error);
  res.status(500).json(ResultadoDTO.fallo("Error interno del servidor"));
};

// multer lee los nombres de archivo como latin1, hay que reconvertirlos a utf8
const nombreUtf8 = (nombre) => Buffer.from(nombre, "latin1").toString("utf8");

module.exports = { manejar, manejadorErrores, nombreUtf8 };
