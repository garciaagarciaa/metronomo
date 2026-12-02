// Conecta la pantalla con el motor y con los datos guardados.

import { Motor, PATRONES } from './motor.js';
import { SONIDOS, IDS_SONIDOS, FAMILIAS } from './sonidos.js';
import { FIGURAS, ORDEN_FIGURAS, figuraSvg } from './figuras.js';
import { Rueda } from './ruedas.js';
import { abrirHoja, hojaAbierta } from './hojas.js';
import { pantallaAbierta, cerrarPantallas } from './pantallas.js';
import { iniciarSesiones } from './sesiones.js';
import { Carrera } from './reloj.js';
import { iniciarTiempo } from './tiempo.js';
import { iniciarDetector } from './detector.js';
import { iniciarAjustes } from './ajustes.js';
import { aplicarTema } from './temas.js';
import { mantenerPantalla, sonarEnSilencio } from './sistema.js';
import * as estado from './estado.js';
import { BPM_MIN, BPM_MAX, limitar, redondear, formatoBpm, nombreTempo, leerBpm, formatoReloj } from './utilidades.js';

const $ = (selector) => document.querySelector(selector);
const motor = new Motor();

const NIVEL_TEXTO = { 2: 'fuerte', 1: 'suave', 0: 'silencio' };

// ---------- Del estado guardado al motor ----------
function cargarEnMotor() {
  const p = estado.params();
  motor.bpm = p.bpm;
  motor.ajustarCompas(p.acentos, p.den);   // también cuida que la cuenta no se salga si el compás es más corto
  motor.sonido = p.sonido;
  motor.volumen = p.volumen;
  motor.patron = PATRONES[p.figura] ?? PATRONES.negras;
  motor.aumento = p.aumento;
  motor.prepararSonido();                   // descarga los golpes del sonido de esta sesión
}

// ---------- Tempo ----------
const elBpm = $('#bpm-boton');
const elCampo = $('#bpm-campo');
const elPie = $('#bpm-pie');
const perilla = $('#perilla');

// Las 28 marcas alrededor de la perilla. Se encienden hasta el tempo actual.
// La perilla gira 1 grado por BPM: de 30 a 300 BPM recorre 270 grados (de -135° a +135°).
const marcas = [];
for (let k = 0; k < 28; k++) {
  const angulo = -135 + k * (270 / 27);
  const el = document.createElement('span');
  el.className = 'marca';
  el.style.setProperty('--a', `${angulo.toFixed(2)}deg`);
  $('#marcas').append(el);
  marcas.push({ el, angulo });
}

function pintarTempo() {
  const bpm = estado.params().bpm;
  const texto = formatoBpm(bpm);
  elBpm.textContent = texto;
  elBpm.classList.toggle('largo', texto.length > 3);   // con decimales el número se achica para caber
  elBpm.setAttribute('aria-label', `Tempo ${texto} BPM. Toca para escribirlo`);
  $('#tempo-nombre').textContent = nombreTempo(bpm);
  const giro = bpm - 165;
  perilla.querySelector('.giro').style.setProperty('--giro', `${giro}deg`);
  for (const m of marcas) m.el.classList.toggle('on', m.angulo <= giro + 0.01);
  perilla.setAttribute('aria-valuenow', texto);
}

function ponerBpm(valor) {
  const bpm = limitar(redondear(valor, 3), BPM_MIN, BPM_MAX);
  if (bpm === estado.params().bpm) return;
  estado.cambiar({ bpm });
  motor.bpm = bpm;
  pintarTempo();
}

// Los botones − y + y las flechas se mueven de 1 en 1 entero (si había decimales, primero se redondea).
const moverBpm = (delta) => ponerBpm(Math.round(estado.params().bpm) + delta);
$('#menos').addEventListener('click', () => moverBpm(-1));
$('#mas').addEventListener('click', () => moverBpm(1));

