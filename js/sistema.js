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
let ignorar = false;       // el ajuste "sonar aunque esté en silencio"
let grabando = false;      // el micrófono está abierto

// El modo de audio que toca ahora. Los modos para reproducir ('ambient', 'playback') no dejan usar el micrófono,
// así que mientras se graba se pide 'play-and-record'.
function aplicarModoAudio() {
  if (!navigator.audioSession) return;
  const tipo = grabando ? 'play-and-record' : ignorar ? 'playback' : 'ambient';
  try { navigator.audioSession.type = tipo; } catch { /* no disponible */ }
}

export function sonarEnSilencio(si) {
  ignorar = si;
  aplicarModoAudio();
}

// Llamar con `true` ANTES de pedir el micrófono y con `false` al cerrarlo.
export function modoGrabacion(si) {
  grabando = si;
  aplicarModoAudio();
}

// Para pruebas.
export const estadoSistema = () => ({ pantallaEncendida: candado !== null, quiere });
