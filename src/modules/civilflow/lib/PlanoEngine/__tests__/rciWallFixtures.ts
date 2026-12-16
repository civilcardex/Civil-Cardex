// Datos de entrada de las suites de muros: solo guías (muros o no) para cada prueba.
// Cada llamada crea la guía y sus pts nuevos — nada compartido entre casos, aunque una
// misma prueba reutilice su motor en varias comprobaciones, como hacía el archivo original.

type GuiaMuro = { id: string; net: string; esMuro: true; pts: number[][] };
type GuiaSinMuro = { id: string; net: string; pts: number[][] };

/** Muro vertical rci (Red Contra Incendio) en x fija. Ej: muroVertical('GL-V', 600, 0, 500) = muro x=600, de y 0 a 500. */
export function muroVertical(id: string, x: number, yDesde: number, yHasta: number): GuiaMuro {
  return {
    id,
    net: 'rci',
    esMuro: true,
    pts: [
      [x, yDesde],
      [x, yHasta],
    ],
  };
}

/** Muro horizontal rci (Red Contra Incendio) en y fija. Ej: muroHorizontal('GL1', 0, 0, 400) = muro y=0, de x 0 a 400. */
export function muroHorizontal(id: string, y: number, xDesde: number, xHasta: number): GuiaMuro {
  return {
    id,
    net: 'rci',
    esMuro: true,
    pts: [
      [xDesde, y],
      [xHasta, y],
    ],
  };
}

/** Muro en L rci (Red Contra Incendio): tramo superior y tramo vertical derecho. Ej: muroEnL('GL-L') = (0,0)→(620,0)→(620,500). */
export function muroEnL(id = 'GL-L'): GuiaMuro {
  return {
    id,
    net: 'rci',
    esMuro: true,
    pts: [
      [0, 0],
      [620, 0],
      [620, 500],
    ],
  };
}

/** Muro del salón grande rci (Red Contra Incendio): caja de una sola guía. Ej: muroSalonGrande('GL1') = (0,0)→(1000,0)→(1000,600)→(0,600). */
export function muroSalonGrande(id = 'GL1'): GuiaMuro {
  return {
    id,
    net: 'rci',
    esMuro: true,
    pts: [
      [0, 0],
      [1000, 0],
      [1000, 600],
      [0, 600],
    ],
  };
}

/** Guía horizontal sin esMuro: no cuenta como muro. Ej: guiaSinMuroHorizontal('GL1', 0, 0, 400) = guía y=0, de x 0 a 400, ignorada por el chequeo. */
export function guiaSinMuroHorizontal(
  id: string,
  y: number,
  xDesde: number,
  xHasta: number,
): GuiaSinMuro {
  return {
    id,
    net: 'rci',
    pts: [
      [xDesde, y],
      [xHasta, y],
    ],
  };
}
