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
        «Auto» = primera opción comercial que cumple la velocidad objetivo.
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
  // Requisito ausente/no finito = 0 (V24): catálogo desde la primera opción, nunca una sola.
  const reqSeguro = Number.isFinite(req) ? Math.max(0, req) : 0;
  // Mismas opciones que el HTML V24: primeros 10 tamaños ≥ 0,6 × requisito (más la sugerida
  // y la elegida, si no entran), en la serie activa (sin marca junto a HP/kW).
  const opciones = Array.from(
    new Set([...catalogo.filter((v) => v >= reqSeguro * 0.6).slice(0, 10), sug, com]),
  ).sort((a, b) => a - b);
  /** Formato de V24 para las opciones: 2 decimales bajo 1, 1 decimal si es fraccionaria, 0 si es entera. */
  const fOpcion = (v: number): string => v.toFixed(v < 1 ? 2 : v % 1 ? 1 : 0);
  // La selección manual se conserva aunque quede corta; elegir la sugerida vuelve a automática.
  const valorSel = String(com);
  const motor = (
    <select
      aria-label="Potencia comercial"
      disabled={!editPComercial}
      className="ep-sel ep-sel-10"
      data-editing={editPComercial}
      value={valorSel}
      style={{ color: com < reqSeguro - 1e-9 ? 'var(--err)' : undefined }}
      onChange={(e) => {
        if (Number(e.target.value) === sug) {
          updEP('potSel', '');
          updEP('potSelKw', '');
        } else if (serie === 'iec') updEP('potSelKw', e.target.value);
        else updEP('potSel', e.target.value);
      }}
    >
      {opciones.map((v) => (
        <option key={v} value={v}>
          {fOpcion(v)} {un}
        </option>
      ))}
    </select>
  );
  return (
    <Bloque
      title={(r.isRed ? 6 : 7) + '. Bombas y potencia'}
      icon="potencia_bomba"
      header={
        <div className="flex-row-6">
          <span className="ep-dim">
            sugerido. {f(r.qb)} L/s a {f(r.hmt)} m c/u
          </span>
          <EditButton edit={editPComercial} setEdit={setEditPComercial} />
        </div>
      }
      rows={[
        ['Bombas en trabajo + reserva', r.nt + ' + ' + r.nr, 'ud'],
        ['Caudal por bomba', f(r.qb), 'L/s'],
        ['P al freno por bomba', f(r.pbhp), 'HP'],
        ['Potencia sugerida (× F.S.)', f(r.pins), 'HP'],
        ['Motor comercial', motor, f(r.potComKw) + ' kW'],
        ['Colector de succión', String(r.dnSuc.dn), 'DN'],
        ['Colector de impulsión', String(r.dnImp.dn), 'DN'],
      ]}
    />
  );
}
