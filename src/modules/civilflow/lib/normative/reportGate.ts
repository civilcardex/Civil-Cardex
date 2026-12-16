/** Puerta de emisión del informe: mientras haya requisitos aplicables sin resolver, la memoria
 *  final no se habilita. El borrador sigue calculándose con avisos visibles. */
import { normalizarPais } from '../../constants/jurisdiction.ts';
import { evaluarRegla, type ChequeoNormativo, type EntradaRegla } from './evaluate.ts';
import { reglasPorPaisRed, type RedNormativa } from './rules.ts';

const REDES: RedNormativa[] = ['af', 'ac', 'san', 'll', 'gas', 'rci', 'ep', 'bom'];

/** Chequeos del alcance declarado. Sin entradas de proyecto, las reglas locales quedan
 *  PENDIENTE: nunca se inventa un cumplimiento con la sola cita normativa. */
export function checksDelProyecto(
  pais: string | null | undefined,
  redes: string[],
  entradas: Record<string, EntradaRegla[]> = {},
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
  return REDES.filter((r) => redes.includes(r)).flatMap((red) => {
    const reglas = reglasPorPaisRed(j.codigo, red);
    if (reglas.length === 0)
      return [
        {
          reglaId: `${j.codigo}-${red.toUpperCase()}-SIN-COBERTURA`,
          estado: 'SIN COBERTURA' as const,
          valor: null,
          limite: null,
          unidad: '',
          cita: 'Sin requisito local parametrizado',
          url: '',
          tabla: `Diseño de redes · ${red}`,
          ubicacion: 'revisión normativa del proyecto',
          faltan: ['revisar la norma local aplicable'],
        },
      ];
    return reglas.flatMap((regla) => {
      const valores = entradas[regla.id];
      return valores?.length
        ? valores.map((entrada) => evaluarRegla(regla, entrada))
        : [evaluarRegla(regla)];
    });
  });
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
  sinCobertura: string[];
}

/** Prioridad del resumen: incumplimiento > revisión requerida > pendiente > sin calcular.
 *  Bloquean lo que exige acción del usuario (incumplir, revisar, completar datos). Un
 *  CRITERIO de diseño o una REFERENCIA técnica son supuestos documentados: se informan y
 *  viajan a la memoria, pero no bloquean una descarga que no tiene nada pendiente. */
export function gateNormativo(checks: ChequeoNormativo[]): GateNormativo {
  const pendientes = checks.filter((c) => c.estado === 'PENDIENTE').map((c) => c.reglaId);
  const revisiones = checks.filter((c) => c.estado === 'REVISION').map((c) => c.reglaId);
  const incumplimientos = checks.filter((c) => c.estado === 'NO CUMPLE').map((c) => c.reglaId);
  const referenciales = checks.filter((c) => c.estado === 'REFERENCIAL').map((c) => c.reglaId);
  const sinCalcular = checks.filter((c) => c.estado === 'SIN CALCULAR').map((c) => c.reglaId);
  const criterios = checks.filter((c) => c.estado === 'CRITERIO').map((c) => c.reglaId);
  const sinCobertura = checks.filter((c) => c.estado === 'SIN COBERTURA').map((c) => c.reglaId);
  const ok =
    checks.length > 0 &&
    pendientes.length === 0 &&
    revisiones.length === 0 &&
    incumplimientos.length === 0 &&
    sinCalcular.length === 0;
  const label = incumplimientos.length
    ? '✗ Revisar requisitos incumplidos'
    : revisiones.length
      ? '◌ Revisión manual requerida'
      : pendientes.length || sinCalcular.length
        ? '◌ Requisitos pendientes'
        : referenciales.length || criterios.length
          ? '✓ Listo · con criterios y referencias documentados'
          : sinCobertura.length
            ? '✓ Listo · sin cobertura local en alguna red'
            : checks.length === 0
              ? '◌ Sin redes para comprobar'
              : '✓ Listo para descargar';
  return {
    ok,
    label,
    color: sinCobertura.length
      ? 'var(--warn)'
      : ok
        ? 'var(--ok)'
        : incumplimientos.length
          ? 'var(--err)'
          : 'var(--warn)',
    pendientes,
    revisiones,
    incumplimientos,
    referenciales,
    criterios,
    sinCobertura,
  };
}