// --- Escribir el tempo con el teclado (hasta 3 decimales) ---
let editando = false;
function abrirEdicion() {
  editando = true;
  elBpm.hidden = true;
  elCampo.hidden = false;
  elCampo.value = formatoBpm(estado.params().bpm);
  elPie.textContent = 'ENTER PARA ACEPTAR';
  elCampo.focus();
  elCampo.select();
}
function cerrarEdicion(aceptar) {
  if (!editando) return;      // evita cerrar dos veces (Enter y luego el blur)
  editando = false;
  const valor = aceptar ? leerBpm(elCampo.value) : null;
  elCampo.hidden = true;
  elBpm.hidden = false;
  elPie.textContent = 'BPM';
  if (valor !== null) ponerBpm(valor);
}
elBpm.addEventListener('click', abrirEdicion);
elCampo.addEventListener('input', () => { elCampo.value = elCampo.value.replace(/[^0-9.,]/g, ''); });
elCampo.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') cerrarEdicion(true);
  else if (e.key === 'Escape') cerrarEdicion(false);
});
elCampo.addEventListener('blur', () => cerrarEdicion(true));

// --- La perilla acepta dos gestos ---
//  • GIRAR: seguir el borde con el dedo en círculo. 1 grado = 1 BPM, así el punto se queda debajo del dedo.
//  • DESLIZAR: jalar hacia arriba o abajo (arriba sube). Cada 2 píxeles = 1 BPM.
// Cuál de los dos es se decide con los primeros píxeles del movimiento:
//  – si el dedo empezó cerca del centro, no hay borde que seguir: desliza;
//  – si empezó en el borde y se mueve hacia el centro o hacia afuera en vertical (arriba o abajo de la perilla): desliza;
//  – en cualquier otro caso (se mueve a lo largo del borde): gira.
// Los dos cuentan en pasos de 1 entero; con solo tocar la perilla no se pierden los decimales.
const UMBRAL_GESTO = 6;     // píxeles que se mueve el dedo antes de decidir
const BPM_POR_PIXEL = 0.5;
let arrastre = null;
const anguloDe = (e, c) => (Math.atan2(e.clientY - c.y, e.clientX - c.x) * 180) / Math.PI;

function decidirGesto(a, dx, dy) {
  if (a.r0 < 0.45 * a.radio) return 'desliza';
  const ux = (a.x0 - a.c.x) / a.r0;     // dirección que apunta hacia afuera desde el centro
  const uy = (a.y0 - a.c.y) / a.r0;
  const radial = Math.abs(dx * ux + dy * uy);
  const tangente = Math.abs(-dx * uy + dy * ux);
  return radial > tangente && Math.abs(dy) >= Math.abs(dx) ? 'desliza' : 'gira';
}

// Zona muerta: los primeros píxeles de movimiento no cambian nada (así un toque no mueve el tempo), pero tampoco
// desplazan el punto de partida. Resultado: al volver con el dedo a donde empezaste, vuelves al tempo de partida.
const zonaMuerta = (valor, umbral) => Math.sign(valor) * Math.max(0, Math.abs(valor) - umbral);

