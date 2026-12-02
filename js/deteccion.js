// Detección de tempo: recibe audio (una lista de muestras) y calcula a cuántos BPM va la música.
// Todo ocurre en el dispositivo; el audio no se envía a ninguna parte.
//
// Cómo funciona, en cuatro pasos:
//   1. ONDA → ENERGÍA: se mide, cada ~5 ms, cuánto "aparece" de sonido nuevo en cada zona de frecuencias
//      (los golpes, rasgueos y notas que empiezan hacen que suba de golpe). Eso da una curva de "ataques".
//   2. AUTOCORRELACIÓN: se compara la curva consigo misma, desplazada en el tiempo. Si la música tiene pulso,
//      la curva se parece a sí misma cuando se desplaza exactamente un tiempo, dos tiempos, tres…
//   3. PEINE: para cada tempo posible se promedia el parecido en sus múltiplos (1×, 2×, 3×, 4× el periodo).
//      Mirar varios múltiplos hace el resultado más estable y mucho más preciso (da décimas de BPM).
//   4. PREFERENCIA: entre tempos que se parecen (mitad, doble) se favorece el rango donde suele sentirse el pulso
//      (alrededor de 110 BPM). Siempre se ofrecen la mitad y el doble, porque a veces lo correcto es otro.

const TAMANO_VENTANA = 1024;       // muestras que se analizan a la vez
const NUM_BANDAS = 24;
const BPM_MIN = 40;
const BPM_MAX = 240;
const BPM_CENTRO = 110;            // donde el oído suele sentir el pulso
const ANCHO_PREFERENCIA = 1.1;     // en octavas
const BPM_DOBLE_MAX = 200;         // hasta qué tempo se acepta "el doble casi empata"
// Cuánto debe valer el doble, comparado con el tempo lento, para elegirlo. Medido con audio de prueba: clics rápidos de
// verdad dan ≈ 1.0; una batería con hi-hat en corcheas, 0.87–0.90; un rasgueo sincopado, 0.97. Se pide casi un empate exacto
// para no confundir las corcheas con el pulso: ante la duda se queda el tempo más lento (y se ofrece el doble).
const UMBRAL_DOBLE = 0.98;

