// El reloj de práctica: cuenta regresiva o cronómetro.
//
// Va acoplado al Play del metrónomo: corre mientras el metrónomo suena y se pausa cuando se detiene.
// Una "tanda" es lo que lleva el reloj desde que se reinicia: puede pausarse y continuar, y termina cuando
// una cuenta regresiva llega a cero. El tiempo se mide con el reloj monotónico del navegador (no se desfasa si
// el usuario cambia la hora del sistema).

export class Carrera {
  // leerTiempo() devuelve { modo, duracion, detener } de la sesión activa · alTerminar() se llama al llegar a cero
  constructor({ leerTiempo, alTerminar, ahora = () => performance.now() }) {
    this.leerTiempo = leerTiempo;
    this.alTerminar = alTerminar;
    this.ahora = ahora;
    this.reiniciar();
  }

  reiniciar() {
    this.acumulado = 0;      // segundos de los tramos que ya se pausaron
    this.desde = null;       // instante en que arrancó el tramo actual (null = en pausa)
    this.terminada = false;  // la cuenta regresiva llegó a cero
  }

  get corriendo() { return this.desde !== null; }
  get transcurrido() { return this.acumulado + (this.desde === null ? 0 : (this.ahora() - this.desde) / 1000); }
  get restante() { return Math.max(0, this.leerTiempo().duracion - this.transcurrido); }
  // ¿Hay una tanda a medias? (sirve para mostrar el reloj en la pantalla principal)
  get enCurso() { return this.corriendo || this.acumulado > 0; }

  empezar() {
    if (this.desde === null) this.desde = this.ahora();
  }

  pausar() {
    if (this.desde === null) return;
    this.acumulado += (this.ahora() - this.desde) / 1000;
    this.desde = null;
  }

  // Se llama varias veces por segundo: si la cuenta regresiva llegó a cero, la termina.
  revisar() {
    const t = this.leerTiempo();
    if (t.modo !== 'regresiva' || !this.corriendo || this.terminada || this.transcurrido < t.duracion) return;
    this.pausar();
    this.acumulado = t.duracion;
    this.terminada = true;
    this.alTerminar();
  }
}
