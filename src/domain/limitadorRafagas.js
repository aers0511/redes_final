// limitadorRafagas.js - evita que una sola IP llene el historial con miles de eventos iguales.
// Deja pasar hasta "maximo" eventos por ventana; los demas solo se cuentan y, al terminar la
// ventana, se avisa con un unico resumen. No bloquea trafico: solo decide si se registra.
class LimitadorRafagas {
  constructor({ maximo = 20, ventanaMs = 60_000, maxIps = 1000, ahora = () => Date.now() } = {}) {
    this.maximo = maximo;
    this.ventanaMs = ventanaMs;
    this.maxIps = maxIps;
    this.ahora = ahora;
    this.ips = new Map(); // ip -> { desde, cuenta }
  }

  // Devuelve { registrar, omitidosPrevios }: si la ventana anterior se paso del limite,
  // omitidosPrevios trae cuantos eventos se callaron para que el llamador deje el resumen.
  evaluar(ip) {
    const ahora = this.ahora();
    const actual = this.ips.get(ip);
    let omitidosPrevios = 0;

    if (!actual || ahora - actual.desde >= this.ventanaMs) {
      if (actual && actual.cuenta > this.maximo) omitidosPrevios = actual.cuenta - this.maximo;
      this._asegurarEspacio(ahora);
      this.ips.set(ip, { desde: ahora, cuenta: 1 });
      return { registrar: true, omitidosPrevios };
    }
    actual.cuenta++;
    return { registrar: actual.cuenta <= this.maximo, omitidosPrevios };
  }

  // con muchas IPs distintas (por ejemplo, origen falsificado) se limpia lo vencido y, si aun
  // asi no cabe, se descarta la mas antigua para que el mapa no crezca sin limite
  _asegurarEspacio(ahora) {
    if (this.ips.size < this.maxIps) return;
    for (const [ip, dato] of this.ips) if (ahora - dato.desde >= this.ventanaMs) this.ips.delete(ip);
    if (this.ips.size >= this.maxIps) this.ips.delete(this.ips.keys().next().value);
  }
}

module.exports = LimitadorRafagas;
