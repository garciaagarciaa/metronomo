// Guarda y recupera lo que el usuario configuró, en el propio dispositivo (localStorage).
// No hay cuentas ni servidores: todo se queda en este navegador.
//
// Hay una sesión "global" que siempre existe y siempre es con la que se abre la app (guarda lo último que
// usaste ahí), y las "sesiones de práctica" que el usuario crea. Cada sesión recuerda todos sus parámetros.

import { SONIDO_INICIAL, sonidoValido } from './sonidos.js';

const CLAVE = 'metronomo.v1';

// Lo que recuerda cada sesión.
const PARAMS_INICIALES = {
  bpm: 100,
  num: 4,                 // tiempos por compás
  den: 4,                 // unidad del compás
  acentos: [2, 1, 1, 1],  // por tiempo: 2 = fuerte, 1 = suave, 0 = silencio
  figura: 'negras',
  sonido: SONIDO_INICIAL,
  volumen: 0.8,
  // Reloj: cuenta regresiva (de `duracion` segundos) o cronómetro; `detener` = parar el metrónomo al llegar a 0.
  tiempo: { modo: 'crono', duracion: 600, detener: true },
  // Aumento gradual: sube `sube` BPM cada `cada` compases (o segundos) desde `de` hasta `meta`.
  aumento: { activo: false, de: 100, meta: 120, sube: 2, cada: 8, unidad: 'compases' },
};

// Devuelve parámetros completos y válidos (con copias propias de las listas y objetos internos).
// Sirve para crear, copiar y cargar: lo que falte o venga dañado se reemplaza por su valor inicial.
function completarParams(p = {}) {
  const t = { ...PARAMS_INICIALES.tiempo, ...p.tiempo };
  const a = { ...PARAMS_INICIALES.aumento, ...p.aumento };
  const entre = (v, min, max, valorInicial) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : valorInicial);
  const ini = PARAMS_INICIALES;
  t.modo = t.modo === 'regresiva' ? 'regresiva' : 'crono';
  t.duracion = entre(Number(t.duracion), 5, 36000, ini.tiempo.duracion);
  t.detener = t.detener !== false;
  a.activo = a.activo === true;
  a.unidad = a.unidad === 'segundos' ? 'segundos' : 'compases';
  a.de = entre(Number(a.de), 30, 300, ini.aumento.de);
  a.meta = entre(Number(a.meta), 30, 300, ini.aumento.meta);
  a.sube = entre(Number(a.sube), 0.1, 100, ini.aumento.sube);
  a.cada = entre(Number(a.cada), 1, 999, ini.aumento.cada);
  const sonido = sonidoValido(p.sonido ?? ini.sonido);     // sonidos de versiones anteriores pasan al más parecido
  return { ...PARAMS_INICIALES, ...p, sonido, acentos: [...(p.acentos ?? PARAMS_INICIALES.acentos)], tiempo: t, aumento: a };
}
const copiarParams = completarParams;

// Ajustes de toda la app (no cambian de una sesión a otra).
export const TEMAS_VALIDOS = ['tactil', 'oscuro', 'claro', 'retro', 'neon'];
export const PALETAS_VALIDAS = ['salvia', 'grafito', 'arena', 'lavanda', 'oceano'];
const AJUSTES_INICIALES = { tema: 'oscuro', paleta: 'salvia', pantallaEncendida: true, ignorarSilencio: false, mostrarTiempo: true };

function completarAjustes(a = {}) {
  const r = { ...AJUSTES_INICIALES, ...a };
  if (!TEMAS_VALIDOS.includes(r.tema)) r.tema = AJUSTES_INICIALES.tema;
  if (!PALETAS_VALIDAS.includes(r.paleta)) r.paleta = AJUSTES_INICIALES.paleta;
  r.pantallaEncendida = r.pantallaEncendida !== false;
  r.ignorarSilencio = r.ignorarSilencio === true;
  delete r.sonarEnSilencio;      // ajuste de versiones anteriores (activado por defecto): ya no se usa
  r.mostrarTiempo = r.mostrarTiempo !== false;
  return r;
}

