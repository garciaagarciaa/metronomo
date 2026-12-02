// Los sonidos del metrónomo se generan con Web Audio: nada que descargar y suenan igual en iPhone y Mac.
// Cada sonido programa su propia onda en el instante `t` del reloj de audio.

let bufferRuido = null;
function ruido(ctx) {
  // Un segundo de ruido blanco que se reutiliza para los golpes (aro, hi-hat, ataque de la madera).
  if (!bufferRuido || bufferRuido.sampleRate !== ctx.sampleRate) {
    bufferRuido = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = bufferRuido.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return bufferRuido;
}

// Sube el volumen casi de golpe y lo deja caer. Las rampas exponenciales no pueden partir de 0, por eso 0.0001.
function envolvente(gain, t, pico, ataque, caida) {
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(pico, t + ataque);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + ataque + caida);
}

// Un tono (opcionalmente con la frecuencia deslizándose de `f` a `fFinal`).
function tono(ctx, destino, t, { tipo = 'sine', f, fFinal, pico, ataque = 0.001, caida }) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = tipo;
  osc.frequency.setValueAtTime(f, t);
  if (fFinal) osc.frequency.exponentialRampToValueAtTime(fFinal, t + ataque + caida);
  envolvente(g, t, pico, ataque, caida);
  osc.connect(g).connect(destino);
  osc.start(t);
  osc.stop(t + ataque + caida + 0.02);
}

// Un golpe de ruido filtrado.
function golpe(ctx, destino, t, { filtro = 'bandpass', f, q = 1, pico, caida }) {
  const fuente = ctx.createBufferSource();
  const fl = ctx.createBiquadFilter();
  const g = ctx.createGain();
  fuente.buffer = ruido(ctx);
  fl.type = filtro;
  fl.frequency.value = f;
  fl.Q.value = q;
  envolvente(g, t, pico, 0.001, caida);
  fuente.connect(fl).connect(g).connect(destino);
  fuente.start(t);
  fuente.stop(t + caida + 0.03);
}

// `a` indica si es acento (suena más agudo para distinguirse).
export const SONIDOS = {
  clic: {
    nombre: 'Clic', desc: 'Digital seco',
    hacer: (c, d, t, a) => tono(c, d, t, { tipo: 'square', f: a ? 2400 : 1800, pico: 0.35, caida: 0.012 }),
  },
  madera: {
    nombre: 'Madera', desc: 'Wood block',
    hacer: (c, d, t, a) => {
      tono(c, d, t, { f: a ? 1100 : 800, fFinal: a ? 900 : 650, pico: 1, caida: 0.07 });
      golpe(c, d, t, { f: 2200, q: 2, pico: 0.25, caida: 0.015 });
    },
  },
  clave: {
    nombre: 'Clave', desc: 'Brillante',
    hacer: (c, d, t, a) => {
      tono(c, d, t, { f: a ? 2800 : 2300, pico: 0.9, caida: 0.09 });
      tono(c, d, t, { f: a ? 4200 : 3450, pico: 0.3, caida: 0.05 });
    },
  },
  cencerro: {
    nombre: 'Cencerro', desc: 'Metálico',
    hacer: (c, d, t, a) => {
      const filtro = c.createBiquadFilter();
      filtro.type = 'bandpass';
      filtro.frequency.value = 900;
      filtro.Q.value = 1.2;
      filtro.connect(d);
      const k = a ? 1.12 : 1;
      tono(c, filtro, t, { tipo: 'square', f: 560 * k, pico: 0.5, caida: 0.26 });
      tono(c, filtro, t, { tipo: 'square', f: 845 * k, pico: 0.5, caida: 0.26 });
    },
  },
  aro: {
    nombre: 'Aro', desc: 'Rim de tarola',
    hacer: (c, d, t, a) => {
      golpe(c, d, t, { f: a ? 2100 : 1800, q: 1, pico: 0.8, caida: 0.08 });
      tono(c, d, t, { tipo: 'triangle', f: a ? 380 : 330, pico: 0.6, caida: 0.07 });
    },
  },
  hihat: {
    nombre: 'Hi-hat', desc: 'Cerrado',
    hacer: (c, d, t, a) => golpe(c, d, t, { filtro: 'highpass', f: a ? 8000 : 7000, pico: 0.6, caida: a ? 0.06 : 0.04 }),
  },
  bombo: {
    nombre: 'Bombo', desc: 'Grave',
    hacer: (c, d, t, a) => tono(c, d, t, { f: a ? 180 : 150, fFinal: 45, pico: 1.2, caida: 0.22 }),
  },
  beep: {
    nombre: 'Beep', desc: 'Electrónico',
    hacer: (c, d, t, a) => tono(c, d, t, { f: a ? 1320 : 880, pico: 0.6, ataque: 0.004, caida: 0.07 }),
  },
  // La voz es especial: no se sintetiza, usa grabaciones (ver más abajo). Aquí solo está para el menú.
  voz: { nombre: 'Voz', desc: 'Cuenta 1, 2, 3…', hacer: null },
};

