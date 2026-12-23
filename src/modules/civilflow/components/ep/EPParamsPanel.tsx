import type { ReactNode } from 'react';
import Card from '../shared/Card.tsx';
import EditButton from '../shared/EditButton.tsx';
import { EP_POT_COM_HP, EP_POT_COM_KW_IEC, type EpcDn } from './epEngine.ts';
import type { EPData } from './EPShared';
import { fmtUn, unS, type EpUn } from './epUnidades.ts';
import type { EpCalc } from './epAdapter.ts';

interface Props {
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  calc: EpCalc;
  unidad: EpUn;
  editPComercial: boolean;
  setEditPComercial: React.Dispatch<React.SetStateAction<boolean>>;
}

/** Valor de tabla unificado (estilo bloque 7): 2 decimales fijos con punto. */
const f = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '—');

function Bloque({
  title,
  icon,
  rows,
  header,
  children,
}: {
  title: string;
  icon: string;
  rows: [string, ReactNode, string][];
  header?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card
      className="ep-card-col"
      iconImg={'/iconos_civilflow/diseno_redes/equipos/' + icon + '.webp'}
      iconClassName="card-icon-22"
      title={title}
      headerRight={header}
      bodyClassName="card-b-p0"
    >
      <table className="tbl" aria-label={title} style={{ width: '100%', minWidth: 0 }}>
        <thead>
          <tr>
            <th scope="col">Concepto</th>
            <th scope="col" style={{ width: 142 }}>
              Valor
            </th>
            <th scope="col" style={{ width: 80 }}>
              Unidad
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value, unit]) => (
            <tr key={label}>
              <th
                scope="row"
                style={{
                  textAlign: 'left',
                  textTransform: 'none',
                  whiteSpace: 'normal',
                  fontWeight: 500,
                }}
              >
                {label}
              </th>
              <td className="ep-mb" style={{ width: 142, textAlign: 'center' }}>
                {value}
              </td>
              <td className="ep-dim" style={{ width: 80, whiteSpace: 'nowrap' }}>
                {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {children}
    </Card>
  );
}

export function EPDiametersBlock({ calc: r }: { calc: EpCalc }) {
  const dRow = (nombre: string, d: EpcDn): [string, ReactNode, string] => [
    nombre,
    <span className={d.invalido || d.fuera ? 'ep-err' : undefined}>
      DN {d.dn} · {d.manual ? 'Manual' : 'Auto'}
      {d.invalido ? ' · no existe' : ''}
      {d.fuera ? ' · fuera de tabla' : ''}
    </span>,
    f(d.vreal) + ' m/s',
  ];
  return (
    <Bloque
      title="Diámetros adoptados por tramo"
      icon="diametros_velocidades"
      rows={[
        dRow('Succión del colector (Qd)', r.dnSuc),
        dRow('Impulsión del colector (Qd)', r.dnImp),
        dRow('Succión por bomba (Qb)', r.dnBs),
        dRow('Impulsión por bomba (Qb)', r.dnB),
      ]}
    >
      <div className="ep-dim" style={{ padding: 6 }}>
        El diámetro ADOPTADO (interior) alimenta velocidad, pérdidas, NPSH, potencia y memoria.
        «Auto» = primera opción comercial que cumple la velocidad objetivo; «Manual» = DN elegido en
        la tabla del equipo. Diámetro interior: DN {r.dnSuc.dn} → {f(r.dnSuc.di)} mm (succión), DN{' '}
        {r.dnImp.dn} → {f(r.dnImp.di)} mm (impulsión).
      </div>
    </Bloque>
  );
}

export default function EPParamsPanel({ calc: r, unidad }: Pick<Props, 'calc' | 'unidad'>) {
  const p = (n: number) => fmtUn(n, unidad, 2),
    u = unS(unidad);
  return (
    <>
      <Bloque
        title={(r.isRed ? 4 : 5) + '. Parámetros de diseño a garantizar'}
        icon="parametros_equipo"
        rows={[
          ['Caudal de diseño', f(r.qd), 'L/s'],
          ['Presión mínima en la descarga', p(r.pdesc), u],
          ['Presión de parada máxima admisible', r.poffmax == null ? '—' : p(r.poffmax), u],
          r.isRed
            ? ['Presión mínima en la succión', p(r.pred), u]
            : ['Nivel mínimo de la cisterna (NAM)', f(r.zcis), 'm'],
          [
            'Altura neta positiva de succión disponible',
            <span className={r.npshd < 3 ? 'ep-err' : undefined}>{f(r.npshd)}</span>,
            'm',
          ],
          ['NPSH requerido por el fabricante', r.npshReq == null ? 'sin dato' : f(r.npshReq), 'm'],
          [
            'Margen de NPSH (disponible − requerido)',
            r.npshMargen == null ? (
              'pendiente'
            ) : (
              <span className={r.npshEstado === 'no-cumple' ? 'ep-err' : 'ep-ok'}>
                {f(r.npshMargen)}
              </span>
            ),
            'm',
          ],
          ['Presión máxima del sistema', p(r.pmax), u],
          ['Cota de la descarga', f(r.zbomba), 'm'],
          ['Bombas de reserva', '≥ ' + Math.max(1, r.nr), 'ud'],
        ]}
      >
        <div className="ep-dim" style={{ padding: 6 }}>
          El proveedor puede optimizar configuración, bombas, potencia, tanque y montaje, siempre
          que garantice estos parámetros.
        </div>
      </Bloque>
      <Bloque
        title={(r.isRed ? 5 : 6) + '. Altura. ' + r.hmtDesc}
        icon="altura_manometrica"
        rows={[
          ['Desnivel geométrico entre el aparato crítico y la descarga', f(r.hg), 'm'],
          ['Presión mínima en la descarga', p(r.pdesc), u],
          ['Pérdidas de carga en el cuarto de bombas', p(r.hfotros), u],
          r.isRed
            ? ['Presión disponible en la succión', p(r.pred), u]
            : ['Elevación desde la cisterna más pérdidas de succión', f(r.hsuc), 'm'],
          [
            'Altura manométrica total de selección (por bomba a la presión objetivo)',
            <span className={r.hmt <= 0 ? 'ep-err' : undefined}>{f(r.hmt)}</span>,
            'm',
          ],
          ['Altura a caudal cero (necesaria para llegar a la parada)', f(r.hcero), 'm'],
          ['Altura neta positiva de succión disponible', f(r.npshd), 'm'],
          ['Presión de vapor del agua', f(r.pvMca), 'm'],
        ]}
      />
      <EPDiametersBlock calc={r} />
    </>
  );
}

