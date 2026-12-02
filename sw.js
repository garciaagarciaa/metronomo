// El "service worker": un ayudante que vive en el navegador y guarda una copia de la app para que abra sin internet.
//
// Cómo trabaja ("guardar y renovar"):
//   • Al instalarse, descarga y guarda TODOS los archivos de la app.
//   • Cada vez que la app pide un archivo, se le da la copia guardada al instante (así abre rápido y sin internet)
//     y, si hay internet, se descarga la versión nueva en segundo plano para la próxima vez.
//   • Cuando se publica una versión nueva, la app la usa a partir de la siguiente vez que se abre.
//
// La lista de archivos la escribe herramientas/actualizar_sw.py (hay que correrlo cuando se agregan o quitan archivos).

const VERSION = 'v1';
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
  evento.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  // Se borran las copias de versiones anteriores.
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k.startsWith('metronomo-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function guardarYRenovar(peticion) {
  const cache = await caches.open(CACHE);
  const copia = await cache.match(peticion, { ignoreSearch: true });
  const red = fetch(peticion).then((respuesta) => {
    if (respuesta.ok) cache.put(peticion, respuesta.clone());
    return respuesta;
  }).catch(() => null);
  return copia || (await red) || Response.error();
}

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request;
  const url = new URL(peticion.url);
  if (peticion.method !== 'GET' || url.origin !== self.location.origin) return;
  // Las pruebas y herramientas del proyecto siempre se piden frescas.
  if (url.pathname.includes('/pruebas/') || url.pathname.includes('/herramientas/')) return;
  // Un "recargar a la fuerza" va directo a internet (y deja la copia al día).
  if (peticion.cache === 'reload' || peticion.cache === 'no-cache') {
    evento.respondWith(fetch(peticion).then(async (r) => { if (r.ok) (await caches.open(CACHE)).put(peticion, r.clone()); return r; }));
    return;
  }
  evento.respondWith(guardarYRenovar(peticion));
});