perilla.addEventListener('pointerdown', (e) => {
  try { perilla.setPointerCapture(e.pointerId); } catch { /* si el navegador no la concede, el gesto sigue funcionando sin captura */ }
  const r = perilla.getBoundingClientRect();
  const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  const r0 = Math.hypot(e.clientX - c.x, e.clientY - c.y);
  arrastre = {
    c, radio: r.width / 2, x0: e.clientX, y0: e.clientY, r0,
    angulo: anguloDe(e, c), acum: 0,
    umbralGrados: Math.max(2, (UMBRAL_GESTO / Math.max(r0, 1)) * (180 / Math.PI)),   // lo que equivalen 6 px en grados
    base: Math.round(estado.params().bpm), modo: null, movio: false,
  };
});
perilla.addEventListener('pointermove', (e) => {
  const a = arrastre;
  if (!a) return;
  const ang = anguloDe(e, a.c);
  let d = ang - a.angulo;
  if (d > 180) d -= 360;        // el ángulo "da la vuelta" al cruzar de 180° a -180°
  if (d < -180) d += 360;
  a.angulo = ang;
  a.acum += d;

  if (!a.modo) {
    const dx = e.clientX - a.x0, dy = e.clientY - a.y0;
    if (Math.hypot(dx, dy) < UMBRAL_GESTO) return;
    a.modo = decidirGesto(a, dx, dy);
  }

  let pasos, objetivo;
  if (a.modo === 'gira') {
    pasos = Math.round(zonaMuerta(a.acum, a.umbralGrados));
    objetivo = limitar(a.base + pasos, BPM_MIN, BPM_MAX);
    // Al topar con el límite no se acumula de más: si el dedo sigue y luego regresa, el tempo baja enseguida.
    if (objetivo !== a.base + pasos) a.acum = Math.sign(pasos) * (Math.abs(objetivo - a.base) + a.umbralGrados);
  } else {
    const arriba = a.y0 - e.clientY;     // positivo = el dedo subió
    pasos = Math.round(zonaMuerta(arriba, UMBRAL_GESTO) * BPM_POR_PIXEL);
    objetivo = limitar(a.base + pasos, BPM_MIN, BPM_MAX);
    if (objetivo !== a.base + pasos) a.y0 = e.clientY + Math.sign(pasos) * (Math.abs(objetivo - a.base) / BPM_POR_PIXEL + UMBRAL_GESTO);
  }
  if (objetivo !== a.base || a.movio) {
    a.movio = true;
    ponerBpm(objetivo);
  }
});
const soltarPerilla = () => { arrastre = null; };
perilla.addEventListener('pointerup', soltarPerilla);
perilla.addEventListener('pointercancel', soltarPerilla);

// Rueda del mouse o trackpad sobre la perilla: un paso por cada 40 unidades.
let ruedaAcum = 0;
perilla.addEventListener('wheel', (e) => {
  e.preventDefault();
  ruedaAcum += e.deltaY;
  const pasos = Math.trunc(ruedaAcum / 40);
  if (pasos) {
    ruedaAcum -= pasos * 40;
    moverBpm(-pasos);
  }
}, { passive: false });

// --- Tap tempo ---
// Promedia el intervalo entre los últimos toques. Si pasan más de 2 segundos sin tocar, empieza de nuevo.
let toques = [];
function tocarTap() {
  const ahora = performance.now();
  if (toques.length && ahora - toques[toques.length - 1] > 2000) toques = [];
  toques.push(ahora);
  if (toques.length > 6) toques.shift();
  if (toques.length >= 2) {
    const promedio = (toques[toques.length - 1] - toques[0]) / (toques.length - 1);
    ponerBpm(redondear(60000 / promedio, 2));   // tap con 2 decimales
  }
  const tap = $('#tap');
  tap.classList.add('destello');
  setTimeout(() => tap.classList.remove('destello'), 120);
}
// Con mouse o dedo se usa pointerdown (más preciso que esperar al "click"); con teclado, el click normal.
$('#tap').addEventListener('pointerdown', tocarTap);
$('#tap').addEventListener('click', (e) => { if (e.detail === 0) tocarTap(); });

// ---------- Bloques de acento ----------
let bloques = [];
function pintarBloque(i) {
  const nivel = estado.params().acentos[i];
  const b = bloques[i];
  b.children[0].classList.toggle('on', nivel >= 2);   // barra de arriba: solo en fuerte
  b.children[1].classList.toggle('on', nivel >= 1);   // barra de abajo: en fuerte y suave
  b.setAttribute('aria-label', `Tiempo ${i + 1}: ${NIVEL_TEXTO[nivel]}. Toca para cambiar`);
}
function pintarBloques() {
  const contenedor = $('#bloques');
  contenedor.replaceChildren();
  const cuantos = estado.params().acentos.length;
  contenedor.style.setProperty('--n', cuantos);
  contenedor.style.setProperty('--hueco', `${cuantos <= 6 ? 16 : cuantos <= 9 ? 10 : 6}px`);
  bloques = estado.params().acentos.map((_, i) => {
    const b = document.createElement('button');
    b.className = 'bloque';
    b.innerHTML = '<span class="rayita"></span><span class="rayita"></span>';
    b.addEventListener('click', () => rotarAcento(i));
    contenedor.append(b);
    return b;
  });
  bloques.forEach((_, i) => pintarBloque(i));
  encendido = -1;
}
function rotarAcento(i) {
  const acentos = [...estado.params().acentos];
  acentos[i] = acentos[i] === 2 ? 1 : acentos[i] === 1 ? 0 : 2;
  estado.cambiar({ acentos });
  motor.acentos = acentos;
  pintarBloque(i);
}

