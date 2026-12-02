// Abre el micrófono y va guardando lo que escucha. El audio se queda en la memoria de esta página, se analiza aquí
// mismo y se descarta: no se envía a ningún servidor ni se guarda en el dispositivo.
//
// Por qué se apagan el filtro de ruido, el control de volumen y la cancelación de eco: el navegador los activa por
// defecto para llamadas de voz, y justamente borran o aplastan los golpes de la música que queremos medir.

import { modoGrabacion } from './sistema.js';

export class ErrorMicrofono extends Error {
  // tipo: 'inseguro' | 'permiso' | 'sin-microfono' | 'ocupado' | 'otro'
  constructor(tipo, mensaje) {
    super(mensaje);
    this.tipo = tipo;
  }
}

function clasificar(error) {
  const nombre = error && error.name;
  if (nombre === 'NotAllowedError' || nombre === 'SecurityError') return 'permiso';
  if (nombre === 'NotFoundError' || nombre === 'OverconstrainedError') return 'sin-microfono';
  if (nombre === 'NotReadableError' || nombre === 'AbortError') return 'ocupado';
  return 'otro';
}

// Devuelve un objeto con: tasa · segundos() · muestras() · nivelMaximo() · cerrar()
export async function abrirMicrofono() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new ErrorMicrofono('inseguro', 'El navegador no permite usar el micrófono en esta página.');
  }
  modoGrabacion(true);      // antes que nada: en iPhone, el modo de solo reproducir no deja abrir el micrófono
  // El contexto de audio se crea de inmediato (aún dentro del toque del usuario), porque en iPhone si no, queda dormido.
  const Contexto = window.AudioContext || window.webkitAudioContext;
  const ctx = new Contexto();
  ctx.resume();

  let flujo;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
  } catch (error) {
    ctx.close();
    modoGrabacion(false);
    throw new ErrorMicrofono(clasificar(error), `${error && error.name}: ${error && error.message}`);
  }

  const trozos = [];
  let total = 0;
  let nivel = 0;            // el pico más reciente (para avisar si no se escucha nada)
  const alRecibir = (datos) => {
    trozos.push(datos);
    total += datos.length;
    let pico = 0;
    for (let i = 0; i < datos.length; i++) { const a = Math.abs(datos[i]); if (a > pico) pico = a; }
    nivel = Math.max(pico, nivel * 0.9);
  };

  let fuente;
  try {
    fuente = ctx.createMediaStreamSource(flujo);
  } catch (error) {
    flujo.getTracks().forEach((pista) => pista.stop());
    ctx.close();
    modoGrabacion(false);
    throw new ErrorMicrofono('otro', `${error && error.name}: ${error && error.message}`);
  }
  const silencio = ctx.createGain();      // el micrófono se escucha por dentro pero no sale por las bocinas (eso haría eco)
  silencio.gain.value = 0;
  silencio.connect(ctx.destination);
  let nodo;
  try {
    await ctx.audioWorklet.addModule(new URL('../audio/captura-worklet.js', import.meta.url));
    nodo = new AudioWorkletNode(ctx, 'captura');
    nodo.port.onmessage = (e) => alRecibir(e.data);
  } catch (error) {
    // Navegadores sin AudioWorklet: se usa el método antiguo, que hace lo mismo.
    nodo = ctx.createScriptProcessor(4096, 1, 1);
    nodo.onaudioprocess = (e) => alRecibir(new Float32Array(e.inputBuffer.getChannelData(0)));
  }
  fuente.connect(nodo);
  nodo.connect(silencio);

  let abierto = true;
  return {
    tasa: ctx.sampleRate,
    segundos: () => total / ctx.sampleRate,
    nivelMaximo: () => nivel,
    muestras() {
      const todo = new Float32Array(total);
      let pos = 0;
      for (const t of trozos) { todo.set(t, pos); pos += t.length; }
      return todo;
    },
    cerrar() {
      if (!abierto) return;
      abierto = false;
      flujo.getTracks().forEach((pista) => pista.stop());     // apaga el micrófono (se va el indicador del navegador)
      try { fuente.disconnect(); nodo.disconnect(); silencio.disconnect(); } catch { /* ya desconectado */ }
      ctx.close();
      modoGrabacion(false);
    },
  };
}
