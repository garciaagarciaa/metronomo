// La pantalla "Detectar tempo": escucha por el micrófono, calcula el tempo y deja aplicarlo al metrónomo.
//
// Cómo se va:
//   1. Se detiene el metrónomo (si no, el micrófono grabaría sus propios clics) y se abre el micrófono.
//   2. Se escuchan 8 segundos (con un anillo que muestra cuánto falta). Si el resultado sale poco claro, se sigue
//      escuchando hasta 14 segundos antes de rendirse: más audio = resultado más seguro.
//   3. Se muestra el tempo, qué tan seguro es, y la mitad y el doble por si el pulso "se siente" distinto.

import { abrirMicrofono } from './captura.js';
import { detectarTempo } from './deteccion.js';
import { abrirPantalla } from './pantallas.js';
import { redondear, limitar } from './utilidades.js';

const $ = (selector) => document.querySelector(selector);
const SEGUNDOS_BASE = 8;
const SEGUNDOS_MAX = 14;
const LARGO_ANILLO = 2 * Math.PI * 74;

const MENSAJES_ERROR = {
  permiso: ['No tengo permiso para usar el micrófono', 'Actívalo en los ajustes de tu navegador para este sitio y vuelve a intentarlo.'],
  'sin-microfono': ['No encuentro un micrófono', 'Conecta uno o revisa que este dispositivo tenga micrófono.'],
  ocupado: ['El micrófono está ocupado', 'Otra aplicación lo está usando. Ciérrala y vuelve a intentarlo.'],
  inseguro: ['El navegador no permite el micrófono aquí', 'Solo funciona en páginas seguras (https). Abre la app desde su dirección segura.'],
  silencio: ['No escuché sonido', 'Acerca el celular a la bocina o sube el volumen de la música, y vuelve a intentarlo.'],
  otro: ['No pude usar el micrófono', 'Vuelve a intentarlo. Si sigue fallando, reinicia la app.'],
};

const formato = (valor) => String(redondear(valor, 1));

// `app` trae: antesDeEscuchar() (detiene el metrónomo) · alAplicar(bpm)
export function iniciarDetector(app) {
  // `fuente.abrirMic` se puede reemplazar en las pruebas por un micrófono falso.
  const fuente = { abrirMic: abrirMicrofono };
  let generacion = 0;        // cada escucha tiene su número; si cambia, la anterior se descarta
  let captura = null;
  let reloj = null;
  let elegido = null;

  const vistas = ['escuchando', 'resultado', 'error'];
  function mostrar(cual) {
    for (const v of vistas) $(`#det-${v}`).hidden = v !== cual;
  }

  function limpiar() {
    clearInterval(reloj);
    reloj = null;
    if (captura) { captura.cerrar(); captura = null; }
  }

  function error(tipo, detalle = '') {
    limpiar();
    const [titulo, texto] = MENSAJES_ERROR[tipo] ?? MENSAJES_ERROR.otro;
    $('#det-error-titulo').textContent = titulo;
    $('#det-error-texto').textContent = texto;
    $('#det-error-detalle').textContent = detalle;     // nombre técnico del fallo, para poder diagnosticarlo
    mostrar('error');
    $('#det-reintentar').focus();
  }

  async function empezar() {
    const mia = ++generacion;
    limpiar();
    mostrar('escuchando');
    $('#det-titulo').textContent = 'Escuchando…';
    $('#det-pista').textContent = 'Acerca el celular a la bocina. En unos segundos te digo el tempo.';
    $('#det-progreso').style.strokeDashoffset = String(LARGO_ANILLO);
    app.antesDeEscuchar();

    let nueva;
    try {
      nueva = await fuente.abrirMic();
    } catch (e) {
      if (mia === generacion) error(e && e.tipo ? e.tipo : 'otro', e && e.message ? e.message : String(e));
      return;
    }
    if (mia !== generacion) { nueva.cerrar(); return; }    // mientras se pedía el permiso, el usuario salió o reintentó
    captura = nueva;

    let objetivo = SEGUNDOS_BASE;
    reloj = setInterval(() => {
      if (mia !== generacion) return;
      const s = captura.segundos();
      $('#det-progreso').style.strokeDashoffset = String(LARGO_ANILLO * (1 - Math.min(1, s / objetivo)));
      if (s >= 3 && captura.nivelMaximo() < 0.01) $('#det-pista').textContent = 'Casi no escucho nada. Acerca el celular a la bocina o sube el volumen.';
      if (s < objetivo) return;

      const resultado = detectarTempo(captura.muestras(), captura.tasa);
      if (!resultado) { error(captura.nivelMaximo() < 0.01 ? 'silencio' : 'otro'); return; }
      // Resultado poco claro: se escucha un rato más antes de dar una respuesta.
      if (resultado.nivel === 'baja' && s < SEGUNDOS_MAX) {
        objetivo = SEGUNDOS_MAX;
        $('#det-titulo').textContent = 'Escuchando un poco más…';
        return;
      }
      limpiar();
      resultadoListo(resultado);
    }, 100);
  }

  // ---------- Resultado ----------
  function elegir(valor) {
    elegido = limitar(redondear(valor, 1), 30, 300);
    const texto = formato(elegido);
    const el = $('#det-bpm');
    el.textContent = texto;
    el.classList.toggle('largo', texto.length > 4);
    $('#det-aplicar').textContent = `Aplicar ${texto} BPM al metrónomo`;
    for (const b of $('#det-opciones').children) b.setAttribute('aria-pressed', String(Number(b.dataset.valor) === elegido));
  }

  function resultadoListo(r) {
    const opciones = [...r.alternativas.filter((a) => a < r.bpm), r.bpm, ...r.alternativas.filter((a) => a > r.bpm)].map((v) => limitar(redondear(v, 1), 30, 300));
    $('#det-opciones').replaceChildren(...opciones.map((valor) => {
      const b = document.createElement('button');
      b.textContent = formato(valor);
      b.dataset.valor = valor;
      b.addEventListener('click', () => elegir(valor));
      return b;
    }));
    $('#det-confianza').textContent = `Confianza ${r.nivel}`;
    $('#det-punto').className = `estado ${r.nivel === 'alta' ? '' : r.nivel}`;
    $('#det-ayuda').hidden = r.nivel !== 'baja';
    elegir(r.bpm);
    mostrar('resultado');
    $('#det-aplicar').focus();
  }

  $('#det-aplicar').addEventListener('click', () => app.alAplicar(elegido));
  $('#det-repetir').addEventListener('click', empezar);
  $('#det-reintentar').addEventListener('click', empezar);

  // ---------- Abrir y cerrar ----------
  $('#btn-mic').addEventListener('click', (e) => {
    abrirPantalla('pantalla-deteccion', e.currentTarget);
    empezar();
  });
  // Al salir de la pantalla se descarta lo que estuviera escuchando y se apaga el micrófono.
  document.addEventListener('pantalla-cerrada', (e) => {
    if (e.detail === 'pantalla-deteccion') { generacion++; limpiar(); }
  });
  window.addEventListener('pagehide', limpiar);

  return { fuente };
}
