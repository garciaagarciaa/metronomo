// Funciones pequeñas que usan varias partes de la app.

export const BPM_MIN = 30;
export const BPM_MAX = 300;

export const limitar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor));

// Redondea a cierto número de decimales (redondear(92.4567, 2) → 92.46).
export function redondear(valor, decimales) {
  const f = 10 ** decimales;
  return Math.round(valor * f) / f;
}

// Cómo se muestra el tempo: hasta 3 decimales y sin ceros sobrantes (120 · 92.5 · 92.456).
export function formatoBpm(bpm) {
  return String(redondear(bpm, 3));
}

// Nombre clásico del tempo. Cada par es [límite superior, nombre]: el primero cuyo límite supere al BPM.
const TEMPOS = [
  [40, 'Grave'], [60, 'Largo'], [66, 'Larghetto'], [76, 'Adagio'], [108, 'Andante'],
  [120, 'Moderato'], [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto'], [Infinity, 'Prestissimo'],
];
export const nombreTempo = (bpm) => TEMPOS.find(([limite]) => bpm < limite)[1];

// Convierte lo que se escribió con el teclado en un tempo válido.
// Acepta punto o coma ("92,456"), redondea a 3 decimales y lo ajusta a 30–300.
// Devuelve null si no es un número, para ignorar la entrada.
export function leerBpm(texto) {
  const n = parseFloat(String(texto).trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return limitar(redondear(n, 3), BPM_MIN, BPM_MAX);
}

// ---------- Para la biblioteca de sesiones ----------

// Tiempo practicado: "menos de 1 min" · "48 min" · "1 h 05 min" · "5 h 40 min".
export function formatoDuracion(segundos) {
  const min = Math.floor(segundos / 60);
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

// "Hoy" · "Ayer" · "Hace 3 días" · "Hace 2 meses". Cuenta días de calendario, no bloques de 24 horas.
export function textoUltima(marca, ahora = Date.now()) {
  if (!marca) return 'Aún sin practicar';
  const dia = (t) => { const f = new Date(t); return new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime(); };
  const dias = Math.round((dia(ahora) - dia(marca)) / 86400000);
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 30) return `Hace ${dias} días`;
  if (dias < 365) { const m = Math.floor(dias / 30); return `Hace ${m} ${m === 1 ? 'mes' : 'meses'}`; }
  return 'Hace más de un año';
}

// Para buscar sin importar mayúsculas ni acentos ("camion" encuentra "Camión").
export const normalizar = (texto) => String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// ---------- Para el reloj y el aumento gradual ----------

// Lo que marca el reloj: "09:05" · "1:02:30".
export function formatoReloj(segundos) {
  const t = Math.max(0, Math.floor(segundos));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const dos = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${dos(m)}:${dos(s)}` : `${dos(m)}:${dos(s)}`;
}

// Duración en palabras, corta: "45 s" · "10 min" · "1 min 15 s" · "2 h 03 min".
export function formatoCorto(segundos) {
  const t = Math.round(segundos);
  if (t < 60) return `${t} s`;
  if (t < 3600) { const m = Math.floor(t / 60), s = t % 60; return s ? `${m} min ${s} s` : `${m} min`; }
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60);
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

// Cuánto tarda el aumento gradual en llegar a la meta. El tempo sube al terminar cada tramo, así que hay
// tantos tramos como pasos, y cada tramo se toca al tempo que tenía en ese momento (de, de+sube, de+2·sube…).
export function calcularAumento({ de, meta, sube, cada, unidad }, { num, den }) {
  const pasos = meta > de ? Math.ceil((meta - de) / sube) : 0;
  let segundos = 0;
  for (let k = 0; k < pasos; k++) {
    const bpm = de + k * sube;
    segundos += unidad === 'compases' ? cada * num * (60 / bpm) * (4 / den) : cada;
  }
  return { pasos, unidades: pasos * cada, segundos };
}

// Lo que se escribe en los ajustes del aumento gradual → un valor válido, o null si no es un número.
//   Desde y Meta: 30–300, hasta 3 decimales · Subir: 0.1–50, hasta 3 decimales · Cada: número entero
//   (1–64 compases, o 5–600 segundos). Acepta punto o coma.
export function limitesAumento(clave, unidad) {
  if (clave === 'sube') return [0.1, 50];
  if (clave === 'cada') return unidad === 'compases' ? [1, 64] : [5, 600];
  return [30, 300];                                   // de · meta
}
export function leerAjusteAumento(clave, texto, unidad) {
  const n = parseFloat(String(texto).trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const [min, max] = limitesAumento(clave, unidad);
  return limitar(clave === 'cada' ? Math.round(n) : redondear(n, 3), min, max);
}
