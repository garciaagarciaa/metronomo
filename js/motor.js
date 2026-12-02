// El motor del metrónomo: decide CUÁNDO suena cada clic.
//
// Por qué es preciso: los temporizadores normales de JavaScript (setTimeout) se atrasan cuando el
// navegador está ocupado. El reloj de audio (`ctx.currentTime`) no. Así que el truco es:
//   1. Cada 25 ms un "latido" se asoma al futuro cercano (120 ms).
//   2. Todo clic que caiga ahí se programa en el reloj de audio, con su instante exacto.
//   3. Aunque el latido llegue tarde, el clic ya está programado y suena a tiempo.
//
// Cuando la app se esconde (cambiar de app, bloquear el teléfono) el navegador frena los temporizadores de la página
// hasta ~1 vez por segundo. Dos defensas:
//   • El latido vive en un "worker" (un proceso aparte), que el navegador no frena igual.
//   • Con la app escondida el motor programa ~3 segundos hacia adelante en cada vistazo, así que aunque el latido
//     llegara solo cada segundo, los clics ya estarían puestos en su lugar exacto.
// Si aun así se atrasara, se saltan tiempos ENTEROS (manteniendo el pulso) en vez de reiniciar la cuenta.

import { sonar, cargarVoz } from './sonidos.js';
import { redondear } from './utilidades.js';

const REVISAR_MS = 25;      // cada cuánto late el latido
const MIRAR_S = 0.12;       // cuánto futuro programa en cada vistazo, con la app a la vista
const MIRAR_LEJOS_S = 3;    // y con la app escondida
const TOLERANCIA_S = 0.03;  // un tiempo que ya empezó hace más que esto se salta en vez de sonar tarde
const DESTELLO_S = 0.09;    // cuánto dura encendido el bloque de cada tiempo

// Cómo se divide cada tiempo. `o` es en qué parte del tiempo cae el golpe (0 = al inicio, 0.5 = a la mitad).
// 'acento' usa la fuerza del tiempo (fuerte / suave / silencio); 'sub' es una subdivisión, más bajita.
const golpe = (o, tipo = 'sub') => ({ o, tipo });
export const PATRONES = {
  negras: [golpe(0, 'acento')],
  corcheas: [golpe(0, 'acento'), golpe(1 / 2)],
  tresillos: [golpe(0, 'acento'), golpe(1 / 3), golpe(2 / 3)],
  semicorcheas: [golpe(0, 'acento'), golpe(1 / 4), golpe(2 / 4), golpe(3 / 4)],
  quintillos: [golpe(0, 'acento'), golpe(1 / 5), golpe(2 / 5), golpe(3 / 5), golpe(4 / 5)],
  seisillos: [golpe(0, 'acento'), golpe(1 / 6), golpe(2 / 6), golpe(3 / 6), golpe(4 / 6), golpe(5 / 6)],
  galope: [golpe(0, 'acento'), golpe(1 / 2), golpe(3 / 4)],
  swing: [golpe(0, 'acento'), golpe(2 / 3)],
  contratiempo: [golpe(1 / 2, 'acento')],
};

// El latido: llama a `alLatir` cada `ms` milisegundos desde un worker. Si el navegador no deja crear workers,
// se usa un temporizador normal (funciona igual, solo que con la app escondida se frena más).
function crearLatido(ms, alLatir) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: 'text/javascript' }));
    const trabajador = new Worker(url);
    trabajador.onmessage = alLatir;
    return { parar() { trabajador.terminate(); URL.revokeObjectURL(url); } };
  } catch {
    const id = setInterval(alLatir, ms);
    return { parar() { clearInterval(id); } };
  }
}