function idNuevo() {
  return globalThis.crypto?.randomUUID?.() ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function sesionNueva({ id, nombre, descripcion = '', params = {} }) {
  return {
    id,
    nombre,
    descripcion,
    params: completarParams(params),
    acumulado: 0,        // segundos practicados
    ultima: null,        // última vez que se practicó (marca de tiempo)
    creada: Date.now(),
  };
}

function datosNuevos() {
  return {
    version: 1,
    activa: 'global',
    sesiones: { global: sesionNueva({ id: 'global', nombre: 'Sesión global' }) },
    ajustes: { ...AJUSTES_INICIALES },
  };
}

function cargar() {
  try {
    const texto = localStorage.getItem(CLAVE);
    if (texto) {
      const d = JSON.parse(texto);
      if (d && d.version === 1 && d.sesiones && typeof d.sesiones === 'object') {
        if (!d.sesiones.global) d.sesiones.global = sesionNueva({ id: 'global', nombre: 'Sesión global' });
        // Si en una versión futura se agrega un campo, las sesiones guardadas antes lo reciben con su valor inicial.
        for (const [id, s] of Object.entries(d.sesiones)) {
          s.id = id;
          s.nombre = typeof s.nombre === 'string' && s.nombre ? s.nombre : 'Sesión sin nombre';
          s.descripcion = typeof s.descripcion === 'string' ? s.descripcion : '';
          s.params = completarParams(s.params);
          s.acumulado = Number(s.acumulado) > 0 ? Number(s.acumulado) : 0;
          s.ultima = Number(s.ultima) > 0 ? Number(s.ultima) : null;
          s.creada = Number(s.creada) > 0 ? Number(s.creada) : Date.now();
        }
        d.ajustes = completarAjustes(d.ajustes);
        d.activa = 'global';      // la app siempre abre en la sesión global
        return d;
      }
    }
  } catch { /* datos dañados o sin permiso: se empieza de cero */ }
  return datosNuevos();
}

export const datos = cargar();

export const sesionActiva = () => datos.sesiones[datos.activa];
export const params = () => sesionActiva().params;
export const buscarSesion = (id) => datos.sesiones[id] ?? null;
export const ajustes = () => datos.ajustes;

// Guardar en cada cambio sería excesivo (la perilla cambia muchas veces por segundo),
// así que se espera un instante y se guarda una sola vez.
let espera = null;
export function guardarPronto() {
  clearTimeout(espera);
  espera = setTimeout(guardarYa, 250);
}
export function guardarYa() {
  clearTimeout(espera);
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* sin espacio o modo privado */ }
}

// Cambia uno o varios ajustes de la app (estilo, paleta, interruptores) y lo guarda.
export function cambiarAjustes(parcial) {
  datos.ajustes = completarAjustes({ ...datos.ajustes, ...parcial });
  guardarPronto();
}

// Cambia uno o varios parámetros de la sesión activa y lo guarda.
export function cambiar(parcial) {
  Object.assign(params(), parcial);
  guardarPronto();
}

// ---------- Sesiones de práctica ----------

// Las sesiones del usuario (sin la global), la más reciente primero. "Reciente" = la última vez que se practicó o se creó.
export function listaSesiones() {
  const actividad = (s) => Math.max(s.ultima ?? 0, s.creada);
  return Object.values(datos.sesiones).filter((s) => s.id !== 'global').sort((a, b) => actividad(b) - actividad(a));
}

export function activar(id) {
  if (!datos.sesiones[id]) return;
  datos.activa = id;
  guardarPronto();
}

// Crea una sesión nueva con los parámetros dados (normalmente, lo que se está usando en ese momento).
export function crearSesion({ nombre, params: p }) {
  const s = sesionNueva({ id: idNuevo(), nombre: nombre.slice(0, 60), params: p });
  datos.sesiones[s.id] = s;
  guardarPronto();
  return s.id;
}

export function duplicarSesion(id) {
  const origen = datos.sesiones[id];
  if (!origen) return null;
  const s = sesionNueva({ id: idNuevo(), nombre: `${origen.nombre} (copia)`.slice(0, 60), descripcion: origen.descripcion, params: origen.params });
  datos.sesiones[s.id] = s;
  guardarPronto();
  return s.id;
}

// La sesión global no se puede eliminar. Si se elimina la que estaba activa, se vuelve a la global.
export function eliminarSesion(id) {
  if (id === 'global' || !datos.sesiones[id]) return false;
  delete datos.sesiones[id];
  if (datos.activa === id) datos.activa = 'global';
  guardarPronto();
  return true;
}

export function editarSesion(id, { nombre, descripcion }) {
  const s = datos.sesiones[id];
  if (!s) return;
  if (nombre !== undefined) s.nombre = nombre.slice(0, 60);
  if (descripcion !== undefined) s.descripcion = descripcion.slice(0, 200);
  guardarPronto();
}

// Suma tiempo de práctica a una sesión y marca cuándo fue la última vez.
export function sumarPractica(id, segundos) {
  const s = datos.sesiones[id];
  if (!s || !(segundos > 0)) return;
  s.acumulado += segundos;
  s.ultima = Date.now();
  guardarPronto();
}

// Al cerrar o esconder la página se guarda de inmediato, para no perder el último cambio.
window.addEventListener('pagehide', guardarYa);
document.addEventListener('visibilitychange', () => { if (document.hidden) guardarYa(); });