export function EPPowerPanel({
  calc: r,
  updEP,
  editPComercial,
  setEditPComercial,
}: Omit<Props, 'unidad'>) {
  const serie = r.potSerie;
  const un = serie === 'iec' ? 'kW' : 'HP';
  const req = serie === 'iec' ? r.potReqKw : r.potReqHp;
  const sug = serie === 'iec' ? r.potSugKw : r.potSugHp;
  const com = serie === 'iec' ? r.potComKw : r.potComHp;
  const catalogo = serie === 'iec' ? EP_POT_COM_KW_IEC : EP_POT_COM_HP;
  const opciones = Array.from(
    new Set([...catalogo.filter((v) => v >= req * 0.6).slice(0, 10), sug, com]),
  ).sort((a, b) => a - b);
  // La selección manual se conserva aunque quede corta (origen lo distingue del auto);
  // «Auto» vuelve a la sugerida de la serie. En IEC el manual viaja en kW.
  const valorSel = r.potOrigen === 'manual' ? String(com) : 'auto';
  const motor = (
    <select
      aria-label="Potencia comercial"
      disabled={!editPComercial}
      className="ep-sel ep-sel-10"
      data-editing={editPComercial}
      value={valorSel}
      style={{ color: com < req - 1e-9 ? 'var(--err)' : undefined }}
      onChange={(e) => {
        if (e.target.value === 'auto') {
          updEP('potSel', '');
          updEP('potSelKw', '');
        } else if (serie === 'iec') updEP('potSelKw', e.target.value);
        else updEP('potSel', e.target.value);
      }}
    >
      <option value="auto">
        Auto · {f(sug)} {un}
      </option>
      {opciones.map((v) => (
        <option key={v} value={v}>
          {f(v)} {un}
          {v === sug ? ' ✓' : ''}
        </option>
      ))}
    </select>
  );
  const estadoCurva =
    r.curvaEstado === 'sin-dato'
      ? 'sin ficha'
      : r.curvaEstado === 'cumple'
        ? `✓ cubre ${f(r.potMaxCurvaHp ?? 0)} HP`
        : `✗ no cubre ${f(r.potMaxCurvaHp ?? 0)} HP`;
  return (
    <Bloque
      title={(r.isRed ? 6 : 7) + '. Bombas y potencia'}
      icon="potencia_bomba"
      header={
        <div className="flex-row-6">
          <span className="ep-dim">
            sugerido. {f(r.qb)} L/s a {f(r.hmt)} m por bomba
            {r.predimensionamiento
              ? ' · PREDIMENSIONAMIENTO · operación pendiente de verificar'
              : ''}
          </span>
          <EditButton edit={editPComercial} setEdit={setEditPComercial} />
        </div>
      }
      rows={[
        ['Bombas en trabajo + reserva', r.nt + ' + ' + r.nr, 'ud'],
        ['Caudal por bomba', f(r.qb), 'L/s'],
        ['Potencia hidráulica por bomba', f(r.phid), 'W'],
        ['Potencia al eje por bomba (hidráulica ÷ η_b)', f(r.pbhp), 'HP'],
        [
          `Potencia mecánica de diseño por bomba (eje × FS${r.fsAplicado ? '' : ' · no aplicado (ya incluido)'})`,
          f(r.pins),
          'HP',
        ],
        ['Entrada eléctrica del motor por bomba (eje ÷ η_m)', f(r.peleKw), 'kW'],
        [`Requisito de selección (${serie === 'iec' ? 'IEC' : 'NEMA'})`, f(req), un],
        [`Potencia sugerida (${serie === 'iec' ? 'IEC' : 'NEMA'})`, f(sug), un],
        ['Motor comercial', motor, serie === 'iec' ? f(r.potComHp) + ' HP' : f(r.potComKw) + ' kW'],
        ['Origen de la potencia comercial', r.potOrigen === 'manual' ? 'Manual' : 'Automática', ''],
        ['Margen de la placa sobre el requisito', f(r.potMargenPct), '%'],
        ['Demanda mecánica en servicio (por bomba × nt)', f(r.potSvcHpTot), 'HP'],
        ['Placa instalada total (× todas)', f(r.potInstHpTot), 'HP'],
        ['Demanda eléctrica simultánea en servicio', f(r.peleKwSvcTot), 'kW'],
        ['Potencia máxima declarada al eje', `${r.modBomba || 'sin modelo'}: ${estadoCurva}`, ''],
        [
          'Peor caso en paralelo (predim.)',
          r.opMin != null && r.opPeor
            ? `${r.opPeor.n} bomba(s): ${f(r.opPeor.pinsHp)} HP`
            : 'operación normal (nt)',
          '',
        ],
        ['Factor de seguridad', `${f(r.fs)}${r.fsJust ? ' — ' + r.fsJust : ''}`, 'dec'],
      ]}
    />
  );
}
