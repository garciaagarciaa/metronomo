// Cosas del dispositivo: que la pantalla no se apague mientras suena el metrónomo, y que suene aunque el iPhone esté en silencio.
// Todo es "lo mejor que se pueda": si el navegador no lo ofrece, simplemente no hace nada (la app funciona igual).

let candado = null;        // el "candado" que mantiene la pantalla encendida
let quiere = false;        // ¿se quiere la pantalla encendida ahora?

async function pedirCandado() {
  if (!('wakeLock' in navigator) || candado) return;
  try {
    candado = await navigator.wakeLock.request('screen');
    candado.addEventListener('release', () => { candado = null; });
  } catch { /* el navegador lo negó (por ejemplo, poca batería): no pasa nada */ }
}

// Mantiene la pantalla encendida mientras `si` sea verdadero.
export function mantenerPantalla(si) {
  quiere = si;
  if (si) pedirCandado();
  else if (candado) { candado.release(); candado = null; }
}

// El navegador suelta el candado cada vez que la página se esconde (cambiar de app, bloquear): al volver, se pide de nuevo.
document.addEventListener('visibilitychange', () => {
  if (quiere && document.visibilityState === 'visible') pedirCandado();
});

// En iPhone el interruptor de silencio apaga el audio de las páginas web, salvo que declaren que son "reproducción".
// `navigator.audioSession` (iOS 16.4 o más reciente) permite declararlo.
export function sonarEnSilencio(si) {
  if (navigator.audioSession) {
    try { navigator.audioSession.type = si ? 'playback' : 'ambient'; } catch { /* no disponible */ }
  }
}

// Para pruebas.
export const estadoSistema = () => ({ pantallaEncendida: candado !== null, quiere });
