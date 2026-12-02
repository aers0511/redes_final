// correo.dto.js - un correo ya limpio, igual venga de IMAP o de POP3
const formatearDireccion = (d) => (d ? (d.name ? `${d.name} <${d.address}>` : d.address) : "");

class CorreoDTO {
  constructor({ id, de, para = "", asunto, fecha, texto = "", html = "" }) {
    this.id = id;
    this.de = de;
    this.para = para;
    this.asunto = asunto || "(sin asunto)";
    this.fecha = fecha;
    this.texto = texto;
    this.html = html;
  }

  // IMAP nos da el "envelope" con los encabezados ya separados
  static desdeEnvelope(id, envelope) {
    return new CorreoDTO({
      id,
      de: formatearDireccion(envelope.from?.[0]),
      asunto: envelope.subject,
      fecha: envelope.date ? new Date(envelope.date).toISOString() : null,
    });
  }

  // POP3 nos da el correo crudo y lo procesa mailparser
  static desdeParseado(id, parseado) {
    return new CorreoDTO({
      id,
      de: parseado.from?.text ?? "",
      para: parseado.to?.text ?? "",
      asunto: parseado.subject,
      fecha: parseado.date ? parseado.date.toISOString() : null,
      texto: parseado.text ?? "",
      html: parseado.html || "",
    });
  }
}

module.exports = CorreoDTO;
