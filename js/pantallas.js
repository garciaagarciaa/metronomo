// Las "pantallas": vistas completas que se montan sobre el metrónomo (la biblioteca y el detalle de una sesión).
// Funcionan como una pila: abrir una encima de otra y "volver" regresa a la anterior.
// Al volver, el foco regresa al botón que la abrió (importante para quien usa el teclado o un lector de pantalla).

import './hojas.js';   // se importa primero para que su Escape (cerrar una hoja) se atienda antes que el de aquí

const pila = [];

export const pantallaAbierta = () => pila.length > 0;
export const pantallaActual = () => pila.at(-1)?.el.id ?? null;

export function abrirPantalla(id, disparador = document.activeElement) {
  const el = document.getElementById(id);
  el.hidden = false;
  pila.push({ el, retorno: disparador });
  (el.querySelector('[data-foco]') ?? el.querySelector('button'))?.focus();
}

export function volver() {
  const p = pila.pop();
  if (!p) return;
  p.el.hidden = true;
  p.retorno?.focus?.();
  document.dispatchEvent(new CustomEvent('pantalla-cerrada', { detail: p.el.id }));
}

export function cerrarPantallas() {
  while (pila.length) volver();
}

document.addEventListener('click', (e) => {
  const boton = e.target.closest('[data-volver]');
  if (boton && pila.length && pila.at(-1).el.contains(boton)) volver();
});

document.addEventListener('keydown', (e) => {
  // Si una hoja acaba de atender el Escape (cerrarse), no se cierra también la pantalla de abajo.
  if (e.key === 'Escape' && !e.defaultPrevented && pila.length) {
    e.preventDefault();
    volver();
  }
});
