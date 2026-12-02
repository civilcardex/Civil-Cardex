/** Puerta de emisión del informe: mientras haya requisitos aplicables sin resolver, la memoria
 *  final no se habilita. El borrador sigue calculándose con avisos visibles. */
import { normalizarPais } from '../../constants/jurisdiction.ts';
import { evaluarRegla, type ChequeoNormativo } from './evaluate.ts';
import { reglasPorPaisRed, type RedNormativa } from './rules.ts';

const REDES: RedNormativa[] = ['af', 'ac', 'san', 'll', 'gas', 'rci', 'ep', 'bom'];

/** Chequeos del alcance declarado. Sin entradas de proyecto, las reglas locales quedan
 *  PENDIENTE: nunca se inventa un cumplimiento con la sola cita normativa. */
export function checksDelProyecto(
  pais: string | null | undefined,
  redes: string[],
): ChequeoNormativo[] {
  const j = normalizarPais(pais);
  if (j.pendiente || !j.codigo) {
    return [
      {
        reglaId: 'PAIS-PENDIENTE',
        estado: 'PENDIENTE',
        valor: null,
        limite: null,
        unidad: '',
        cita: 'País pendiente',
        url: '',
        tabla: 'Resumen · Comprobación general',
        ubicacion: 'identificación del proyecto',
        faltan: [`país del proyecto (dato original: ${j.original || 'vacío'})`],
        nota: j.motivo,
      },
    ];
  }
  return REDES.filter((r) => redes.includes(r)).flatMap((red) =>
    reglasPorPaisRed(j.codigo, red).map((regla) => evaluarRegla(regla)),
  );
}

export interface GateNormativo {
  ok: boolean;
  label: string;
  color: string;
  pendientes: string[];
  revisiones: string[];
  incumplimientos: string[];
  referenciales: string[];
  criterios: string[];
}

/** Prioridad del resumen: incumplimiento > revisión requerida > pendiente > sin calcular.
 *  Una referencia internacional jamás cierra el gate, aunque todas las cifras concuerden. */
export function gateNormativo(checks: ChequeoNormativo[]): GateNormativo {
  const pendientes = checks.filter((c) => c.estado === 'PENDIENTE').map((c) => c.reglaId);
  const revisiones = checks.filter((c) => c.estado === 'REVISION').map((c) => c.reglaId);
  const incumplimientos = checks.filter((c) => c.estado === 'NO CUMPLE').map((c) => c.reglaId);
  const referenciales = checks.filter((c) => c.estado === 'REFERENCIAL').map((c) => c.reglaId);
  const sinCalcular = checks.filter((c) => c.estado === 'SIN CALCULAR').map((c) => c.reglaId);
  const criterios = checks.filter((c) => c.estado === 'CRITERIO').map((c) => c.reglaId);
  const ok =
    pendientes.length === 0 &&
    revisiones.length === 0 &&
    incumplimientos.length === 0 &&
    sinCalcular.length === 0 &&
    referenciales.length === 0 &&
    criterios.length === 0;
  const label = incumplimientos.length
    ? '✗ Revisar requisitos incumplidos'
    : revisiones.length
      ? '◌ Revisión manual requerida'
      : pendientes.length || sinCalcular.length
        ? '◌ Requisitos pendientes'
        : referenciales.length || criterios.length
          ? '◌ Resultados referenciales / supuestos'
          : '✓ Listo para descargar';
  return {
    ok,
    label,
    color: ok ? 'var(--ok)' : incumplimientos.length ? 'var(--err)' : 'var(--warn)',
    pendientes,
    revisiones,
    incumplimientos,
    referenciales,
    criterios,
  };
}
