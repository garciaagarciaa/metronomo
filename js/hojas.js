// Las "hojas": paneles que suben desde abajo (compás, figura rítmica, sonido).
// Se cierran con "Listo", tocando fuera de la hoja o con Escape. Al abrir, el foco pasa a la hoja
// (para quien usa el teclado o un lector de pantalla) y al cerrar regresa al botón que la abrió.

let abierta = null;
let retorno = null;

export const hojaAbierta = () => abierta;

export function abrirHoja(id, disparador = document.activeElement) {
  cerrarHoja();
  const capa = document.getElementById(id);
  capa.hidden = false;
  abierta = capa;
  retorno = disparador;
  (capa.querySelector('[data-foco]') ?? capa.querySelector('.listo'))?.focus();   // en las confirmaciones, el foco empieza en "Cancelar"
  capa.dispatchEvent(new CustomEvent('hoja-abierta'));
}

export function cerrarHoja() {
  if (!abierta) return;
  abierta.hidden = true;
  abierta = null;
  retorno?.focus?.();
  retorno = null;
}

document.addEventListener('click', (e) => {
  if (abierta && e.target.closest('[data-cerrar]') && abierta.contains(e.target)) cerrarHoja();
});

document.addEventListener('keydown', (e) => {
  if (!abierta) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    cerrarHoja();
  } else if (e.key === 'Tab') {
    // El foco se queda dando vueltas dentro de la hoja mientras está abierta.
    const enfocables = [...abierta.querySelectorAll('button:not([disabled]), input, [tabindex="0"]')].filter((el) => !el.closest('[hidden]'));
    if (!enfocables.length) return;
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  }
});
