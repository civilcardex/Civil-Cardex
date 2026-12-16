/** Criterios de diseño de la pestaña Normativa: tabla SOLO LECTURA generada desde el perfil del
 *  país del proyecto (nunca desde una lista editable). Ej: proyecto en Perú → RNE IS.010 con
 *  10 m.c.a. (metros de columna de agua) en red y 2 en aparato; Ecuador → NEC-11. Los valores
 *  son los mismos que usan los chequeos, así la ficha no puede divergir del cálculo. */
import { FILTROS_NORM } from '../../constants';
import {
  etiquetaClase,
  type ClaseNorma,
  type PerfNormas,
} from '../../constants/countryStandards.ts';
import type { NormaRciPais } from '../../constants/rciCountryStandards.ts';
import { RegTable } from './shared.tsx';

/** Red a la que pertenece un criterio (AF/AC, sanitaria, lluvias, gas o RCI). */
type RedCriterio = 'af' | 'san' | 'll' | 'gas' | 'rci';

/** Fila de criterio del país: parámetro, valor, unidad, norma, fuente verificable y la clase
 *  que declara si ese valor es norma local, referencia, supuesto o revisión manual. */
export interface CriterioPais {
  red: RedCriterio;
  param: string;
  valor: string;
  uni: string;
  norma: string;
  fuente: string;
  clase: ClaseNorma;
}

/** Decimal con coma decimal española (0.5 → «0,5»). Enteros y textos pasan tal cual. */
const dec = (v: number | string): string =>
  typeof v === 'number' ? String(v).replace('.', ',') : String(v);

/**
 * Genera los criterios de chequeo del perfil de país. La tabla es informativa: si el perfil
 * cambia (otro país del proyecto), cambia sola, sin edición ni restauración manual.
 * Ej: criteriosPais(perfilDe('Perú'), perfilRciDe('Perú')) incluye «V mínima AF/AC 0,60 m/s».
 */
export function criteriosPais(p: PerfNormas, r: NormaRciPais): CriterioPais[] {
  const fila = (
    red: RedCriterio,
    param: string,
    valor: number | string,
    uni: string,
    norma: string,
    fuente: string,
    clase: ClaseNorma,
  ): CriterioPais => ({ red, param, valor: dec(valor), uni, norma, fuente, clase });
  const sal: CriterioPais[] = [];
  const c = p.clase;

  sal.push(
    fila('af', 'Velocidad mínima AF/AC', p.af.vMin, 'm/s', p.norma.af, p.fuente.af, c.afVel),
    fila('af', 'Velocidad máxima AF/AC', p.af.vMax, 'm/s', p.norma.af, p.fuente.af, c.afVel),
    fila(
      'af',
      'Presión mínima en red',
      p.af.pMinRed,
      'm.c.a.',
      p.norma.af,
      p.fuente.af,
      c.afPresion,
    ),
    fila(
      'af',
      'Presión mínima en aparato',
      p.af.pMinAparato,
      'm.c.a.',
      p.norma.af,
      p.fuente.af,
      c.afPresion,
    ),
    fila(
      'af',
      'Presión máxima del sistema',
      p.af.pMax,
      'm.c.a.',
      p.norma.af,
      p.refPmax,
      c.afPresion,
    ),
  );
  for (const red of ['san', 'll'] as const) {
    const clase = red === 'll' ? c.ll : c.sanVel;
    sal.push(
      fila(red, 'Velocidad mínima', p.san.vMin, 'm/s', p.norma[red], p.fuente[red], clase),
      fila(red, 'Velocidad máxima', p.san.vMax, 'm/s', p.norma[red], p.fuente[red], clase),
      fila(red, 'Llenado máximo y/D', p.san.ydMax, '—', p.norma[red], p.fuente[red], clase),
      fila(
        red,
        'Fuerza tractiva mínima',
        p.san.ftMin,
        'kg/m²',
        p.norma[red],
        p.fuente[red],
        c.sanFt,
      ),
      fila(
        red,
        'Fuerza tractiva recomendada',
        p.san.ftRec,
        'kg/m²',
        p.norma[red],
        p.fuente[red],
        c.sanFt,
      ),
    );
  }
  for (const [dn, pend] of Object.entries(p.sanPendMin)) {
    sal.push(
      fila('san', `Pendiente mínima ${dn}"`, pend, '%', p.norma.san, p.fuente.san, c.sanPend),
    );
  }
  sal.push(
    fila(
      'gas',
      'Pérdida de presión acumulada',
      p.gas.dpMax,
      'mbar',
      p.norma.gas,
      p.fuente.gas,
      c.gas,
    ),
    fila('gas', 'Velocidad máxima', p.gas.vMax, 'm/s', p.norma.gas, p.fuente.gas, c.gas),
  );
  sal.push(
    fila('rci', 'Código local', r.codLocal, '—', p.norma.rci, p.fuente.rci, c.rci),
    fila(
      'rci',
      '¿Exige rociadores?',
      r.exigeRoc,
      '—',
      p.norma.rci,
      r.refRoc || p.fuente.rci,
      c.rci,
    ),
    fila('rci', '¿Existe montante?', r.exigeSP, '—', p.norma.rci, r.refSP || p.fuente.rci, c.rci),
    fila('rci', 'Adopción de NFPA 13', r.adopNac, '—', p.norma.rci, p.fuente.rci, c.rci),
    fila('rci', 'Norma eléctrica', r.normElec, '—', p.norma.rci, p.fuente.rci, c.rci),
  );
  if (r.normSis) {
    sal.push(
      fila('rci', 'Norma sísmica', r.normSis, '—', p.norma.rci, r.parLabel || p.fuente.rci, c.rci),
    );
  }
  return sal;
}

/**
 * Pinta los criterios del país en tarjetas por red (misma fila de filtros que Referencias).
 * Ej: con filtro='gas' solo muestra la tarjeta Gas con ΔP y velocidad máxima.
 */
export function CountryCriteria({
  perfil,
  rci,
  filtro,
}: {
  perfil: PerfNormas;
  rci: NormaRciPais;
  filtro: string;
}) {
  const filas = criteriosPais(perfil, rci).filter((c) => filtro === 'todos' || c.red === filtro);
  return (
    <>
      {FILTROS_NORM.filter((f) => f.k !== 'todos' && filas.some((c) => c.red === f.k)).map((f) => (
        <section key={f.k} className="card shrink-0">
          <div className="norm-pad-12-16 ch">
            <h2 className="norm-fs-14 ct-t">{f.l}</h2>
            <span className="norm-fs-12 ct-s">
              {perfil.norma[f.k as keyof PerfNormas['norma']]}
            </span>
          </div>
          <div className="card-b">
            <RegTable
              caption={`Criterios de ${f.l} del perfil de ${perfil.nombre}`}
              headers={['Parámetro', 'Valor', 'Unidad', 'Respaldo', 'Fuente']}
              rows={filas
                .filter((c) => c.red === f.k)
                .map((c) => [c.param, c.valor, c.uni, etiquetaClase(c.clase), c.fuente])}
            />
          </div>
        </section>
      ))}
      {filas.length === 0 ? (
        <div className="ib info shrink-0">
          <span>ℹ</span>
          <span>No hay criterios para esta red en el perfil de {perfil.nombre}.</span>
        </div>
      ) : null}
    </>
  );
}