// El destello va ligado al reloj de audio: en cada cuadro se pregunta al motor qué tiempo está sonando.
let encendido = -1;
function cuadro() {
  const ahora = motor.tiempoEncendido();
  if (ahora !== encendido) {
    bloques[encendido]?.classList.remove('pulso');
    bloques[ahora]?.classList.add('pulso');
    encendido = ahora;
  }
  requestAnimationFrame(cuadro);
}

// ---------- Play / Stop ----------
const play = $('#play');
function pintarPlay() {
  play.classList.toggle('sonando', motor.sonando);
  play.setAttribute('aria-label', motor.sonando ? 'Detener' : 'Iniciar');
  aplicarSistema();
}
// La pantalla se mantiene encendida solo mientras suena el metrónomo (y si el ajuste está activado).
function aplicarSistema() {
  const a = estado.ajustes();
  mantenerPantalla(motor.sonando && a.pantallaEncendida);
  sonarEnSilencio(a.ignorarSilencio);
}
async function alternar() {
  try {
    // Tras una cuenta regresiva terminada, Play empieza una tanda nueva.
    if (!motor.sonando && carrera.terminada) reiniciarCarrera();
    const trabajo = motor.alternar();
    // El reloj y el tiempo practicado corren mientras suena el metrónomo, y se pausan cuando se detiene.
    if (motor.sonando) { empezarConteo(); carrera.empezar(); } else { pararConteo(); carrera.pausar(); }
    pintarPlay();
    await trabajo;
  } catch (error) {
    console.error('No se pudo activar el audio', error);
    motor.detener();
    pararConteo();
    carrera.pausar();
  }
  pintarPlay();
}
play.addEventListener('click', alternar);
// Aviso en el botón Play si el sistema cortó el sonido; cualquier toque en la pantalla intenta reanudarlo.
motor.alEstadoAudio = (ok) => play.classList.toggle('sin-audio', !ok);
document.addEventListener('pointerdown', () => { if (motor.sonando) motor.recuperar(); }, { capture: true });

// ---------- Teclado (en la Mac) ----------
// Espacio = play/stop · flechas = ±1 BPM (con Shift, ±10)
document.addEventListener('keydown', (e) => {
  if (hojaAbierta() || pantallaAbierta() || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) alternar();
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
    e.preventDefault();
    moverBpm(e.shiftKey ? 10 : 1);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
    e.preventDefault();
    moverBpm(e.shiftKey ? -10 : -1);
  }
});
// Evita que la barra espaciadora además "oprima" el botón que tenga el foco.
document.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && !hojaAbierta() && !pantallaAbierta() && !(e.target instanceof HTMLInputElement)) e.preventDefault();
});


// ---------- Hojas: compás, figura rítmica y sonido ----------

// --- Compás: dos ruedas (tiempos por compás / unidad) ---
const NUMEROS = Array.from({ length: 16 }, (_, i) => i + 1);
const UNIDADES = [2, 4, 8, 16];
const NOMBRE_UNIDAD = { 2: 'blanca', 4: 'negra', 8: 'corchea', 16: 'semicorchea' };
const ATAJOS = [[2, 4], [3, 4], [4, 4], [6, 8], [7, 8], [12, 8]];
let ruedaNum = null;
let ruedaDen = null;

// Si el compás se alarga, los tiempos nuevos entran suaves; si se acorta, se quitan los últimos.
// Así lo que ya ajustaste de los acentos no se pierde al probar otro número.
const ajustarAcentos = (viejos, n) => {
  const nuevos = viejos.slice(0, n);
  while (nuevos.length < n) nuevos.push(1);
  return nuevos;
};

