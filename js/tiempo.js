// La pantalla "Tiempo": cuenta regresiva o cronómetro, y el aumento gradual de tempo.
//
// Esta pantalla solo muestra y pide cambios; el trabajo de verdad lo hacen la app (que decide qué pasa al darle Play)
// y el motor (que sube el tempo con su reloj de audio). Todo lo que se configura aquí se guarda en la sesión activa.

import * as estado from './estado.js';
import { Rueda } from './ruedas.js';
import { abrirHoja } from './hojas.js';
import { abrirPantalla } from './pantallas.js';
import { formatoReloj, calcularAumento, formatoCorto, limitar } from './utilidades.js';

const $ = (selector) => document.querySelector(selector);
const LARGO_ANILLO = 2 * Math.PI * 88;

// Los cuatro ajustes del aumento gradual. `paso` y los límites pueden depender de la unidad (compases o segundos).
const CAMPOS = [
  { clave: 'de', nombre: 'Desde', texto: (a) => `${a.de} BPM`, paso: () => 1, min: () => 30, max: () => 300 },
  { clave: 'meta', nombre: 'Meta', texto: (a) => `${a.meta} BPM`, paso: () => 1, min: () => 30, max: () => 300 },
  { clave: 'sube', nombre: 'Subir', texto: (a) => `+${a.sube} BPM`, paso: () => 1, min: () => 1, max: () => 50 },
  { clave: 'cada', nombre: 'Cada', texto: (a) => (a.unidad === 'compases' ? `${a.cada} comp.` : `${a.cada} s`),
    paso: (a) => (a.unidad === 'compases' ? 1 : 5), min: (a) => (a.unidad === 'compases' ? 1 : 5), max: (a) => (a.unidad === 'compases' ? 64 : 600) },
];

const DURACIONES_COMUNES = [5, 10, 15, 20, 30, 45];   // minutos

// Un botón que, si se mantiene apretado, repite su acción cada vez más rápido (para mover valores largos).
function repetir(boton, accion) {
  let espera = null;
  let ritmo = null;
  const parar = () => { clearTimeout(espera); clearInterval(ritmo); };
  boton.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    accion();
    espera = setTimeout(() => { ritmo = setInterval(accion, 70); }, 400);
  });
  for (const tipo of ['pointerup', 'pointerleave', 'pointercancel']) boton.addEventListener(tipo, parar);
  boton.addEventListener('click', (e) => { if (e.detail === 0) accion(); });   // con teclado
}

