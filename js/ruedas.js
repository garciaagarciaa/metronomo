// Una rueda de selección, como las del reloj del iPhone: se desliza con el dedo, el mouse o el teclado
// y el valor elegido es el que queda en el centro.
//
// Por qué se hace con una lista que "se pega" a cada elemento (scroll-snap): así el navegador se encarga
// del deslizamiento con inercia, que se siente nativo en el iPhone y en la Mac, sin programarlo a mano.

const ALTO = 44;   // alto de cada valor, en píxeles (debe coincidir con --alto-rueda en el CSS)

export class Rueda {
  // contenedor: el elemento donde se dibuja · valores: lista de opciones · alCambiar(valor): se avisa en cada cambio
  constructor(contenedor, { valores, etiqueta, alCambiar }) {
    this.valores = valores;
    this.alCambiar = alCambiar;
    this.indice = 0;
    this.programatico = false;    // true mientras la rueda se mueve sola (no se avisa de valores intermedios)

    contenedor.classList.add('rueda');
    contenedor.replaceChildren();
    const franja = document.createElement('span');
    franja.className = 'franja';
    this.lista = document.createElement('div');
    this.lista.className = 'rueda-lista';
    this.lista.tabIndex = 0;
    this.lista.setAttribute('role', 'spinbutton');
    this.lista.setAttribute('aria-label', etiqueta);
    this.lista.setAttribute('aria-valuemin', String(valores[0]));
    this.lista.setAttribute('aria-valuemax', String(valores[valores.length - 1]));

    this.items = valores.map((valor, i) => {
      const item = document.createElement('div');
      item.className = 'rueda-item';
      item.textContent = valor;
      item.setAttribute('aria-hidden', 'true');
      item.addEventListener('click', () => this.elegir(i));
      this.lista.append(item);
      return item;
    });
    contenedor.append(franja, this.lista);

    this.lista.addEventListener('scroll', () => {
      if (this.programatico) return;
      const i = Math.min(this.valores.length - 1, Math.max(0, Math.round(this.lista.scrollTop / ALTO)));
      if (i !== this.indice) {
        this.indice = i;
        this.pintar();
        this.alCambiar(this.valores[i]);
      }
    });
    this.lista.addEventListener('keydown', (e) => {
      const saltos = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 };
      let destino = null;
      if (e.key in saltos) destino = this.indice + saltos[e.key];
      else if (e.key === 'Home') destino = 0;
      else if (e.key === 'End') destino = this.valores.length - 1;
      if (destino === null) return;
      e.preventDefault();
      this.elegir(Math.min(this.valores.length - 1, Math.max(0, destino)));
    });
    this.pintar();
  }

  // Marca cuál es el valor central y cuáles están cerca (el CSS les da tamaño y opacidad según su distancia).
  pintar() {
    this.items.forEach((item, i) => { item.dataset.d = Math.min(3, Math.abs(i - this.indice)); });
    this.lista.setAttribute('aria-valuenow', String(this.valores[this.indice]));
  }

  // Coloca la rueda en un valor, sin animación. Se usa al abrir la hoja (ya visible, si no el navegador ignora el desplazamiento).
  mostrar(valor) {
    const i = this.valores.indexOf(valor);
    if (i < 0) return;
    this.indice = i;
    this.programatico = true;
    this.lista.scrollTop = i * ALTO;
    this.pintar();
    setTimeout(() => { this.programatico = false; }, 60);
  }

  // Lleva la rueda a un valor con animación y avisa solo del valor final.
  ir(valor) {
    const i = this.valores.indexOf(valor);
    if (i < 0 || i === this.indice) return;
    this.indice = i;
    this.programatico = true;
    this.lista.scrollTo({ top: i * ALTO, behavior: 'smooth' });
    this.pintar();
    clearTimeout(this.espera);
    this.espera = setTimeout(() => { this.programatico = false; }, 500);
  }

  // El usuario eligió un valor (tocándolo o con el teclado): se mueve la rueda y se avisa.
  elegir(i) {
    if (i === this.indice) return;
    this.ir(this.valores[i]);
    this.alCambiar(this.valores[i]);
  }
}
