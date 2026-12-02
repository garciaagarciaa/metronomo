// El "service worker": un ayudante que vive en el navegador y guarda una copia de la app para que abra sin internet.
//
// Cómo trabaja ("versiones completas"):
//   • Cada publicación de la app tiene un número de VERSIÓN único (lo calcula herramientas/actualizar_sw.py a partir del
//     contenido de todos los archivos: si cambia cualquier archivo, cambia la versión).
//   • Cuando el navegador ve una versión nueva de este archivo, descarga TODOS los archivos de golpe, directo de internet
//     (sin copias intermedias). Si alguno falla, no se instala nada y la app sigue con la versión anterior: así nunca
//     queda una mezcla de archivos viejos y nuevos (que rompería la app).
//   • La app siempre se sirve completa desde la copia de SU versión (rápido y sin internet). Cuando la versión nueva se
//     termina de guardar, se usa a partir de la siguiente vez que se abre la app, y la copia vieja se borra.
//
// El número de versión y la lista de archivos los escribe herramientas/actualizar_sw.py (publicar.py lo corre solo).

// <VERSION>
const VERSION = '8a11560d23';
// </VERSION>
const CACHE = `metronomo-${VERSION}`;

// <ARCHIVOS>
const ARCHIVOS = [
  "./",
  "audio/captura-worklet.js",
  "audio/voz/1.wav",
  "audio/voz/10.wav",
  "audio/voz/11.wav",
  "audio/voz/12.wav",
  "audio/voz/13.wav",
  "audio/voz/14.wav",
  "audio/voz/15.wav",
  "audio/voz/16.wav",
  "audio/voz/2.wav",
  "audio/voz/3.wav",
  "audio/voz/4.wav",
  "audio/voz/5.wav",
  "audio/voz/6.wav",
  "audio/voz/7.wav",
  "audio/voz/8.wav",
  "audio/voz/9.wav",
  "css/base.css",
  "css/temas.css",
  "iconos/apple-touch-icon.png",
  "iconos/icono-192.png",
  "iconos/icono-32.png",
  "iconos/icono-512.png",
  "index.html",
  "js/ajustes.js",
  "js/app.js",
  "js/captura.js",
  "js/deteccion.js",
  "js/detector.js",
  "js/estado.js",
  "js/figuras.js",
  "js/hojas.js",
  "js/motor.js",
  "js/pantallas.js",
  "js/reloj.js",
  "js/ruedas.js",
  "js/sesiones.js",
  "js/sistema.js",
  "js/sonidos.js",
  "js/temas.js",
  "js/tiempo.js",
  "js/utilidades.js",
  "manifest.webmanifest"
];
// </ARCHIVOS>

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      // `cache: 'reload'` salta la memoria del navegador: se bajan los archivos de esta versión, no copias viejas.
      .then((cache) => Promise.all(ARCHIVOS.map((archivo) => cache.add(new Request(archivo, { cache: 'reload' })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  // Se borran las copias de versiones anteriores.
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k.startsWith('metronomo-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request;
  const url = new URL(peticion.url);
  if (peticion.method !== 'GET' || url.origin !== self.location.origin) return;
  // Las pruebas y herramientas del proyecto siempre se piden frescas.
  if (url.pathname.includes('/pruebas/') || url.pathname.includes('/herramientas/')) return;
  evento.respondWith(
    caches.open(CACHE).then((cache) => cache.match(peticion, { ignoreSearch: true })).then((copia) => copia || fetch(peticion)),
  );
});
