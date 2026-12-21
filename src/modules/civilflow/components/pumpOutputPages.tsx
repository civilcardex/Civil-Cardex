/** Páginas 3-6 de Diseño de Grupo de Presión (Bomba AR): bomba sumergible trituradora y
 *  cámara de bombeo. Reciben el mismo PumpPageCtx del ensamblador (pumpARPages.tsx).
 *  Ej: pageBomba(ctx) devuelve el JSX de "3. Parámetros de diseño bomba sumergible". */
import EditButton from './shared/EditButton.tsx';
import Tbl from './shared/Tbl';
import Card from './shared/Card.tsx';
import { COLS_IN, COLS_OUT, Eq, Fmt2, TIPS_IN, TIPS_OUT } from './pumpPageShared.tsx';
import type { PumpPageCtx } from './pumpARPages.tsx';

/** Páginas 3-4 «Bomba sumergible»: parámetros (NPSH (Net Positive Suction Head, carga neta
 *  positiva de succión), tipo) + la especificación comercial (potencia hidráulica/eje/comercial
 *  y la HP comercial siguiente). */
export const pageBomba = (p: PumpPageCtx) => {
  const { sinBombas, sel, c, selCode, edit, setEdit, cellInp, sinBombasNote } = p;
  return (
    <div className="flex-col-12-w">
      {!sinBombas && sel && c && (
        <>
          <Card
            className="ar-half"
            iconImg="/iconos_civilflow/diseno_redes/equipos/bomba_sumergible_trituradora.webp"
            iconClassName="card-icon-22"
            title={`3.Parámetros de diseño bomba sumergible — ${selCode}`}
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
                [
                  'NPSH disponible',
                  'NPSH',
                  cellInp(selCode, 'npsh', 'NPSH disponible'),
                  'm',
                  Eq(sel.inp.npsh, 3.28084, 'ft'),
                  'Bomba sumergible: no requiere cebado',
                ],
                ['Tipo de bomba', '—', 'Sumergible trituradora', '—', '—', 'NTC 1500'],
              ]}
            />
          </Card>
          <Card
            className="ar-half"
            iconImg="/iconos_civilflow/diseno_redes/equipos/especificacion_camara_trituradora.webp"
            iconClassName="card-icon-22"
            title={`4.Especificación — Bomba sumergible trituradora — ${selCode}`}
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
                ['Caudal nominal', 'Q b', Fmt2(c.Qb), 'lps', Eq(c.Qb, 15.8503, 'GPM'), '—'],
                ['Altura manométrica', 'H m', Fmt2(c.Hm), 'm.c.a.', Eq(c.Hm, 1.42233, 'psi'), '—'],
                [
                  'Potencia hidráulica',
                  'P hid',
                  Fmt2(c.Ph),
                  'W',
                  Eq(c.Ph, 0.00134102, 'HP'),
                  'P = ρ·g·Q·H',
                ],
                [
                  'Potencia de eje',
                  'P eje',
                  Fmt2(c.Peje),
                  'W',
                  Eq(c.Peje, 0.00134102, 'HP'),
                  'P eje = P hid / η bomba',
                ],
                ['Potencia comercial', 'P com', Fmt2(c.Pcom), 'W', '—', 'P eje × f servicio'],
                ['Potencia motor', 'P', Fmt2(c.php, 'HP'), 'HP', '—', 'P com / 745.7'],
                [
                  'Selección comercial',
                  '—',
                  <span className="ar-mono-700">{c.Sel}</span>,
                  '—',
                  '—',
                  'HP comercial siguiente',
                ],
              ]}
            />
          </Card>
        </>
      )}
      {sinBombasNote}
    </div>
  );
};

/** Páginas 5-6 «Cámara de bombeo (pozo húmedo)»: ciclo/tirantes/ancho/largo editables + el
 *  volumen útil y geométrico con su chequeo V geo ≥ V útil. */
export const pageCamara = (p: PumpPageCtx) => {
  const { sinBombas, sel, c, selCode, edit, setEdit, cellInp, sinBombasNote } = p;
  return (
    <div className="flex-col-12-w">
      {/* sel entra al guard (antes lo estrechaba el aliased `c = sel?.c` del padre): sin
          bomba seleccionada no hay c, así que el render es idéntico. */}
      {!sinBombas && sel && c && (
        <>
          <Card
            className="ar-half"
            iconImg="/iconos_civilflow/diseno_redes/equipos/camara_bombeo.webp"
            iconClassName="card-icon-22"
            title={`5.Parámetros de diseño cámara de bombeo — ${selCode}`}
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
                [
                  'Tiempo de ciclo',
                  't cic',
                  cellInp(selCode, 'tCic', 'Tiempo ciclo'),
                  'min',
                  '—',
                  'Mínimo 5 min entre arranques',
                ],
                [
                  'Tirante mínimo',
                  'h min',
                  cellInp(selCode, 'hMin', 'Tirante mínimo'),
                  'm',
                  Eq(sel.inp.hMin, 3.28084, 'ft'),
                  'Evita cavitación',
                ],
                [
                  'Tirante máximo',
                  'h max',
                  cellInp(selCode, 'hMax', 'Tirante máximo'),
                  'm',
                  Eq(sel.inp.hMax, 3.28084, 'ft'),
                  'Nivel de activación del flotador',
                ],
                [
                  'Ancho de cámara',
                  'b cam',
                  cellInp(selCode, 'bCam', 'Ancho cámara'),
                  'm',
                  Eq(sel.inp.bCam, 3.28084, 'ft'),
                  '—',
                ],
                [
                  'Largo de cámara',
                  'l cam',
                  cellInp(selCode, 'lCam', 'Largo cámara'),
                  'm',
                  Eq(sel.inp.lCam, 3.28084, 'ft'),
                  '—',
                ],
              ]}
            />
          </Card>
          <Card
            className="ar-half"
            iconImg="/iconos_civilflow/diseno_redes/equipos/especificacion_camara_bombeo.webp"
            iconClassName="card-icon-22"
            title={`6.Especificación — Cámara de bombeo — ${selCode}`}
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
                  'Volumen útil',
                  'V cam',
                  Fmt2(c.Vcam),
                  'lts',
                  Eq(c.Vcam, 0.001, 'm³'),
                  'V = Qb(lps) × t(min) × 60',
                ],
                [
                  'Volumen geométrico',
                  'V geo',
                  Fmt2(c.Vgeo),
                  'lts',
                  Eq(c.Vgeo, 0.001, 'm³'),
                  'b × l × (h max − h min)',
                ],
                [
                  'Chequeo',
                  '—',
                  <span className={c.Vchk === 'O.K.' ? 'ar-ok-13' : 'ar-err-13'}>{c.Vchk}</span>,
                  '—',
                  '—',
                  'V geom ≥ V útil',
                ],
              ]}
            />
            <div className="ar-note">
              Material: concreto impermeabilizado o polietileno PEAD. Accesorios obligatorios:
              rejilla aguas arriba + ventilación Ø2" + alarma de nivel alto.
            </div>
          </Card>
        </>
      )}
      {sinBombasNote}
    </div>
  );
};
