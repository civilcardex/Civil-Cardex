/** Evaluación de descarga del Informe: decide si la memoria final se habilita (allOk) y qué
 *  etiqueta/color muestra la insignia de Descargas. Ej: una red inactiva no bloquea la descarga,
 *  pero una red activa sin elementos calculados sí. */
import type { GateNormativo } from '../../lib/normative/reportGate.ts';

/** Datos ya calculados por red que alimentan el candado de descarga (allOk). */
export interface ElegibilidadInforme {
  hasCheckedNet: boolean;
  hasSan: boolean;
  conDatosSan: readonly unknown[];
  fallosSanLabs: readonly unknown[];
  hasLl: boolean;
  conDatosLl: readonly unknown[];
  bajantesLl: readonly unknown[];
  canalesLl: readonly unknown[] | null | undefined;
  fallosLl: readonly unknown[];
  fallosBajLl: readonly unknown[];
  fallosCanalLl: readonly unknown[];
  canalSinVerificarHay: boolean;
  bajSinVerificarHay: boolean;
  hasAf: boolean;
  okAF: boolean;
  acometidaOk: boolean;
  hasAc: boolean;
  okAC: boolean;
  hasGas: boolean;
  fallosGas: readonly unknown[];
  hasEp: boolean;
  alertasEp: readonly unknown[] | null;
  hasBom: boolean;
  alertasBomba: readonly unknown[] | null;
  avisoRci: string | null;
  hasRci: boolean;
  rciInf: { fallos: readonly unknown[] } | null;
  normGateOk: boolean;
}

/** Candado ÚNICO de descarga (allOk): derivado de los mismos labs que alimentan el resumen
 *  (auditoría F-4). Ej: con san activa y 0 filas con dato → false; sin redes activas → false. */
export function evaluarElegibilidadDescarga(e: ElegibilidadInforme): boolean {
  // Gate ÚNICO: derivado de los mismos labs que alimentan el resumen (auditoría F-4).
  // Sin verificar (materiales sin elegir): la tabla no chequea, pero no es OK. Los chips se
  // calculan UNA vez — son insumo del gate Y de la lista del resumen (antes vivían 2 veces).
  // Sin calcular ≠ OK: una red activa sin elementos calculados bloquea la descarga igual que
  // un fallo (mismos umbrales que producen '◌ Sin calcular' en las filas del resumen).
  return (
    e.hasCheckedNet &&
    (!e.hasSan || e.conDatosSan.length > 0) &&
    e.fallosSanLabs.length === 0 &&
    // Términos de lluvias TODOS bajo hasLl: bajantesLl/canalesLl vienen del espejo del
    // RainwaterContext (persiste en localStorage aunque el proyecto no tenga la red activa)
    // — sin el gate, datos stale de otra red bloqueaban la descarga con todas las filas
    // visibles en verde (reporte: "redes ok pero no deja descargar").
    (!e.hasLl || e.conDatosLl.length + e.bajantesLl.length + (e.canalesLl?.length ?? 0) > 0) &&
    (!e.hasLl || e.fallosLl.length === 0) &&
    (!e.hasLl || e.fallosBajLl.length === 0) &&
    (!e.hasLl || e.fallosCanalLl.length === 0) &&
    (!e.hasLl || !e.canalSinVerificarHay) &&
    (!e.hasLl || !e.bajSinVerificarHay) &&
    (!e.hasAf || e.okAF) &&
    e.acometidaOk &&
    (!e.hasAc || e.okAC) &&
    (!e.hasGas || e.fallosGas.length === 0) &&
    (!e.hasEp || (e.alertasEp ?? []).length === 0) &&
    (!e.hasBom || e.alertasBomba === null || e.alertasBomba.length === 0) &&
    // RCI: sin datos guardados no bloquea (paralelo a gas con 0 filas); con datos, alguna
    // verificación NO CUMPLE sí bloquea la descarga.
    !e.avisoRci &&
    (!e.hasRci || e.rciInf === null || e.rciInf.fallos.length === 0) &&
    e.normGateOk
  );
}

/** Resultado de la insignia de Descargas: texto visible y color CSS del borde/fondo. */
export interface EstadoDescarga {
  estadoLabel: string;
  estadoColor: string;
}

/** Estado de la insignia de Descargas: '—' sin redes, etiqueta del gate normativo si bloquea,
 *  '◌ Descarga disponible; revisar cobertura local' con sin cobertura, '✓ Listo para descargar'
 *  o '✗ Revisar redes con errores'. Ej: allOk=true con sinCobertura=[] → '✓ Listo para descargar'. */
export function estadoDescarga(args: {
  hasCheckedNet: boolean;
  normGate: Pick<GateNormativo, 'ok' | 'label' | 'color' | 'sinCobertura'>;
  allOk: boolean;
}): EstadoDescarga {
  const { hasCheckedNet, normGate, allOk } = args;
  const estadoLabel = !hasCheckedNet
    ? '—'
    : !normGate.ok
      ? normGate.label
      : allOk
        ? normGate.sinCobertura.length
          ? '◌ Descarga disponible; revisar cobertura local'
          : '✓ Listo para descargar'
        : '✗ Revisar redes con errores';
  const estadoColor = !hasCheckedNet
    ? 'var(--txt3)'
    : !normGate.ok
      ? normGate.color
      : allOk
        ? normGate.sinCobertura.length
          ? 'var(--warn)'
          : 'var(--ok)'
        : 'var(--err)';
  return { estadoLabel, estadoColor };
}
