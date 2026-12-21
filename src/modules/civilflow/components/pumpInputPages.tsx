/** Páginas 1-2 de Diseño de Grupo de Presión (Bomba AR): datos de entrada y cálculo de
 *  pérdidas de carga. Reciben el mismo PumpPageCtx del ensamblador (pumpARPages.tsx).
 *  Ej: pageEntrada(ctx) devuelve el JSX de "1. Datos de entrada". */
import EditButton from './shared/EditButton.tsx';
import Tbl from './shared/Tbl';
import Card from './shared/Card.tsx';
import { cHazenDe } from './pumpARCalcs';
import { COLS_IN, COLS_OUT, Eq, Fmt, Fmt2, TIPS_IN, TIPS_OUT } from './pumpPageShared.tsx';
import type { PumpPageCtx } from './pumpARPages.tsx';

/** Página 1 «Datos de entrada»: la tabla vertical de la bomba elegida (salidas simultáneas,
 *  Q (Caudal), altura, impulsión...) con sus celdas editables bajo EDITAR.
 *  Ej: cambiar Hz a 4.5 re-calcula Hm y la potencia comercial al instante. */
export const pageEntrada = (p: PumpPageCtx) => {
  const {
    filtroBombas,
    sinBombas,
    sel,
    c,
    selCode,
    edit,
    setEdit,
    cellInp,
    cellSel,
    sinBombasNote,
  } = p;
  return (
    <div className="flex-col-12-w">
      {filtroBombas}
      {!sinBombas && sel && c && (
        <Card
          className="ar-half"
          iconImg="/iconos_civilflow/diseno_redes/general/datos_de_entrada.webp"
          iconClassName="card-icon-22"
          title={`1. Datos de entrada — ${selCode}`}
          headerRight={<EditButton edit={edit} setEdit={setEdit} />}
        >
          <Tbl
            tdlClassName="tbl-tdl-r"
            thClassName="tbl-th-ar"
            tdClassName="tbl-td-ar"
            cols={COLS_IN}
            tips={TIPS_IN}
            colClasses={[
              'tbl-edge-l',
              undefined,
              undefined,
              undefined,
              'tbl-note-col',
              'tbl-edge-r',
            ]}
            rows={[
              ['Sal sim', '—', '—', 'Método Hunter (NTC 1500)'],
              [
                'Unidades de descarga acumuladas en sótano',
                'UD tot',
                Fmt2(sel.uds),
                'UD',
                '—',
                'Aparatos conectados a la bomba (trazos del diseño)',
              ],
              [
                'Caudal de diseño',
                'Q dis',
                Fmt2(c.Qd),
                'lps',
                Eq(c.Qd, 15.8503, 'GPM'),
                'Q = UD × K (Hunter)',
              ],
              [
                'Caudal de bombeo (reserva 25%)',
                'Q b',
                Fmt2(c.Qb),
                'lps',
                Eq(c.Qb, 15.8503, 'GPM'),
                'Qb = 1.25 × Qd',
              ],
              [
                'Altura geométrica',
                'Hz',
                cellInp(selCode, 'hz', 'Altura geométrica'),
                'm',
                Eq(sel.inp.hz, 3.28084, 'ft'),
                'Sótano → punto de descarga',
              ],
              [
                'Longitud total tubería de impulsión',
                'L imp',
                cellInp(selCode, 'lImp', 'Longitud impulsión'),
                'm',
                Eq(sel.inp.lImp, 3.28084, 'ft'),
                '—',
              ],
              [
                'Diámetro tubería de impulsión',
                'D imp',
                cellInp(selCode, 'dImp', 'Diámetro impulsión'),
                'pulg',
                Eq(sel.inp.dImp, 25.4, 'mm'),
                'Mínimo 2" (NTC 1500)',
              ],
              ['Tipo de tubería', '—', cellSel(selCode, 'Tipo de tubería'), '—', '—', 'Catálogo'],
              [
                'Coeficiente Hazen-Williams',
                'C HW',
                Fmt2(cHazenDe(sel.inp.tipoTuberia)),
                '—',
                '—',
                'Catálogo Maestro — no editable',
              ],
              [
                'Presión mínima en descarga',
                'P desc',
                cellInp(selCode, 'pDesc', 'Presión mínima descarga'),
                'm.c.a.',
                Eq(sel.inp.pDesc, 1.42233, 'psi'),
                '—',
              ],
              [
                'Eficiencia de bomba',
                'eta b',
                cellInp(selCode, 'etaB', 'Eficiencia bomba', 90),
                '%',
                '—',
                'Sumergible trituradora típica: 60–70%',
              ],
              [
                'Factor de servicio del motor',
                'f srv',
                cellInp(selCode, 'fSrv', 'Factor de servicio', 90),
                '—',
                '—',
                'NEMA MG-1: reserva 25% sobre P calculada',
              ],
            ]}
          />
        </Card>
      )}
      {sinBombasNote}
    </div>
  );
};

/** Página 2 «Cálculo de pérdidas de carga»: velocidad en impulsión, Hf (Hazen-Williams),
 *  accesorios (25 % de Hf) y el chequeo 0.6 ≤ V ≤ 3.5 m/s. Solo lectura — sale de calcular. */
export const pagePerdidas = (p: PumpPageCtx) => {
  const { sinBombas, c, selCode, sinBombasNote } = p;
  return (
    <div className="flex-col-12-w">
      {!sinBombas && c && (
        <Card
          className="ar-half"
          iconImg="/iconos_civilflow/diseno_redes/equipos/perdidas_de_carga.webp"
          iconClassName="card-icon-22"
          title={`2.Cálculo de pérdidas de carga — ${selCode}`}
        >
          <Tbl
            tdlClassName="tbl-tdl-r"
            thClassName="tbl-th-ar"
            tdClassName="tbl-td-ar"
            cols={COLS_OUT}
            tips={TIPS_OUT}
            colClasses={[
              'tbl-edge-l',
              undefined,
              undefined,
              undefined,
              'tbl-note-col',
              'tbl-edge-r',
            ]}
            rows={[
              [
                'Velocidad en tubería de impulsión',
                'V imp',
                Fmt(c.Vi),
                'm/s',
                '—',
                '0.6 < V < 3.5 m/s (residuales)',
              ],
              [
                'Pérdida por fricción',
                'Hf',
                Fmt(c.Hf),
                'm.c.a.',
                '—',
                'Hazen-Williams: 10.67·L·Q^1.852 / (C^1.852·D^4.87)',
              ],
              ['Pérdida en accesorios', 'H ac', Fmt(c.Hac), 'm.c.a.', '—', '25% de Hf'],
              ['Pérdida total por fricción', 'H fri', Fmt(c.Hfri), 'm.c.a.', '—', 'Hf + H ac'],
              [
                'Altura estática total',
                'H est',
                Fmt(c.Hest),
                'm.c.a.',
                Eq(c.Hest, 1.42233, 'psi'),
                'Hz + P desc',
              ],
              [
                'Altura manométrica total',
                'H m',
                Fmt(c.Hm),
                'm.c.a.',
                Eq(c.Hm, 1.42233, 'psi'),
                'H fri + H est',
              ],
              [
                'Chequeo velocidad',
                'V chk',
                <span className={c.Vch === 'O.K.' ? 'ar-ok-13' : 'ar-err-13'}>{c.Vch}</span>,
                '—',
                '—',
                'O.K. si 0.6 ≤ V ≤ 3.5 m/s',
              ],
            ]}
          />
        </Card>
      )}
      {sinBombasNote}
    </div>
  );
};
