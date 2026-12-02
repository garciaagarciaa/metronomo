// Procesador de audio que corre aparte de la pantalla: recibe lo que entra por el micrófono y lo manda, en trozos,
// a la página. Así la grabación no se corta aunque la pantalla esté ocupada dibujando.

class Captura extends AudioWorkletProcessor {
  constructor() {
    super();
    this.trozo = new Float32Array(4096);
    this.n = 0;
  }

  process(entradas) {
    const canal = entradas[0] && entradas[0][0];
    if (!canal) return true;
    for (let i = 0; i < canal.length; i++) {
      this.trozo[this.n++] = canal[i];
      if (this.n === this.trozo.length) {
        this.port.postMessage(this.trozo.slice());
        this.n = 0;
      }
    }
    return true;     // seguir funcionando
  }
}

registerProcessor('captura', Captura);
