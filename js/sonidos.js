// Los sonidos del metrónomo: samples grabados por Rodolfo (garcíagarcía).
//
// Cada sonido tiene tres golpes, uno por nivel: el acento (fuerte), el tiempo normal (suave) y la subdivisión (sub).
// Los archivos viven en audio/sonidos/<id>-<nivel>.wav y los prepara herramientas/preparar_sonidos.py a partir de
// los originales de sonidos-originales/. Se descargan solo cuando se elige el sonido (o se escucha su muestra),
// y se guardan ya decodificados para que tocarlos no cueste nada.

// El orden de esta lista es el orden del carrusel.
export const SONIDOS = {
  clave: { nombre: 'Clave', familia: 'Madera' },
  jamblock: { nombre: 'Jam block', familia: 'Madera' },
  castanuelas: { nombre: 'Castañuelas', familia: 'Madera' },
  cucharas: { nombre: 'Cucharas de madera', familia: 'Madera' },
  bongo: { nombre: 'Bongo', familia: 'Parche' },
  technotom1: { nombre: 'Techno Tom 1', familia: 'Parche' },
  technotom2: { nombre: 'Techno Tom 2', familia: 'Parche' },
  olla: { nombre: 'Olla', familia: 'Metal' },
  hihat1: { nombre: 'Hi-hat 1', familia: 'Platillo' },
  hihat2: { nombre: 'Hi-hat 2', familia: 'Platillo' },
  hihat3: { nombre: 'Hi-hat 3', familia: 'Platillo' },
  videojuego1: { nombre: 'Hi-hat videojuego 1', familia: 'Digital' },
  videojuego2: { nombre: 'Hi-hat videojuego 2', familia: 'Digital' },
};
export const IDS_SONIDOS = Object.keys(SONIDOS);
export const FAMILIAS = [...new Set(Object.values(SONIDOS).map((s) => s.familia))];
export const SONIDO_INICIAL = 'clave';

// Sonidos de versiones anteriores de la app → el más parecido de los nuevos.
const EQUIVALENTES = { madera: 'jamblock', clave: 'clave', hihat: 'hihat1' };
export function sonidoValido(id) {
  if (SONIDOS[id]) return id;
  return EQUIVALENTES[id] ?? SONIDO_INICIAL;
}

// Volumen de cada nivel. Los golpes fuerte y suave ya traen su diferencia natural de las grabaciones;
// la subdivisión se baja ~8 dB para que el pulso principal no se pierda entre tantos golpes.
export const NIVELES = { fuerte: 1, suave: 1, sub: 0.4 };
const NOMBRES_NIVEL = Object.keys(NIVELES);

// Por cada contexto de audio: id → promesa de carga, y luego { fuerte, suave, sub } ya decodificados.
const cargados = new WeakMap();

function delContexto(ctx) {
  if (!cargados.has(ctx)) cargados.set(ctx, new Map());
  return cargados.get(ctx);
}

export async function cargarSonido(ctx, id) {
  id = sonidoValido(id);
  const mapa = delContexto(ctx);
  const previo = mapa.get(id);
  if (previo) return previo;
  const promesa = (async () => {
    const golpes = {};
    await Promise.all(NOMBRES_NIVEL.map(async (nivel) => {
      const respuesta = await fetch(new URL(`../audio/sonidos/${id}-${nivel}.wav`, import.meta.url));
      if (!respuesta.ok) throw new Error(`No se encontró ${id}-${nivel}.wav`);
      golpes[nivel] = await ctx.decodeAudioData(await respuesta.arrayBuffer());
    }));
    return golpes;
  })();
  mapa.set(id, promesa);
  try {
    const golpes = await promesa;
    mapa.set(id, golpes);
    return golpes;
  } catch (error) {
    mapa.delete(id);          // si falló la descarga, se podrá reintentar
    throw error;
  }
}

// ¿Ya está listo para sonar (sin esperar)?
export function sonidoListo(ctx, id) {
  const g = cargados.get(ctx)?.get(sonidoValido(id));
  return Boolean(g) && !(g instanceof Promise);
}

// Programa un golpe en el instante `t` del reloj de audio. Si el sonido aún no termina de cargar, ese golpe
// queda en silencio (y se pide la carga, por si nadie la había pedido).
export function sonar(id, ctx, destino, t, nivel = 'fuerte') {
  const golpes = cargados.get(ctx)?.get(sonidoValido(id));
  if (!golpes || golpes instanceof Promise) {
    if (!golpes) cargarSonido(ctx, id).catch((e) => console.error('No se pudo cargar el sonido', e));
    return;
  }
  const g = ctx.createGain();
  g.gain.value = NIVELES[nivel] ?? 1;
  g.connect(destino);
  const fuente = ctx.createBufferSource();
  fuente.buffer = golpes[nivel] ?? golpes.suave;
  fuente.connect(g);
  fuente.start(t);
}