// `app` trae lo que la pantalla necesita de afuera:
//   carrera · estaSonando() · alternar() · reiniciar() · cambiarTiempo(parcial) · cambiarAumento(parcial) · alCambiarDesde()
export function iniciarTiempo(app) {
  const { carrera } = app;
  const campos = {};

  // --- Los ajustes del aumento: cada uno con su valor y sus botones − y + ---
  for (const c of CAMPOS) {
    const caja = document.createElement('div');
    caja.className = 'ajuste';
    const texto = document.createElement('span');
    texto.className = 'ajuste-texto';
    const k = document.createElement('span');
    k.className = 'dato-k';
    k.textContent = c.nombre;
    const valor = document.createElement('span');
    valor.className = 'ajuste-valor';
    texto.append(k, valor);
    const botones = document.createElement('span');
    botones.className = 'ajuste-botones';
    const menos = document.createElement('button');
    menos.className = 'mini';
    menos.textContent = '−';
    menos.setAttribute('aria-label', `Bajar ${c.nombre}`);
    const mas = document.createElement('button');
    mas.className = 'mini';
    mas.textContent = '+';
    mas.setAttribute('aria-label', `Subir ${c.nombre}`);
    repetir(menos, () => ajustar(c, -1));
    repetir(mas, () => ajustar(c, 1));
    botones.append(menos, mas);
    caja.append(texto, botones);
    $('#campos-aumento').append(caja);
    campos[c.clave] = valor;
  }

  function ajustar(campo, direccion) {
    const a = { ...estado.params().aumento };
    a[campo.clave] = limitar(a[campo.clave] + campo.paso(a) * direccion, campo.min(a), campo.max(a));
    // El tempo inicial nunca pasa de la meta (ni la meta baja del inicial): se arrastra al otro.
    if (campo.clave === 'de' && a.de > a.meta) a.meta = a.de;
    if (campo.clave === 'meta' && a.meta < a.de) a.de = a.meta;
    app.cambiarAumento(a);
    if (campo.clave === 'de' || campo.clave === 'meta') app.alCambiarDesde();
    pintar();
  }

  // --- Modo: cuenta regresiva o cronómetro. Cambiar de modo empieza una tanda nueva ---
  const ponerModo = (modo) => {
    if (estado.params().tiempo.modo === modo) return;
    app.cambiarTiempo({ modo });
    app.reiniciar();
    pintar();
  };
  $('#modo-regresiva').addEventListener('click', () => ponerModo('regresiva'));
  $('#modo-crono').addEventListener('click', () => ponerModo('crono'));

  $('#reloj-iniciar').addEventListener('click', () => app.alternar());       // es el mismo Play del metrónomo
  $('#reloj-reiniciar').addEventListener('click', () => { app.reiniciar(); pintar(); });
  $('#chk-detener').addEventListener('change', (e) => app.cambiarTiempo({ detener: e.target.checked }));

  // --- Aumento gradual: encender/apagar y unidad ---
  $('#chk-aumento').addEventListener('change', (e) => {
    const p = estado.params();
    const a = { ...p.aumento, activo: e.target.checked };
    if (a.activo) {
      // Al encender, el aumento arranca desde el tempo que tienes ahora, y la meta nunca queda por debajo.
      a.de = limitar(Math.round(p.bpm), 30, 300);
      a.meta = limitar(Math.max(a.meta, a.de + a.sube), 30, 300);
      if (a.meta < a.de) a.de = a.meta;
    }
    app.cambiarAumento(a);
    pintar();
  });
  const ponerUnidad = (unidad) => {
    const a = estado.params().aumento;
    if (a.unidad === unidad) return;
    app.cambiarAumento({ unidad, cada: unidad === 'compases' ? 8 : 30 });
    pintar();
  };
  $('#unidad-compases').addEventListener('click', () => ponerUnidad('compases'));
  $('#unidad-segundos').addEventListener('click', () => ponerUnidad('segundos'));

  // --- Duración de la cuenta regresiva: dos ruedas (minutos y segundos) y atajos ---
  let ruedaMin = null;
  let ruedaSeg = null;
  function guardarDuracion(minutos, segundos) {
    const total = Math.max(5, minutos * 60 + segundos);   // mínimo 5 segundos
    app.cambiarTiempo({ duracion: total });
    pintar();
    pintarAtajosDuracion();
    return total;
  }
  function pintarAtajosDuracion() {
    const d = estado.params().tiempo.duracion;
    for (const b of $('#atajos-duracion').children) b.setAttribute('aria-pressed', String(Number(b.dataset.min) * 60 === d));
  }
  function iniciarHojaDuracion() {
    ruedaMin = new Rueda($('#rueda-min'), {
      valores: Array.from({ length: 181 }, (_, i) => i), etiqueta: 'Minutos',
      alCambiar: (m) => {
        const total = guardarDuracion(m, ruedaSeg.valores[ruedaSeg.indice]);
        if (total === 5) { ruedaMin.mostrar(0); ruedaSeg.ir(5); }       // 0:00 no existe: se queda en 0:05
      },
    });
    ruedaSeg = new Rueda($('#rueda-seg'), {
      valores: Array.from({ length: 60 }, (_, i) => i), etiqueta: 'Segundos',
      alCambiar: (s) => {
        const total = guardarDuracion(ruedaMin.valores[ruedaMin.indice], s);
        if (total === 5 && s < 5) ruedaSeg.ir(5);
      },
    });
    for (const minutos of DURACIONES_COMUNES) {
      const b = document.createElement('button');
      b.className = 'atajo';
      b.textContent = `${minutos} min`;
      b.dataset.min = minutos;
      b.addEventListener('click', () => {
        guardarDuracion(minutos, 0);
        ruedaMin.ir(minutos);
        ruedaSeg.ir(0);
      });
      $('#atajos-duracion').append(b);
    }
  }
  iniciarHojaDuracion();
  $('#reloj-centro').addEventListener('click', (e) => {
    if (e.currentTarget.disabled) return;
    abrirHoja('hoja-duracion', e.currentTarget);
    const d = estado.params().tiempo.duracion;
    ruedaMin.mostrar(Math.floor(d / 60));       // las ruedas se colocan cuando la hoja ya es visible
    ruedaSeg.mostrar(d % 60);
    pintarAtajosDuracion();
  });

  // --- Abrir la pantalla ---
  $('#btn-tiempo').addEventListener('click', (e) => {
    abrirPantalla('pantalla-tiempo', e.currentTarget);
    pintar();
  });

  // --- Pintar: se llama varias veces por segundo mientras la pantalla está abierta ---
  let ultimo = {};
  const poner = (clave, valor, aplicar) => { if (ultimo[clave] !== valor) { ultimo[clave] = valor; aplicar(valor); } };

  function pintar() {
    if ($('#pantalla-tiempo').hidden) return;
    const p = estado.params();
    const t = p.tiempo;
    const a = p.aumento;
    const regresiva = t.modo === 'regresiva';
    const sonando = app.estaSonando();

    poner('modo', t.modo, () => {
      $('#modo-regresiva').setAttribute('aria-selected', String(regresiva));
      $('#modo-crono').setAttribute('aria-selected', String(!regresiva));
      $('#fila-detener').hidden = !regresiva;
    });

    // Reloj: la cuenta regresiva muestra los segundos que faltan (redondeados hacia arriba, como un temporizador de cocina).
    const segundos = regresiva ? Math.ceil(carrera.restante) : Math.floor(carrera.transcurrido);
    const texto = formatoReloj(segundos);
    poner('texto', texto, (v) => {
      const el = $('#reloj-digitos');
      el.textContent = v;
      el.classList.toggle('largo', v.length > 5);
    });
    const fraccion = regresiva ? carrera.restante / t.duracion : (carrera.transcurrido % 3600) / 3600;
    poner('anillo', fraccion.toFixed(3), () => { $('#anillo-avance').style.strokeDashoffset = String(LARGO_ANILLO * (1 - fraccion)); });
    $('#reloj').classList.toggle('terminado', carrera.terminada);

    // La duración solo se cambia con la tanda en cero (para no confundir lo que ya avanzó).
    const editable = regresiva && !carrera.enCurso && !carrera.terminada;
    poner('editable', editable, (v) => {
      $('#reloj-centro').disabled = !v;
      $('#reloj-lapiz').style.display = v ? '' : 'none';
      $('#reloj-centro').setAttribute('aria-label', v ? `Duración ${texto}. Toca para cambiarla` : `Reloj: ${texto}`);
    });

    poner('boton', sonando ? 'Pausar' : (carrera.enCurso && !carrera.terminada ? 'Continuar' : 'Iniciar'), (v) => { $('#reloj-iniciar').textContent = v; });
    poner('detener', t.detener, (v) => { $('#chk-detener').checked = v; });

    // Aumento gradual
    poner('aumento', JSON.stringify(a), () => {
      $('#chk-aumento').checked = a.activo;
      $('#tarjeta-aumento').classList.toggle('apagado', !a.activo);
      for (const c of CAMPOS) campos[c.clave].textContent = c.texto(a);
      $('#unidad-compases').setAttribute('aria-pressed', String(a.unidad === 'compases'));
      $('#unidad-segundos').setAttribute('aria-pressed', String(a.unidad === 'segundos'));
    });
    poner('resumen', `${JSON.stringify(a)}|${p.num}/${p.den}`, () => { $('#resumen-aumento').textContent = resumenAumento(a, p); });
  }

  return { pintar };
}

// "Llegas a 140 BPM en 40 compases (≈ 1 min 15 s en 4/4)"
export function resumenAumento(a, p) {
  const { pasos, unidades, segundos } = calcularAumento(a, { num: p.num, den: p.den });
  if (!pasos) return a.de >= a.meta ? 'El tempo inicial ya está en la meta: sube la meta para que haya aumento.' : '';
  if (a.unidad === 'compases') return `Llegas a ${a.meta} BPM en ${unidades} compases (≈ ${formatoCorto(segundos)} en ${p.num}/${p.den})`;
  return `Llegas a ${a.meta} BPM en ${formatoCorto(segundos)}`;
}