function ponerCompas(num, den) {
  const p = estado.params();
  if (num === p.num && den === p.den) return;
  const acentos = ajustarAcentos(p.acentos, num);
  estado.cambiar({ num, den, acentos });
  motor.ajustarCompas(acentos, den);
  pintarBloques();
  pintarRapidos();
  pintarHojaCompas();
}

function pintarHojaCompas() {
  const { num, den } = estado.params();
  $('#compas-desc').textContent = `${num} ${num === 1 ? 'tiempo' : 'tiempos'} por compás · cada uno dura una ${NOMBRE_UNIDAD[den]} (el BPM siempre cuenta negras)`;
  for (const b of $('#atajos-compas').children) b.setAttribute('aria-pressed', String(b.dataset.num === String(num) && b.dataset.den === String(den)));
}

function iniciarHojaCompas() {
  ruedaNum = new Rueda($('#rueda-num'), {
    valores: NUMEROS, etiqueta: 'Tiempos por compás',
    alCambiar: (v) => ponerCompas(v, estado.params().den),
  });
  ruedaDen = new Rueda($('#rueda-den'), {
    valores: UNIDADES, etiqueta: 'Unidad del compás',
    alCambiar: (v) => ponerCompas(estado.params().num, v),
  });
  for (const [n, d] of ATAJOS) {
    const b = document.createElement('button');
    b.className = 'atajo';
    b.textContent = `${n}/${d}`;
    b.dataset.num = n;
    b.dataset.den = d;
    b.addEventListener('click', () => {
      ponerCompas(n, d);
      ruedaNum.ir(n);
      ruedaDen.ir(d);
    });
    $('#atajos-compas').append(b);
  }
  $('#btn-compas').addEventListener('click', (e) => {
    abrirHoja('hoja-compas', e.currentTarget);
    const { num, den } = estado.params();
    ruedaNum.mostrar(num);       // las ruedas se colocan cuando la hoja ya es visible
    ruedaDen.mostrar(den);
    pintarHojaCompas();
  });
}

// --- Figura rítmica: cuadrícula con la notación dibujada ---
function pintarHojaFigura() {
  const actual = estado.params().figura;
  for (const b of $('#cuadricula-figuras').children) b.setAttribute('aria-pressed', String(b.dataset.id === actual));
}

function iniciarHojaFigura() {
  for (const id of ORDEN_FIGURAS) {
    const b = document.createElement('button');
    b.className = 'ficha';
    b.dataset.id = id;
    b.innerHTML = `<span class="dibujo">${figuraSvg(id)}</span><span class="nombre">${FIGURAS[id].nombre}</span>`;
    b.addEventListener('click', () => {
      estado.cambiar({ figura: id });
      motor.patron = PATRONES[id];
      pintarHojaFigura();
      pintarRapidos();
    });
    $('#cuadricula-figuras').append(b);
  }
  $('#btn-figura').addEventListener('click', (e) => {
    abrirHoja('hoja-figura', e.currentTarget);
    pintarHojaFigura();
  });
}

// --- Sonido: carrusel (tocar o deslizar para elegir), atajos por familia y volumen ---
const ICONO_PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"></path></svg>';
const ICONO_ONDA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 12h2"></path><path d="M8 8v8"></path><path d="M12 5v14"></path><path d="M16 8v8"></path><path d="M20 11v2"></path></svg>';
const PASO_TARJETA = 132;          // distancia entre tarjetas vecinas, en píxeles
let arrastroSonido = false;        // para que soltar un deslizamiento no cuente además como toque

const indiceSonido = () => IDS_SONIDOS.indexOf(estado.params().sonido);