export class Motor {
  constructor() {
    this.bpm = 100;
    this.acentos = [2, 1, 1, 1];     // por tiempo: 2 fuerte, 1 suave, 0 silencio
    this.patron = PATRONES.negras;
    this.sonido = 'madera';
    this._volumen = 0.8;
    this.den = 4;                    // unidad del compás (2 = blanca, 4 = negra, 8 = corchea, 16 = semicorchea)
    this.alFinalDeCompas = null;     // aviso al terminar cada compás
    // Aumento gradual: { activo, sube, meta, cada, unidad }. El motor lo cuenta él mismo, con su reloj de audio,
    // y avisa con alSubirTempo(nuevoBpm, instante) cada vez que sube.
    this.aumento = null;
    this.progresoAumento = 0;        // compases o segundos que lleva el tramo actual
    this.alSubirTempo = null;
    // Aviso de que ya casi termina la cuenta regresiva: devuelve cuántos segundos faltan (o null si no hay cuenta regresiva
    // corriendo). Los últimos dos compases completos que quepan suenan con todos los tiempos en acento fuerte.
    this.restanteCuenta = null;
    this.compasFinal = false;        // ¿el compás que está sonando es uno de esos dos?

    this.enSegundoPlano = false;     // la app está escondida: se programa más lejos (lo pone la app)
    this.ctx = null;
    this.maestro = null;
    this.sonando = false;
    this.cola = [];                  // tiempos programados que aún no se muestran en pantalla
    this.ultimo = null;
    this.registro = null;            // solo para pruebas: guarda cada golpe programado
    this.sinAudio = false;           // solo para pruebas: no crea sonidos
  }

  get volumen() { return this._volumen; }
  set volumen(v) {
    this._volumen = v;
    if (this.maestro) this.maestro.gain.value = v;
  }

  // El BPM siempre cuenta NEGRAS. En un compás de unidad 8 (como 6/8 o 7/8) cada tiempo es una corchea,
  // o sea media negra, y dura la mitad: 60 / BPM × 4 / unidad.
  reiniciarAumento() { this.progresoAumento = 0; }

  // ¿El compás que empieza en `t0` es uno de los últimos dos compases COMPLETOS que caben en la cuenta regresiva?
  // Se calcula al empezar cada compás, con el tempo de ese momento, así sigue siendo correcto si el tempo va subiendo.
  // Si sobra un pedazo de compás al final (menos de uno entero), ese pedazo suena normal.
  _esCompasFinal(t0, duracionTiempo) {
    if (!this.restanteCuenta) return false;
    const ahora = this.restanteCuenta();
    if (ahora === null) return false;
    const faltara = ahora - (t0 - this.ctx.currentTime);       // lo que faltará cuando empiece este compás
    const compas = this.acentos.length * duracionTiempo;
    const caben = Math.floor(faltara / compas + 1e-6);
    return caben >= 1 && caben <= 2;
  }

  // Se llama al terminar cada tiempo. Cuando el tramo se completa, el tempo sube al INICIO del siguiente tiempo,
  // así el cambio cae justo en el pulso y no a media nota.
  _contarAumento(duracionTiempo, finDeCompas) {
    const a = this.aumento;
    if (!a || !a.activo) return;
    if (a.unidad === 'segundos') this.progresoAumento += duracionTiempo;   // tiempo medido con los propios tiempos del metrónomo
    else if (finDeCompas) this.progresoAumento += 1;
    if (this.progresoAumento + 1e-9 < a.cada) return;
    this.progresoAumento -= a.cada;           // lo que sobra cuenta para el siguiente tramo
    if (this.progresoAumento < 0) this.progresoAumento = 0;
    if (this.bpm >= a.meta) return;           // ya está en la meta: se queda ahí
    this.bpm = Math.min(a.meta, redondear(this.bpm + a.sube, 3));
    if (this.alSubirTempo) this.alSubirTempo(this.bpm, this.inicioTiempo);
  }

  duracionTiempo() { return (60 / this.bpm) * (4 / this.den); }

  // El contexto de audio solo puede crearse/activarse tras un toque del usuario (regla de iPhone y Chrome).
  async _prepararAudio() {
    if (!this.ctx) {
      const Contexto = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Contexto({ latencyHint: 'interactive' });
      this._crearMaestro();
      this._vigilar(this.ctx);
    }
    if (this.ctx.state !== 'running') {
      // Si el navegador no responde, no se espera para siempre.
      await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
    }
  }

