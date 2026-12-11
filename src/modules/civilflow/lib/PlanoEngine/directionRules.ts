// Restricción de dirección 'baja' (orig. usuario pt. 9): el ÚLTIMO nivel inferior del proyecto
// (el de mayor npt — no tiene otro piso debajo) no puede tener un bajante con direccion 'baja',
// porque el flujo no tiene a dónde continuar. Validación de MODELO: se aplica en creación,
// menú, panel, asociación, copia y carga — no solo en la UI.

/** ¿Puede este bajante marcar "baja"? Solo si hay un piso MÁS ABAJO (npt (nivel de piso
 *  topográfico) menor que el suyo); en el sótano más profundo no, porque el agua no tendría a
 *  dónde seguir. */
export function direccionBajaPermitida(
  engine: {
    nptLevels?: Array<{ npt?: number }> | unknown[];
    nivelActual?: { npt?: number } | null;
  },
  baj: { nptBase?: number | string | null } | null | undefined,
): boolean {
  const npts = ((engine.nptLevels || []) as Array<{ npt?: number }>)
    .map((l) => Number(l.npt))
    .filter((n) => Number.isFinite(n));
  if (npts.length === 0) return true;
  const minNpt = Math.min(...npts);
  const nptBaj = Number(baj?.nptBase ?? engine.nivelActual?.npt ?? NaN);
  if (!Number.isFinite(nptBaj)) return true;
  return nptBaj > minNpt + 0.001;
}

/** Si alguien puso "baja" donde no hay piso debajo, lo baja a "continua" (así el dibujo nunca
 *  promete un flujo imposible). */
export function direccionSegura(
  engine: {
    nptLevels?: Array<{ npt?: number }> | unknown[];
    nivelActual?: { npt?: number } | null;
  },
  baj: { nptBase?: number | string | null } | null | undefined,
  direccion: string | null | undefined,
): string | undefined {
  if (direccion === 'baja' && !direccionBajaPermitida(engine, baj)) return 'continua';
  return direccion || undefined;
}

/** Montante RCI (Red Contra Incendio): su dirección de flujo es SIEMPRE 'sube' (ped.
 *  usuario): nace así, la asociación entre pisos no la voltea y el usuario no la edita. */
export function esMontanteRci(b: { tipo?: string; net?: string } | null | undefined): boolean {
  return b?.tipo === 'montante' && b?.net === 'rci';
}

/** Sanea unos `fields` destinados a un montante RCI: la `direccion` (y la de cada fantasma
 *  en ghostData) queda 'sube'. Devuelve un objeto nuevo solo si hubo que corregirlo. */
export function forzarSubeMontanteRci(
  fields: Record<string, unknown>,
  b: { tipo?: string; net?: string } | null | undefined,
): Record<string, unknown> {
  if (!esMontanteRci(b)) return fields;
  let out = fields;
  if (fields.direccion !== undefined && fields.direccion !== 'sube')
    out = { ...out, direccion: 'sube' };
  const gd0 = fields.ghostData;
  if (gd0 && typeof gd0 === 'object') {
    const gd = gd0 as Record<string, Record<string, unknown>>;
    let cambio = false;
    const ngd: Record<string, Record<string, unknown>> = {};
    for (const [lvl, cd] of Object.entries(gd)) {
      if (cd && typeof cd === 'object' && cd.direccion !== undefined && cd.direccion !== 'sube') {
        ngd[lvl] = { ...cd, direccion: 'sube' };
        cambio = true;
      } else ngd[lvl] = cd;
    }
    if (cambio) out = { ...out, ghostData: ngd };
  }
  return out;
}