function pintarHojaSonido() {
  const i = indiceSonido();
  [...$('#carrusel').children].forEach((tarjeta, k) => {
    const lado = k - i;
    const d = Math.abs(lado);
    tarjeta.style.setProperty('--lado', lado);
    tarjeta.style.setProperty('--escala', d === 0 ? 1 : d === 1 ? 0.82 : 0.68);
    tarjeta.style.opacity = d === 0 ? 1 : d === 1 ? 0.75 : d === 2 ? 0.35 : 0;
    tarjeta.style.zIndex = 10 - Math.min(d, 9);
    tarjeta.style.visibility = d > 2 ? 'hidden' : 'visible';
    tarjeta.setAttribute('aria-pressed', String(d === 0));
    const { nombre } = SONIDOS[IDS_SONIDOS[k]];
    tarjeta.setAttribute('aria-label', d === 0 ? `${nombre}, elegido. Toca para escucharlo` : `Elegir ${nombre}`);
  });
  $('#son-posicion').textContent = `${i + 1} de ${IDS_SONIDOS.length}`;
  $('#son-antes').disabled = i === 0;
  $('#son-despues').disabled = i === IDS_SONIDOS.length - 1;
  const familia = SONIDOS[IDS_SONIDOS[i]].familia;
  for (const b of $('#familias').children) b.setAttribute('aria-pressed', String(b.textContent === familia));
  $('#volumen').value = Math.round(estado.params().volumen * 100);
}

function elegirSonido(k) {
  const id = IDS_SONIDOS[Math.min(IDS_SONIDOS.length - 1, Math.max(0, k))];
  if (id === estado.params().sonido) return;
  estado.cambiar({ sonido: id });
  motor.sonido = id;
  motor.prepararSonido();      // descarga sus golpes
  pintarHojaSonido();
  pintarRapidos();
}

function iniciarHojaSonido() {
  const carrusel = $('#carrusel');
  IDS_SONIDOS.forEach((id, k) => {
    const sonido = SONIDOS[id];
    const tarjeta = document.createElement('button');
    tarjeta.className = 'tarjeta-sonido';
    tarjeta.dataset.id = id;
    tarjeta.innerHTML = `<span class="oir">${ICONO_PLAY}</span><span class="nombre">${sonido.nombre}</span><span class="desc">${sonido.familia}</span>`;
    // Tocar una tarjeta de al lado la elige; tocar la del centro (o el ▶ de cualquiera) la hace sonar.
    tarjeta.addEventListener('click', async (e) => {
      if (arrastroSonido) return;
      const oir = e.target.closest('.oir');
      if (!oir && id !== estado.params().sonido) { elegirSonido(k); return; }
      const icono = tarjeta.querySelector('.oir');
      icono.innerHTML = ICONO_ONDA;
      setTimeout(() => { icono.innerHTML = ICONO_PLAY; }, 500);
      try { await motor.muestra(id); } catch (error) { console.error('No se pudo reproducir la muestra', error); }
    });
    carrusel.append(tarjeta);
  });

  // Deslizar con el dedo (o el mouse): cada ancho de tarjeta recorrido avanza un sonido.
  let desde = null;
  carrusel.addEventListener('pointerdown', (e) => { desde = { x: e.clientX, i: indiceSonido() }; arrastroSonido = false; });
  window.addEventListener('pointermove', (e) => {
    if (!desde) return;
    const dx = e.clientX - desde.x;
    if (Math.abs(dx) > 12) arrastroSonido = true;
    if (arrastroSonido) elegirSonido(desde.i - Math.round(dx / (PASO_TARJETA * 0.7)));
  });
  const soltar = () => { desde = null; };
  window.addEventListener('pointerup', soltar);
  window.addEventListener('pointercancel', soltar);

  $('#son-antes').addEventListener('click', () => elegirSonido(indiceSonido() - 1));
  $('#son-despues').addEventListener('click', () => elegirSonido(indiceSonido() + 1));
  for (const familia of FAMILIAS) {
    const b = document.createElement('button');
    b.className = 'atajo';
    b.textContent = familia;
    b.addEventListener('click', () => elegirSonido(IDS_SONIDOS.findIndex((id) => SONIDOS[id].familia === familia)));
    $('#familias').append(b);
  }
  $('#volumen').addEventListener('input', (e) => {
    const v = Number(e.target.value) / 100;
    estado.cambiar({ volumen: v });
    motor.volumen = v;
  });
  $('#btn-sonido').addEventListener('click', (e) => {
    abrirHoja('hoja-sonido', e.currentTarget);
    pintarHojaSonido();
  });
}