// ---------- FFT (Transformada de Fourier) ----------
// Descompone un trozo de onda en sus frecuencias. Versión clásica "radix-2", en el mismo lugar.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let largo = 2; largo <= n; largo <<= 1) {
    const mitad = largo >> 1;
    const ang = (-2 * Math.PI) / largo;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += largo) {
      let cr = 1, ci = 0;
      for (let k = 0; k < mitad; k++) {
        const a = i + k, b = a + mitad;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

// ---------- Paso 1: curva de ataques ----------
// Devuelve { curva, porSegundo }: un valor por cada ~5 ms, que sube cuando empieza un sonido nuevo.
export function curvaDeAtaques(muestras, tasa) {
  const salto = Math.max(1, Math.round(tasa / 172));           // ~5.8 ms
  const cuadros = Math.floor((muestras.length - TAMANO_VENTANA) / salto);
  if (cuadros < 8) return null;

  let pico = 0;
  for (let i = 0; i < muestras.length; i++) { const a = Math.abs(muestras[i]); if (a > pico) pico = a; }
  if (pico < 1e-4) return null;                                  // silencio
  const escala = 1 / pico;                                       // así no importa qué tan fuerte llegó el audio

  const ventana = new Float32Array(TAMANO_VENTANA);
  for (let i = 0; i < TAMANO_VENTANA; i++) ventana[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (TAMANO_VENTANA - 1));

  // Bandas de frecuencia repartidas "a la musical" (más finas en graves) de 60 Hz a 10 kHz.
  const hz = tasa / TAMANO_VENTANA;
  const fMax = Math.min(10000, tasa / 2 - hz);
  const bordes = [];
  for (let b = 0; b <= NUM_BANDAS; b++) bordes.push(Math.max(1, Math.round((60 * (fMax / 60) ** (b / NUM_BANDAS)) / hz)));
  for (let b = 1; b <= NUM_BANDAS; b++) if (bordes[b] <= bordes[b - 1]) bordes[b] = bordes[b - 1] + 1;

  const re = new Float64Array(TAMANO_VENTANA), im = new Float64Array(TAMANO_VENTANA);
  let anterior = new Float64Array(NUM_BANDAS);
  const actual = new Float64Array(NUM_BANDAS);
  const flujo = new Float64Array(cuadros);

  for (let c = 0; c < cuadros; c++) {
    const inicio = c * salto;
    for (let i = 0; i < TAMANO_VENTANA; i++) { re[i] = muestras[inicio + i] * escala * ventana[i]; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < NUM_BANDAS; b++) {
      let suma = 0;
      for (let k = bordes[b]; k < bordes[b + 1]; k++) suma += Math.hypot(re[k], im[k]);
      // Se comprime con logaritmo: así un golpe suave de guitarra pesa casi como uno de batería.
      actual[b] = Math.log1p((1000 * suma) / ((bordes[b + 1] - bordes[b]) * (TAMANO_VENTANA / 4)));
    }
    if (c > 0) {
      let f = 0;
      for (let b = 0; b < NUM_BANDAS; b++) { const d = actual[b] - anterior[b]; if (d > 0) f += d; }   // solo cuenta lo que SUBE
      flujo[c] = f;
    }
    anterior.set(actual);
  }

  // Se quita la parte lenta (el "piso" de ruido y las notas sostenidas) y se deja solo lo que sobresale.
  const porSegundo = tasa / salto;
  const radio = Math.max(2, Math.round(0.25 * porSegundo));
  const acumulado = new Float64Array(cuadros + 1);
  for (let i = 0; i < cuadros; i++) acumulado[i + 1] = acumulado[i] + flujo[i];
  const curva = new Float64Array(cuadros);
  for (let i = 0; i < cuadros; i++) {
    const a = Math.max(0, i - radio), b = Math.min(cuadros, i + radio + 1);
    const media = (acumulado[b] - acumulado[a]) / (b - a);
    curva[i] = Math.max(0, flujo[i] - media);
  }
  return { curva, porSegundo };
}

// ---------- Paso 2: autocorrelación ----------
// r[l] = qué tanto se parece la curva a sí misma desplazada l cuadros (1 = idéntica).
function autocorrelacion(curva, maxDesfase) {
  const n = curva.length;
  let media = 0;
  for (let i = 0; i < n; i++) media += curva[i];
  media /= n;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = curva[i] - media;
  const r = new Float64Array(maxDesfase + 1);
  for (let l = 0; l <= maxDesfase; l++) {
    let suma = 0;
    for (let i = 0; i + l < n; i++) suma += x[i] * x[i + l];
    r[l] = suma / (n - l);                 // dividir entre cuántos pares hay evita que los desfases largos parezcan débiles
  }
  const cero = r[0] || 1e-12;
  for (let l = 0; l <= maxDesfase; l++) r[l] /= cero;
  return r;
}

const valorEn = (r, x) => {                // r en un desfase que no es entero (interpolación lineal)
  const i = Math.floor(x), f = x - i;
  if (i + 1 >= r.length) return i < r.length ? r[i] : 0;
  return r[i] * (1 - f) + r[i + 1] * f;
};

// ---------- Paso 3: peine ----------
// Promedio del parecido en los múltiplos del periodo `L` (en cuadros), mientras quepan en `maxDesfase`.
function peine(r, L, maxDesfase) {
  const m = Math.max(1, Math.floor(maxDesfase / L));
  let suma = 0;
  for (let k = 1; k <= m; k++) suma += valorEn(r, k * L);
  return suma / m;
}

const preferencia = (bpm) => Math.exp(-0.5 * (Math.log2(bpm / BPM_CENTRO) / ANCHO_PREFERENCIA) ** 2);

// ---------- Todo junto ----------
// Devuelve { bpm, confianza (0 a 1), nivel: 'alta' | 'media' | 'baja', alternativas: [mitad, doble] }
// o null si no hay nada que analizar (silencio o muy poco audio).
export function detectarTempo(muestras, tasa) {
  const analisis = curvaDeAtaques(muestras, tasa);
  if (!analisis) return null;
  const { curva, porSegundo } = analisis;
  const segundos = curva.length / porSegundo;
  if (segundos < 3) return null;

  const maxSeg = Math.min(5, segundos * 0.5);
  const maxDesfase = Math.floor(maxSeg * porSegundo);
  const r = autocorrelacion(curva, maxDesfase);

  // Búsqueda gruesa sobre todos los tempos posibles, con preferencia por el rango habitual.
  const desdeL = (porSegundo * 60) / BPM_MAX, hastaL = Math.min((porSegundo * 60) / BPM_MIN, maxDesfase);
  let mejorL = desdeL, mejorPuntaje = -Infinity;
  for (let L = desdeL; L <= hastaL; L += 0.25) {
    const bpm = (porSegundo * 60) / L;
    const puntaje = peine(r, L, maxDesfase) * preferencia(bpm);
    if (puntaje > mejorPuntaje) { mejorPuntaje = puntaje; mejorL = L; }
  }

  // Afinado: alrededor de un periodo, sin preferencia, en pasos muy finos (da décimas de BPM).
  const afinar = (L0) => {
    let L = L0, valor = -Infinity;
    for (let l = L0 * 0.97; l <= L0 * 1.03; l += 0.02) {
      const v = peine(r, l, maxDesfase);
      if (v > valor) { valor = v; L = l; }
    }
    return { L, valor };
  };
  let elegido = afinar(mejorL);

  // Desempate entre un tempo y su doble: en un pulso perfecto, tocar "cada segundo golpe" se parece tanto como tocarlos
  // todos, y no hay forma de distinguirlos por parecido. Pero al revés no pasa: si el tempo verdadero es el rápido, el
  // lento es un subconjunto suyo. Así que, si el doble casi empata, es el pulso verdadero (hasta un límite razonable).
  let razonDoble = null;         // qué tan cerca estuvo de empatar el doble (para las pruebas)
  while ((porSegundo * 60) / (elegido.L / 2) <= BPM_DOBLE_MAX) {
    const doble = afinar(elegido.L / 2);
    razonDoble = doble.valor / elegido.valor;
    if (razonDoble >= UMBRAL_DOBLE) elegido = doble;
    else break;
  }
  const bpm = (porSegundo * 60) / elegido.L;
  const finoValor = elegido.valor;

  // Confianza: qué tan claro es el pulso (parecido promedio en sus múltiplos).
  const confianza = Math.max(0, Math.min(1, (finoValor - 0.08) / 0.4));
  const nivel = confianza >= 0.6 ? 'alta' : confianza >= 0.3 ? 'media' : 'baja';

  const alternativas = [bpm / 2, bpm * 2].filter((b) => b >= 30 && b <= 300);
  return { bpm, confianza, nivel, alternativas, metricas: { parecido: finoValor, segundos, razonDoble } };
}
