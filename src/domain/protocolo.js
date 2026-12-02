// protocolo.js - reglas del protocolo del chat sobre TCP
//
// TCP es un flujo de bytes y no respeta limites de mensajes: un data puede
// traer medio mensaje o dos pegados. Por eso cada mensaje es una linea
// terminada en \n y usamos un buffer que junta bytes hasta tener la linea completa.
const { ProtocoloError } = require("./excepciones");

const SEPARADOR = "\n";
const MAX_BUFFER = 64 * 1024; // 64 KB para que nadie nos llene la memoria

function codificar(dto) {
  return JSON.stringify(dto) + SEPARADOR;
}

// Convierte una linea en objeto. Si no es JSON se toma como texto normal,
// asi tambien se puede usar el chat con nc o telnet.
function decodificar(linea) {
  const texto = linea.trim();
  if (!texto.startsWith("{")) return { tipo: "texto", texto };
  try {
    return JSON.parse(texto);
  } catch {
    throw new ProtocoloError("Mensaje con formato inválido");
  }
}

class LectorLineas {
  constructor() {
    this.buffer = "";
  }

  agregar(datos) {
    this.buffer += datos.toString("utf8");
    if (this.buffer.length > MAX_BUFFER) {
      this.buffer = "";
      throw new ProtocoloError("Mensaje demasiado grande");
    }
    const lineas = this.buffer.split(SEPARADOR);
    this.buffer = lineas.pop(); // lo que sobra espera al resto de la linea
    return lineas.filter((l) => l.trim() !== "");
  }
}

module.exports = { codificar, decodificar, LectorLineas };
