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
const VERSION = 'f4586d0d0b';
// </VERSION>
const CACHE = `metronomo-${VERSION}`;

// <ARCHIVOS>
const ARCHIVOS = [
  "./",
  "audio/captura-worklet.js",
  "audio/sonidos/bongo-fuerte.wav",
  "audio/sonidos/bongo-suave.wav",
  "audio/sonidos/bongo-sub.wav",
  "audio/sonidos/castanuelas-fuerte.wav",
  "audio/sonidos/castanuelas-suave.wav",
  "audio/sonidos/castanuelas-sub.wav",
  "audio/sonidos/clave-fuerte.wav",
  "audio/sonidos/clave-suave.wav",
  "audio/sonidos/clave-sub.wav",
  "audio/sonidos/cucharas-fuerte.wav",
  "audio/sonidos/cucharas-suave.wav",
  "audio/sonidos/cucharas-sub.wav",
  "audio/sonidos/hihat1-fuerte.wav",
  "audio/sonidos/hihat1-suave.wav",
  "audio/sonidos/hihat1-sub.wav",
  "audio/sonidos/hihat2-fuerte.wav",
  "audio/sonidos/hihat2-suave.wav",
  "audio/sonidos/hihat2-sub.wav",
  "audio/sonidos/hihat3-fuerte.wav",
  "audio/sonidos/hihat3-suave.wav",
  "audio/sonidos/hihat3-sub.wav",
  "audio/sonidos/jamblock-fuerte.wav",
  "audio/sonidos/jamblock-suave.wav",
  "audio/sonidos/jamblock-sub.wav",
  "audio/sonidos/olla-fuerte.wav",
  "audio/sonidos/olla-suave.wav",
  "audio/sonidos/olla-sub.wav",
  "audio/sonidos/technotom1-fuerte.wav",
  "audio/sonidos/technotom1-suave.wav",
  "audio/sonidos/technotom1-sub.wav",
  "audio/sonidos/technotom2-fuerte.wav",
  "audio/sonidos/technotom2-suave.wav",
  "audio/sonidos/technotom2-sub.wav",
  "audio/sonidos/videojuego1-fuerte.wav",
  "audio/sonidos/videojuego1-suave.wav",
  "audio/sonidos/videojuego1-sub.wav",
  "audio/sonidos/videojuego2-fuerte.wav",
  "audio/sonidos/videojuego2-suave.wav",
  "audio/sonidos/videojuego2-sub.wav",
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