// Qué tan fuerte suena cada nivel: el acento fuerte, el suave, y las subdivisiones (lo más bajito).
export const NIVELES = {
  fuerte: { acento: true, fuerza: 1 },
  suave: { acento: false, fuerza: 0.6 },
  sub: { acento: false, fuerza: 0.35 },
};

// ---------- La voz: "uno, dos, tres…" ----------
// Son 16 grabaciones (una por tiempo posible del compás). Se descargan una vez y se guardan decodificadas.
const NUM_VOCES = 16;
const vocesPorContexto = new WeakMap();

export async function cargarVoz(ctx) {
  if (vocesPorContexto.has(ctx)) return vocesPorContexto.get(ctx);
  const promesa = Promise.all(Array.from({ length: NUM_VOCES }, async (_, i) => {
    const url = new URL(`../audio/voz/${i + 1}.wav`, import.meta.url);
    const respuesta = await fetch(url);
    return ctx.decodeAudioData(await respuesta.arrayBuffer());
  }));
  vocesPorContexto.set(ctx, promesa);
  try {
    const voces = await promesa;
    vocesPorContexto.set(ctx, voces);
    return voces;
  } catch (error) {
    vocesPorContexto.delete(ctx);     // si falló la descarga, se podrá reintentar
    throw error;
  }
}

function sonarVoz(ctx, destino, t, nivel, indice) {
  const voces = vocesPorContexto.get(ctx);
  if (!Array.isArray(voces)) return;   // todavía no termina de cargar: ese tiempo queda en silencio
  const g = ctx.createGain();
  g.gain.value = nivel === 'fuerte' ? 1 : 0.65;
  g.connect(destino);
  const fuente = ctx.createBufferSource();
  fuente.buffer = voces[indice % NUM_VOCES];
  fuente.connect(g);
  fuente.start(t);
}

// Programa un sonido en el instante `t` del reloj de audio.
// `indice` es el número de tiempo dentro del compás (0 = el primero); lo usa la voz para decir "uno", "dos"…
export function sonar(id, ctx, destino, t, nivel = 'fuerte', indice = 0) {
  if (id === 'voz') {
    // La voz dice el número en cada tiempo. Las subdivisiones se marcan con un clic suave, para no hablar de más.
    if (nivel === 'sub') sonar('clic', ctx, destino, t, 'sub');
    else sonarVoz(ctx, destino, t, nivel, indice);
    return;
  }
  const sonido = SONIDOS[id] ?? SONIDOS.madera;
  const { acento, fuerza } = NIVELES[nivel];
  const g = ctx.createGain();
  g.gain.value = fuerza;
  g.connect(destino);
  sonido.hacer(ctx, g, t, acento);
}
