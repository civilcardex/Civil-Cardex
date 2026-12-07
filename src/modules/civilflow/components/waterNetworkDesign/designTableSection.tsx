import type { Dispatch, SetStateAction } from 'react';
import type { Tramo } from '../../context/tramosReducer';
import EditButton from '../shared/EditButton.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { useStickyThead2Offset } from '../shared/useStickyThead2Offset';
import EmptyRow from '../shared/EmptyRow.tsx';
import { DesignTableHeader } from './designTableHeader.tsx';
import DesignTableRowMemo from './designTableRow.tsx';

type DiamOpts = Array<{ pulg: number; nominal: string; label?: string; dInt: number }>;

interface DesignTableSectionProps {
  /** Título legible de la red: 'agua fría' | 'agua caliente'. */
  title: string;
  /** Ruta del ícono bajo /iconos_civilflow/diseno_redes/. */
  icon: string;
  cssClass: string;
  /** País del proyecto: fija los rangos de velocidad del encabezado y el chequeo por aparato. */
  pais: string;
  edit: boolean;
  setEdit: Dispatch<SetStateAction<boolean>>;
  /** Filas a pintar (sin tributarios ni bajantes, piso descendente). */
  tramosOrden: Tramo[];
  /** Todos los tramos de la red: los chips de "Otros Ramales" buscan aquí. */
  tramos: Tramo[];
  colorVar: string;
  diamOpts: DiamOpts;
  diamNomMap: Record<string, string>;
  diamIntMap: Record<string, number>;
  lookupFn: (pulg: number) => number;
  handleDiamChange: (tramoId: string, nominal: string) => void;
  setPresIni: (tramoId: string, v: number | undefined) => void;
  setPresFin: (tramoId: string, v: number | undefined) => void;
  pRed: number;
  pressureByKey: Record<string, { Pin: number; Pfin: number }>;
  propiaMap: Record<string, number>;
  displayTotalMap: Record<string, number>;
  conexionesDisplay: Record<string, string[]>;
  qpropMap: Record<string, number>;
  /** Tramo contador→montante de la acometida (null si no está dibujado): arranca con Qaco. */
  tr2: Tramo | null;
  Qaco: number;
}

/** Sección de la tabla de diseño de red af (Agua Fría)/ac (Agua Caliente): encabezado con el
 *  modo edición y las 23 columnas por tramo (UD (Unidades de Desague), Q (Caudal), diámetro,
 *  velocidades y presiones). Ej: activar EDITAR habilita el selector de diámetro de cada fila. */
export function DesignTableSection({
  title,
  icon,
  cssClass,
  pais,
  edit,
  setEdit,
  tramosOrden,
  tramos,
  colorVar,
  diamOpts,
  diamNomMap,
  diamIntMap,
  lookupFn,
  handleDiamChange,
  setPresIni,
  setPresFin,
  pRed,
  pressureByKey,
  propiaMap,
  displayTotalMap,
  conexionesDisplay,
  qpropMap,
  tr2,
  Qaco,
}: DesignTableSectionProps) {
  const tablaRef = useStickyThead2Offset();
  return (
    <section className="card">
      <div className="card-h">
        <h3 className="card-t">
          <img
            src={`/iconos_civilflow/diseno_redes/${icon}`}
            alt={`${title}`}
            width={24}
            height={24}
            style={{ width: 24, height: 24, verticalAlign: 'middle', marginRight: 4 }}
            loading="lazy"
          />{' '}
          Diseño de red {title}
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
          <span className="card-s">{tramosOrden.length} tramos</span>
          <EditButton edit={edit} setEdit={setEdit} />
        </div>
      </div>
      <TableScroll label={`Diseño de red ${title}`} style={{ padding: 6 }}>
        <div>
          {/* Resumen compacto para lectores: la tabla de diseño es grande y viva. */}
          <div className="sr-only" role="status" aria-live="polite">
            {`Diseño de red ${title}: ${tramosOrden.length} tramos`}
          </div>
          <div className="scroll-inner">
            <table
              ref={tablaRef}
              className="tbl"
              style={{ fontSize: 10.5, tableLayout: 'auto', width: '100%' }}
            >
              <caption className="sr-only">{`Diseño de red ${title}`}</caption>

              <DesignTableHeader cssClass={cssClass} pais={pais} />
              <tbody>
                {tramosOrden.length === 0 && <EmptyRow colSpan={23} fontSize={10.5} />}
                {tramosOrden.map((t) => (
                  <DesignTableRowMemo
                    key={t._key || t.id}
                    t={t}
                    tr2={tr2}
                    Qaco={Qaco}
                    qprobMap={qpropMap}
                    propia={propiaMap[t._key || t.id] || 0}
                    displayTotalMap={displayTotalMap}
                    conexionesDisplay={conexionesDisplay}
                    tramos={tramos}
                    colorVar={colorVar}
                    diamOpts={diamOpts}
                    diamNomMap={diamNomMap}
                    diamIntMap={diamIntMap}
                    lookupFn={lookupFn}
                    edit={edit}
                    handleDiamChange={handleDiamChange}
                    setPresIni={setPresIni}
                    setPresFin={setPresFin}
                    pRed={pRed}
                    pressureByKey={pressureByKey}
                    pais={pais}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </TableScroll>
    </section>
  );
}
