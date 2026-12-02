// La pantalla "Apariencia": elegir estilo y paleta, y los dos interruptores del dispositivo.

import * as estado from './estado.js';
import { TEMAS, PALETAS, aplicarTema } from './temas.js';
import { abrirPantalla } from './pantallas.js';

const $ = (selector) => document.querySelector(selector);

function crear(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

const MARCA = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';

// `app.alCambiar()` se llama cuando cambia un interruptor (para que la app lo aplique enseguida).
export function iniciarAjustes(app) {
  // Una muestra de color: un cuadrito con el fondo del estilo y un punto con su acento.
  // Se pinta sola porque el CSS de cada estilo vale para cualquier elemento que lleve su data-tema.
  function muestra(tema, paleta, clase = 'muestra') {
    const m = crear('span', clase);
    m.dataset.tema = tema;
    m.dataset.paleta = paleta;
    m.append(document.createElement('i'));
    return m;
  }

  function pintar() {
    const { tema, paleta, pantallaEncendida, sonarEnSilencio } = estado.ajustes();
    $('#lista-temas').replaceChildren(...TEMAS.map((t) => {
      const seleccionado = t.id === tema;
      const fila = crear('button', 'fila-tema');
      fila.setAttribute('aria-pressed', String(seleccionado));
      const textos = crear('span', 'fila-textos');
      textos.append(crear('span', 'fila-nombre', t.nombre), crear('span', 'fila-desc', t.desc));
      fila.append(muestra(t.id, paleta), textos);
      if (seleccionado) { const c = crear('span', 'check'); c.innerHTML = MARCA; fila.append(c); }
      fila.addEventListener('click', () => elegirTema(t.id));
      return fila;
    }));

    const esTactil = tema === 'tactil';
    $('#paletas').classList.toggle('apagadas', !esTactil);
    $('#paletas-titulo').textContent = esTactil ? 'PALETA' : 'PALETA · SOLO EN MINIMALISTA TÁCTIL';
    $('#paletas').replaceChildren(...PALETAS.map((p) => {
      const boton = crear('button', 'paleta');
      boton.setAttribute('aria-pressed', String(esTactil && p.id === paleta));
      boton.setAttribute('aria-label', `Paleta ${p.nombre}`);
      boton.append(muestra('tactil', p.id), crear('span', '', p.nombre));
      boton.addEventListener('click', () => elegirPaleta(p.id));
      return boton;
    }));

    $('#chk-pantalla').checked = pantallaEncendida;
    $('#chk-silencio').checked = sonarEnSilencio;
  }

  function elegirTema(tema) {
    estado.cambiarAjustes({ tema });
    const a = estado.ajustes();
    aplicarTema(a.tema, a.paleta);
    pintar();
  }
  function elegirPaleta(paleta) {
    estado.cambiarAjustes({ paleta, tema: 'tactil' });     // elegir una paleta es elegir el estilo que la usa
    const a = estado.ajustes();
    aplicarTema(a.tema, a.paleta);
    pintar();
  }

  $('#chk-pantalla').addEventListener('change', (e) => { estado.cambiarAjustes({ pantallaEncendida: e.target.checked }); app.alCambiar(); });
  $('#chk-silencio').addEventListener('change', (e) => { estado.cambiarAjustes({ sonarEnSilencio: e.target.checked }); app.alCambiar(); });

  $('#btn-ajustes').addEventListener('click', (e) => {
    abrirPantalla('pantalla-ajustes', e.currentTarget);
    pintar();
  });
}