function iniciarHojas() {
  iniciarHojaCompas();
  iniciarHojaFigura();
  iniciarHojaSonido();
}


// ---------- Tiempo practicado ----------
// Mientras el metrónomo suena, se va sumando el tiempo a la sesión activa. Se registra al detener, al cambiar de sesión,
// cada 15 segundos (por si se cierra la página de golpe) y al esconder o cerrar la página.
let ultimoRegistro = null;     // instante del último registro mientras suena (null = no está contando)
let relojConteo = null;

function registrarPractica() {
  if (ultimoRegistro === null) return;
  const ahora = Date.now();
  estado.sumarPractica(estado.datos.activa, (ahora - ultimoRegistro) / 1000);
  ultimoRegistro = ahora;
}
function empezarConteo() {
  if (ultimoRegistro !== null) return;
  ultimoRegistro = Date.now();
  relojConteo = setInterval(registrarPractica, 15000);
}
function pararConteo() {
  registrarPractica();
  ultimoRegistro = null;
  clearInterval(relojConteo);
}
window.addEventListener('pagehide', registrarPractica);
motor.enSegundoPlano = document.hidden;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) motor.recuperar();    // al volver a la app, si iOS cortó el audio, se reanuda
  motor.enSegundoPlano = document.hidden;     // escondida: el motor programa más lejos, para que el tempo no se arrastre
  if (document.hidden) registrarPractica();
});

// ---------- Cambiar de sesión ----------
// El metrónomo toma los parámetros de la sesión elegida. Si estaba sonando, sigue sonando con los nuevos.
function cambiarSesion(id) {
  registrarPractica();             // lo practicado hasta ahora se queda en la sesión anterior
  estado.activar(id);
  cargarEnMotor();
  reiniciarCarrera();              // otra sesión es una tanda nueva: reloj en cero y, si hay aumento gradual, tempo en "Desde"
  pintarBloques();
  pintarTempo();
  pintarRapidos();
}


