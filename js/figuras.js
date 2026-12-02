// Las figuras rítmicas y su simbología, dibujadas como notación musical (SVG) en vez de usar letras del sistema.
//
// Cada figura se describe con una lista de notas y de "vigas" (las barras que unen las notas):
//   notas: { x, tipo }  →  'negra' · 'corchea' (con bandera) · 'viga' (su viga la dibuja `haz`) · 'silencio' (silencio de corchea)
//   haz:   { de, a, nivel }  →  una viga entre la nota `de` y la nota `a`; nivel 1 = corcheas, nivel 2 = semicorcheas
//   grupo: { de, a, texto }  →  el número de un grupillo (3, 5, 6) sobre las notas
// Qué golpes se tocan dentro de cada tiempo lo decide el motor (PATRONES en motor.js); aquí solo se dibuja.

export const FIGURAS = {
  negras: {
    nombre: 'Negras',
    notas: [{ x: 36, tipo: 'negra' }],
  },
  corcheas: {
    nombre: 'Corcheas',
    notas: [{ x: 26, tipo: 'viga' }, { x: 46, tipo: 'viga' }],
    haz: [{ de: 0, a: 1, nivel: 1 }],
  },
  tresillos: {
    nombre: 'Tresillos',
    notas: [{ x: 18, tipo: 'viga' }, { x: 36, tipo: 'viga' }, { x: 54, tipo: 'viga' }],
    haz: [{ de: 0, a: 2, nivel: 1 }],
    grupo: { de: 0, a: 2, texto: '3' },
  },
  semicorcheas: {
    nombre: 'Semicorcheas',
    notas: [{ x: 14, tipo: 'viga' }, { x: 28, tipo: 'viga' }, { x: 42, tipo: 'viga' }, { x: 56, tipo: 'viga' }],
    haz: [{ de: 0, a: 3, nivel: 1 }, { de: 0, a: 3, nivel: 2 }],
  },
  quintillos: {
    nombre: 'Quintillos',
    notas: [11, 23, 35, 47, 59].map((x) => ({ x, tipo: 'viga' })),
    haz: [{ de: 0, a: 4, nivel: 1 }, { de: 0, a: 4, nivel: 2 }],
    grupo: { de: 0, a: 4, texto: '5' },
  },
  seisillos: {
    nombre: 'Seisillos',
    notas: [9, 20, 31, 42, 53, 64].map((x) => ({ x, tipo: 'viga' })),
    haz: [{ de: 0, a: 5, nivel: 1 }, { de: 0, a: 5, nivel: 2 }],
    grupo: { de: 0, a: 5, texto: '6' },
  },
  galope: {   // una corchea y dos semicorcheas
    nombre: 'Galope',
    notas: [{ x: 20, tipo: 'viga' }, { x: 38, tipo: 'viga' }, { x: 54, tipo: 'viga' }],
    haz: [{ de: 0, a: 2, nivel: 1 }, { de: 1, a: 2, nivel: 2 }],
  },
  swing: {    // negra + corchea dentro de un tresillo: el primer golpe dura 2/3 y el segundo 1/3
    nombre: 'Swing',
    notas: [{ x: 24, tipo: 'negra' }, { x: 48, tipo: 'corchea' }],
    grupo: { de: 0, a: 1, texto: '3' },
  },
  contratiempo: {   // silencio de corchea y corchea: solo suena la segunda mitad del tiempo
    nombre: 'Contratiempo',
    notas: [{ x: 24, tipo: 'silencio' }, { x: 48, tipo: 'corchea' }],
  },
};

export const ORDEN_FIGURAS = ['negras', 'corcheas', 'tresillos', 'semicorcheas', 'quintillos', 'seisillos', 'galope', 'swing', 'contratiempo'];

const ARRIBA = 14;       // dónde terminan las plicas (el palito de cada nota)
const CABEZA_Y = 37;     // altura de la cabeza de las notas
const plica = (x) => x + 4.4;

function cabeza(x) {
  return `<ellipse cx="${x}" cy="${CABEZA_Y}" rx="4.9" ry="3.6" transform="rotate(-22 ${x} ${CABEZA_Y})"/>`;
}
function palito(x) {
  return `<line x1="${plica(x)}" y1="${CABEZA_Y - 1}" x2="${plica(x)}" y2="${ARRIBA}" stroke="currentColor" stroke-width="1.7"/>`;
}
function bandera(x) {
  const px = plica(x);
  return `<path d="M${px} ${ARRIBA} C${px} ${ARRIBA + 8} ${px + 10} ${ARRIBA + 9} ${px + 7.5} ${ARRIBA + 18}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`;
}
function silencioCorchea(x) {
  return `<circle cx="${x - 2.6}" cy="24.5" r="2.4"/>`
    + `<path d="M${x - 1.6} 24.2 Q${x + 1.8} 24.4 ${x + 3.2} 19.6 L${x - 1.8} 38" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`;
}

// Devuelve el dibujo de una figura como texto SVG (usa el color del texto que lo rodea).
export function figuraSvg(id) {
  const f = FIGURAS[id] ?? FIGURAS.negras;
  let o = '';
  for (const n of f.notas) {
    if (n.tipo === 'silencio') { o += silencioCorchea(n.x); continue; }
    o += cabeza(n.x) + palito(n.x);
    if (n.tipo === 'corchea') o += bandera(n.x);
  }
  for (const h of f.haz ?? []) {
    const x1 = plica(f.notas[h.de].x) - 0.85;
    const x2 = plica(f.notas[h.a].x) + 0.85;
    o += `<rect x="${x1}" y="${ARRIBA + (h.nivel - 1) * 5.4}" width="${x2 - x1}" height="3.2" rx="0.4"/>`;
  }
  if (f.grupo) {
    const x1 = plica(f.notas[f.grupo.de].x) - 1;
    const x2 = plica(f.notas[f.grupo.a].x) + 1;
    const medio = (x1 + x2) / 2;
    o += `<path d="M${x1} 12 V8 H${medio - 6} M${medio + 6} 8 H${x2} V12" fill="none" stroke="currentColor" stroke-width="1.2"/>`
      + `<text x="${medio}" y="11.4" text-anchor="middle" font-size="10.5" font-weight="700" font-family="system-ui, sans-serif">${f.grupo.texto}</text>`;
  }
  return `<svg viewBox="0 0 72 48" fill="currentColor" aria-hidden="true" focusable="false">${o}</svg>`;
}
