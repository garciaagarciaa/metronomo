// La biblioteca de sesiones de práctica y el detalle de cada una.
//
// Cómo funcionan las sesiones:
//  • La app siempre abre en la "Sesión global". Lo que cambias mientras estás en ella se queda guardado ahí.
//  • Una sesión de práctica guarda todos sus parámetros. Al abrirla, el metrónomo se pone como la dejaste,
//    y lo que cambies mientras la usas se guarda en ELLA (no en la global).
//  • Los nombres y descripciones los escribe el usuario, por eso se insertan siempre como texto (nunca como HTML).

import * as estado from './estado.js';
import { abrirPantalla, volver, cerrarPantallas, pantallaActual } from './pantallas.js';
import { abrirHoja, cerrarHoja } from './hojas.js';
import { FIGURAS } from './figuras.js';
import { SONIDOS } from './sonidos.js';
import { formatoBpm, formatoDuracion, formatoCorto, textoUltima, normalizar } from './utilidades.js';

const $ = (selector) => document.querySelector(selector);

function crear(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

const nombreFigura = (p) => FIGURAS[p.figura]?.nombre ?? '';
const nombreSonido = (p) => SONIDOS[p.sonido]?.nombre ?? '';

// "1 fuerte · 3 suaves" (solo lo que haya).
function resumenAcentos(acentos) {
  const cuenta = (n) => acentos.filter((a) => a === n).length;
  const partes = [];
  const f = cuenta(2), s = cuenta(1), z = cuenta(0);
  if (f) partes.push(`${f} ${f === 1 ? 'fuerte' : 'fuertes'}`);
  if (s) partes.push(`${s} ${s === 1 ? 'suave' : 'suaves'}`);
  if (z) partes.push(`${z} ${z === 1 ? 'silencio' : 'silencios'}`);
  return partes.join(' · ');
}

// `alActivar(id)` lo da la app: cambia de sesión, carga sus parámetros en el metrónomo y repinta la pantalla.
export function iniciarSesiones({ alActivar }) {
  let idDetalle = null;

  // ---------- Biblioteca ----------
  function filaDe(s) {
    const activa = estado.datos.activa === s.id;
    const p = s.params;
    const boton = crear('button', 'fila-sesion');
    boton.dataset.id = s.id;

    const insignia = crear('span', 'insignia-bpm');
    const bpm = crear('b', '', formatoBpm(p.bpm));
    if (bpm.textContent.length > 3) bpm.style.fontSize = '14px';
    insignia.append(bpm, crear('small', '', 'BPM'));

    const textos = crear('span', 'fila-textos');
    const linea = crear('span', 'fila-linea');
    linea.append(crear('span', 'fila-nombre', s.nombre));
    if (activa) linea.append(crear('span', 'etiqueta-activa', 'ACTIVA'));
    textos.append(linea);
    if (s.descripcion) textos.append(crear('span', 'fila-desc', s.descripcion));
    const practica = s.acumulado >= 1 ? formatoDuracion(s.acumulado) : 'Sin practicar';
    textos.append(crear('span', 'fila-meta', `${p.num}/${p.den} · ${nombreFigura(p)} · ${practica}`));

    const flecha = crear('span', 'flecha');
    flecha.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>';
    boton.append(insignia, textos, flecha);
    return boton;
  }

  function pintarBiblioteca() {
    const global = estado.datos.sesiones.global;
    const globalActiva = estado.datos.activa === 'global';
    $('#tarjeta-global').setAttribute('aria-current', String(globalActiva));
    $('#global-activa').hidden = !globalActiva;
    $('#global-resumen').textContent = `${formatoBpm(global.params.bpm)} BPM · ${global.params.num}/${global.params.den} · ${nombreFigura(global.params)} · ${nombreSonido(global.params)}`;

    const consulta = normalizar($('#buscar').value);
    const todas = estado.listaSesiones();
    const lista = consulta ? todas.filter((s) => normalizar(`${s.nombre} ${s.descripcion}`).includes(consulta)) : todas;
    const contenedor = $('#lista-sesiones');
    contenedor.replaceChildren(...lista.map(filaDe));
    const vacia = $('#lista-vacia');
    vacia.hidden = lista.length > 0;
    vacia.textContent = todas.length
      ? 'Ninguna sesión coincide con tu búsqueda.'
      : 'Todavía no tienes sesiones. Toca + para guardar lo que estás usando como una sesión de práctica.';
  }

  function abrirBiblioteca(disparador) {
    $('#buscar').value = '';
    abrirPantalla('pantalla-biblioteca', disparador);
    pintarBiblioteca();
  }

  // ---------- Detalle de una sesión ----------
  function pintarDetalle() {
    const s = estado.buscarSesion(idDetalle);
    if (!s) { volver(); return; }
    const p = s.params;
    $('#campo-nombre').value = s.nombre;
    $('#campo-desc').value = s.descripcion;

    const datos = [
      ['Tempo', `${formatoBpm(p.bpm)} BPM`],
      ['Compás', `${p.num}/${p.den}`],
      ['Figura', nombreFigura(p)],
      ['Sonido', `${nombreSonido(p)} · ${Math.round(p.volumen * 100)} %`],
      ['Acentos', resumenAcentos(p.acentos)],
      ['Temporizador', p.tiempo.modo === 'crono' ? 'Cronómetro' : formatoCorto(p.tiempo.duracion)],
    ];
    const tarjetas = datos.map(([k, v]) => {
      const tarjeta = crear('div', 'dato');
      tarjeta.append(crear('span', 'dato-k', k), crear('span', 'dato-v', v));
      return tarjeta;
    });
    // Aumento gradual: una tarjeta ancha, con "Desactivado" si no se usa.
    const a = p.aumento;
    const ancho = crear('div', 'dato dato-ancho');
    ancho.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"></path><path d="M15 7h6v6"></path></svg>';
    const textos = crear('span', 'dato-texto');
    const unidad = a.unidad === 'compases' ? (a.cada === 1 ? 'compás' : 'compases') : 's';
    textos.append(
      crear('span', 'dato-v', a.activo ? `Aumento gradual: ${a.de} → ${a.meta} BPM` : 'Aumento gradual'),
      crear('span', 'dato-k', a.activo ? `+${a.sube} BPM cada ${a.cada} ${unidad}` : 'Desactivado'),
    );
    ancho.append(textos);
    $('#sesion-params').replaceChildren(...tarjetas, ancho);

    $('#sesion-acumulado').textContent = s.acumulado >= 1 ? formatoDuracion(s.acumulado) : '—';
    $('#sesion-ultima').textContent = textoUltima(s.ultima);
  }

  function abrirDetalle(id, { enfocarNombre = false } = {}) {
    idDetalle = id;
    if (pantallaActual() !== 'pantalla-sesion') abrirPantalla('pantalla-sesion');
    pintarDetalle();
    if (enfocarNombre) {
      $('#campo-nombre').focus();
      $('#campo-nombre').select();
    }
  }

  // ---------- Conexiones ----------
  $('#btn-biblioteca').addEventListener('click', (e) => abrirBiblioteca(e.currentTarget));
  $('#btn-sesion').addEventListener('click', (e) => abrirBiblioteca(e.currentTarget));
  $('#buscar').addEventListener('input', pintarBiblioteca);

  $('#tarjeta-global').addEventListener('click', () => {
    alActivar('global');
    cerrarPantallas();
  });

  $('#lista-sesiones').addEventListener('click', (e) => {
    const fila = e.target.closest('.fila-sesion');
    if (fila) abrirDetalle(fila.dataset.id);
  });

  // "+": guarda lo que se está usando como una sesión nueva y abre su detalle para ponerle nombre.
  $('#btn-nueva').addEventListener('click', () => {
    const id = estado.crearSesion({ nombre: 'Nueva sesión', params: estado.params() });
    abrirDetalle(id, { enfocarNombre: true });
  });

  $('#campo-nombre').addEventListener('input', (e) => estado.editarSesion(idDetalle, { nombre: e.target.value }));
  $('#campo-nombre').addEventListener('blur', (e) => {
    if (!e.target.value.trim() && estado.buscarSesion(idDetalle)) {     // el nombre no puede quedar vacío
      e.target.value = 'Sesión sin nombre';
      estado.editarSesion(idDetalle, { nombre: e.target.value });
    }
  });
  $('#campo-desc').addEventListener('input', (e) => estado.editarSesion(idDetalle, { descripcion: e.target.value }));

  $('#sesion-abrir').addEventListener('click', () => {
    alActivar(idDetalle);
    cerrarPantallas();
  });

  $('#sesion-duplicar').addEventListener('click', () => {
    const copia = estado.duplicarSesion(idDetalle);
    if (copia) abrirDetalle(copia, { enfocarNombre: true });
  });

  $('#sesion-eliminar').addEventListener('click', (e) => {
    const s = estado.buscarSesion(idDetalle);
    if (!s) return;
    $('#confirmar-texto').textContent = `Se borrará «${s.nombre}» con todo su historial de práctica. No se puede deshacer.`;
    abrirHoja('hoja-confirmar', e.currentTarget);
  });
  $('#confirmar-eliminar').addEventListener('click', () => {
    const id = idDetalle;
    if (estado.datos.activa === id) alActivar('global');   // si estaba en uso, el metrónomo vuelve a la sesión global
    estado.eliminarSesion(id);
    idDetalle = null;
    cerrarHoja();
    volver();                                               // del detalle a la biblioteca
  });

  // Al volver de cualquier pantalla se refresca la biblioteca (por si cambió un nombre o el tiempo practicado).
  document.addEventListener('pantalla-cerrada', () => {
    if (!$('#pantalla-biblioteca').hidden) pintarBiblioteca();
  });
}