// ---------- Reloj de práctica y aumento gradual ----------
// El reloj va acoplado al Play. Una "tanda" es lo que lleva desde que se reinicia: puede pausarse y continuar.
// El aumento gradual lo cuenta el motor (con su reloj de audio) y aquí solo se refleja el nuevo tempo.
const carrera = new Carrera({
  leerTiempo: () => estado.params().tiempo,
  alTerminar: terminarTemporizador,
});
// El motor avisa del nuevo tempo cuando termina de programar el tiempo anterior, casi un tiempo ANTES de que suene el cambio.
// Para que la cifra cambie en el mismo instante en que cambia el sonido, se espera hasta ese instante (con la latencia de salida).
// `generacion` evita que un aviso viejo pise el tempo si mientras tanto se cambió de sesión o se reinició la tanda.
let generacion = 0;
// Aviso auditivo del final: el motor pregunta cuánto falta de la cuenta regresiva (solo si hay una corriendo).
motor.restanteCuenta = () => (estado.params().tiempo.modo === 'regresiva' && carrera.corriendo && !carrera.terminada ? carrera.restante : null);
motor.alSubirTempo = (bpm, instante) => {
  const ctx = motor.ctx;
  const espera = ctx ? Math.max(0, (instante - ctx.currentTime + (ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * 1000) : 0;
  const mia = generacion;
  setTimeout(() => { if (mia === generacion) ponerBpm(bpm); }, espera);
};

function cambiarTiempo(parcial) {
  estado.cambiar({ tiempo: { ...estado.params().tiempo, ...parcial } });
}
function cambiarAumento(parcial) {
  const aumento = { ...estado.params().aumento, ...parcial };
  estado.cambiar({ aumento });
  motor.aumento = aumento;
}
// Una tanda nueva con aumento gradual empieza en el tempo "Desde".
function aplicarDesde() {
  const a = estado.params().aumento;
  if (a.activo) ponerBpm(a.de);
}
function reiniciarCarrera() {
  generacion++;
  carrera.reiniciar();
  motor.reiniciarAumento();
  aplicarDesde();
  if (motor.sonando) carrera.empezar();     // si estaba sonando, la tanda nueva empieza de inmediato
  tick();
}
// La cuenta regresiva llegó a cero: si así se configuró, el metrónomo se detiene.
function terminarTemporizador() {
  if (estado.params().tiempo.detener) {
    motor.detener();
    pararConteo();
    pintarPlay();
  }
}

let tiempo = null;     // la pantalla "Tiempo" (se crea al arrancar, más abajo)

// Mientras hay una tanda a medias, el botón del reloj (arriba a la derecha) muestra la hora en vez del ícono.
let textoMini = undefined;
function pintarBotonTiempo() {
  let texto = null;
  if (carrera.enCurso && estado.ajustes().mostrarTiempo) {      // con el ajuste apagado, el botón siempre muestra su ícono
    const t = estado.params().tiempo;
    texto = formatoReloj(t.modo === 'regresiva' ? Math.ceil(carrera.restante) : carrera.transcurrido);
  }
  if (texto === textoMini) return;
  textoMini = texto;
  const mini = $('#tiempo-mini');
  mini.hidden = texto === null;
  mini.textContent = texto ?? '';
  mini.classList.toggle('largo', (texto?.length ?? 0) > 5);
  $('#btn-tiempo').classList.toggle('con-tiempo', texto !== null);
  $('#btn-tiempo').setAttribute('aria-label', texto ? `Tiempo ${texto}. Abrir` : 'Tiempo y aumento gradual');
}
function tick() {
  carrera.revisar();
  pintarBotonTiempo();
  tiempo?.pintar();
}

// ---------- Inicio ----------
function pintarRapidos() {
  const p = estado.params();
  $('#compas-valor').textContent = `${p.num}/${p.den}`;
  const figura = FIGURAS[p.figura] ?? FIGURAS.negras;
  $('#figura-valor').innerHTML = figuraSvg(p.figura);
  $('#figura-nombre').textContent = figura.nombre;
  $('#sonido-nombre').textContent = SONIDOS[p.sonido].nombre;
  $('#sesion-nombre').textContent = estado.sesionActiva().nombre;
}

const ajustesGuardados = estado.ajustes();
aplicarTema(ajustesGuardados.tema, ajustesGuardados.paleta);
aplicarSistema();
cargarEnMotor();
aplicarDesde();                    // si la sesión tiene aumento gradual, la tanda arranca en "Desde"
iniciarHojas();
iniciarSesiones({ alActivar: cambiarSesion });
iniciarAjustes({ alCambiar: aplicarSistema });
tiempo = iniciarTiempo({
  carrera,
  estaSonando: () => motor.sonando,
  alternar,
  reiniciar: reiniciarCarrera,
  cambiarTiempo,
  cambiarAumento,
  alCambiarDesde: () => { if (!carrera.enCurso) aplicarDesde(); },   // con la tanda en cero, cambiar "Desde" mueve el tempo ya
  alCambiarMostrar: tick,                                           // repinta el botón del reloj al instante
});
setInterval(tick, 200);
const detector = iniciarDetector({
  antesDeEscuchar: () => { if (motor.sonando) alternar(); },     // el micrófono no debe grabar los clics del propio metrónomo
  alAplicar: (bpm) => { ponerBpm(bpm); cerrarPantallas(); },
});
document.addEventListener('pantalla-cerrada', pintarRapidos);    // por si cambió el nombre de la sesión activa
pintarBloques();
pintarTempo();
pintarRapidos();
pintarPlay();
requestAnimationFrame(cuadro);

// Solo para pruebas: con "?depurar" en la dirección se puede mirar el motor y el reloj desde la consola del navegador.
if (location.search.includes('depurar')) window.__metronomo = { motor, carrera, detector };

// Para que la app abra sin internet se registra el "service worker" (sw.js). En tu propia computadora (localhost) no se
// activa, para que al editar el código siempre veas la versión nueva; con "?sw" en la dirección sí se activa, para probarlo.
const enMiCompu = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
if ('serviceWorker' in navigator && location.protocol !== 'file:' && (!enMiCompu || location.search.includes('sw'))) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((error) => console.warn('No se pudo activar el modo sin internet', error)));
}