  // iOS puede interrumpir el audio (otra app que reproduce, una llamada, bloquear el teléfono). Si pasa mientras
  // suena el metrónomo, se intenta reanudar; `alEstadoAudio(true|false)` avisa a la pantalla si hay sonido o no.
  _vigilar(ctx) {
    ctx.addEventListener?.('statechange', () => {
      if (ctx !== this.ctx || !this.sonando) return;
      if (ctx.state === 'running') this._avisarAudio(true); else this.recuperar();
    });
  }

  _avisarAudio(ok) {
    if (this.audioOk === ok) return;
    this.audioOk = ok;
    if (this.alEstadoAudio) this.alEstadoAudio(ok);
  }

  // Intenta que vuelva el sonido: primero reanudar el mismo audio; si iOS no lo permite, crear uno nuevo y seguir
  // la cuenta donde iba. Se llama al detectar la interrupción, al volver a la app y al tocar la pantalla.
  async recuperar() {
    if (!this.sonando || !this.ctx || this.recuperando) return;
    if (this.ctx.state === 'running') { this._avisarAudio(true); return; }
    this.recuperando = true;
    try {
      await Promise.race([this.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 800))]);
      if (this.ctx.state !== 'running' && this.sonando) {
        const vieja = this.ctx;
        const Contexto = window.AudioContext || window.webkitAudioContext;
        this.ctx = new Contexto({ latencyHint: 'interactive' });
        this._crearMaestro();
        this._vigilar(this.ctx);
        vieja.close?.().catch(() => {});
        await Promise.race([this.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 800))]);
        await this.prepararSonido();
        this.cola.length = 0;
        this.ultimo = null;
        this.inicioTiempo = this.ctx.currentTime + 0.08;     // la cuenta (this.tiempo) sigue donde iba
      }
    } finally {
      this.recuperando = false;
    }
    if (this.sonando) this._avisarAudio(this.ctx.state === 'running');
  }

  // Si el sonido elegido necesita grabaciones (la voz), se cargan antes de usarlo.
  async prepararSonido() {
    if (this.sonido === 'voz' && this.ctx && !this.sinAudio) {
      try { await cargarVoz(this.ctx); } catch (error) { console.error('No se pudo cargar la voz', error); }
    }
  }

  // Al cambiar el compás: se ajusta la cuenta si el compás quedó más corto de lo que ya iba.
  ajustarCompas(acentos, den) {
    this.acentos = acentos;
    this.den = den;
    if (this.tiempo >= acentos.length) this.tiempo = 0;
  }

  _crearMaestro() {
    this.maestro = this.ctx.createGain();
    this.maestro.gain.value = this._volumen;
    this.maestro.connect(this.ctx.destination);
  }

  async iniciar() {
    if (this.sonando) return;
    this.sonando = true;
    await this._prepararAudio();
    await this.prepararSonido();
    if (!this.sonando) return;       // se pidió detener mientras se activaba el audio
    this.tiempo = 0;
    this.compasFinal = false;
    this.ultimo = null;
    this.cola.length = 0;
    this.inicioTiempo = this.ctx.currentTime + 0.08;
    this._planificar();
    this.latido = crearLatido(REVISAR_MS, () => this._planificar());
    this.audioOk = null;
    this._avisarAudio(this.ctx.state === 'running');
  }

  detener() {
    this.sonando = false;
    this.audioOk = null;
    if (this.alEstadoAudio) this.alEstadoAudio(true);
    if (this.latido) { this.latido.parar(); this.latido = null; }
    this.cola.length = 0;
    this.ultimo = null;
    // Lo ya programado (hasta un tiempo entero hacia adelante) seguiría sonando. Para cortarlo de golpe
    // se desconecta el volumen maestro y se crea uno nuevo.
    if (this.maestro) {
      this.maestro.disconnect();
      this._crearMaestro();
    }
  }

  alternar() {
    if (this.sonando) this.detener();
    else return this.iniciar();
  }

  // Avanza un tiempo sin tocarlo: se usa para saltar los que ya pasaron. Lleva la cuenta igual que si hubiera sonado
  // (qué tiempo del compás sigue, el aumento gradual), para que al retomar el pulso y el tempo sean los correctos.
  _saltarTiempo(dur) {
    this.inicioTiempo += dur;
    this.tiempo = (this.tiempo + 1) % this.acentos.length;
    const finDeCompas = this.tiempo === 0;
    this._contarAumento(dur, finDeCompas);
    if (finDeCompas && this.alFinalDeCompas) this.alFinalDeCompas();
  }

  // Programa todos los tiempos que empiecen dentro de los próximos 120 ms (o ~3 s con la app escondida).
  _planificar() {
    const ctx = this.ctx;
    if (!ctx) return;
    const ahora = ctx.currentTime;
    const horizonte = ahora + (this.enSegundoPlano ? MIRAR_LEJOS_S : MIRAR_S);

    // Si el latido se atrasó (la app estuvo dormida) y ya pasaron tiempos enteros, se SALTAN en vez de reiniciar desde "ahora":
    // así el pulso se conserva y el tempo sigue siendo el mismo. (Antes se reiniciaba, y con el latido frenado a 1 por segundo
    // sonaba un clic por segundo: a 120 BPM se oía a 60.)
    while (this.inicioTiempo < ahora - TOLERANCIA_S) this._saltarTiempo(this.duracionTiempo());

    while (this.inicioTiempo < horizonte) {
      const dur = this.duracionTiempo();
      const t0 = this.inicioTiempo;
      if (this.tiempo === 0) this.compasFinal = this._esCompasFinal(t0, dur);
      // En los dos compases finales todo suena como acento fuerte, aunque el compás tenga tiempos suaves o en silencio.
      const nivel = this.compasFinal ? 2 : (this.acentos[this.tiempo] ?? 1);

      // El destello visual se muestra en el mismo instante en que suena este tiempo.
      this.cola.push({ t: t0, tiempo: this.tiempo });

      for (const g of this.patron) {
        const t = t0 + g.o * dur;
        if (g.tipo === 'acento') {
          if (nivel > 0) this._tocar(t, nivel === 2 ? 'fuerte' : 'suave', this.tiempo);   // nivel 0 = silencio
        } else {
          this._tocar(t, 'sub');
        }
      }

      this._saltarTiempo(dur);       // ya sonó este tiempo: se pasa al siguiente (misma cuenta que al saltar)
    }
    if (this.cola.length > 64) this.cola.splice(0, this.cola.length - 64);  // por si la pantalla no se está redibujando
  }

  _tocar(t, nivel, indice = 0) {
    if (this.registro) this.registro.push({ t, nivel });
    if (!this.sinAudio) sonar(this.sonido, this.ctx, this.maestro, t, nivel, indice);
  }

  // Sonido de muestra (para escucharlo antes de elegirlo, etapa 2).
  async muestra(id) {
    await this._prepararAudio();
    if (id === 'voz') await cargarVoz(this.ctx);
    sonar(id, this.ctx, this.maestro, this.ctx.currentTime + 0.02, 'fuerte', 0);
  }

  // Lo consulta la pantalla en cada cuadro: ¿qué tiempo está "destellando" ahora? (-1 = ninguno)
  // Se descuenta la latencia de salida para que la luz coincida con lo que realmente se escucha.
  tiempoEncendido() {
    if (!this.ctx || !this.sonando) return -1;
    const ahora = this.ctx.currentTime - (this.ctx.outputLatency || 0) - (this.ctx.baseLatency || 0);
    while (this.cola.length && this.cola[0].t <= ahora) this.ultimo = this.cola.shift();
    return this.ultimo && ahora - this.ultimo.t < DESTELLO_S ? this.ultimo.tiempo : -1;
  }
}
