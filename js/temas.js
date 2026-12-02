// Los estilos de la app. Los colores viven en css/temas.css; aquí solo se elige cuál está activo.

export const TEMAS = [
  { id: 'tactil', nombre: 'Minimalista táctil', desc: 'Suave y claro, con la paleta que elijas' },
  { id: 'oscuro', nombre: 'Oscuro táctil', desc: 'Gris mate con sombras suaves' },
  { id: 'claro', nombre: 'Claro minimalista', desc: 'Limpio, ideal con mucha luz' },
  { id: 'retro', nombre: 'Analógico retro', desc: 'Como un equipo vintage' },
  { id: 'neon', nombre: 'Neón / escenario', desc: 'Negro profundo y brillo, para lugares oscuros' },
];

export const PALETAS = [
  { id: 'salvia', nombre: 'Salvia' },
  { id: 'grafito', nombre: 'Grafito' },
  { id: 'arena', nombre: 'Arena' },
  { id: 'lavanda', nombre: 'Lavanda' },
  { id: 'oceano', nombre: 'Océano' },
];

// Pone el estilo y la paleta en <html>, y le avisa al navegador el color de fondo (para la barra del sistema).
export function aplicarTema(tema, paleta) {
  const raiz = document.documentElement;
  raiz.dataset.tema = tema;
  raiz.dataset.paleta = paleta;
  const color = getComputedStyle(raiz).getPropertyValue('--bg').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && color) meta.setAttribute('content', color);
}
