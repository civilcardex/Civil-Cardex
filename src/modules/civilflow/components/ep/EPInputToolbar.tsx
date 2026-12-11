/** Barra superior de la entrada del ep (Equipo de Presión): modo de succión, botones de
 *  referencia (Guía, Aparatos, Simbología, Cisterna) y selector de unidad de presión.
 *  Ej: pulsar «Succión cisterna» cambia el modo y hace aparecer el botón «Cisterna». */
import type { EPData } from './EPShared';
import { EP_UNIDADES, EP_UNI, type EpUn } from './epUnidades.ts';

interface EPInputToolbarProps {
  isRed: boolean;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  /** Unidad de presentación activa (m.c.a./bar/psi/kPa) y su setter (persistido arriba). */
  unidad: EpUn;
  setUnidad: (u: EpUn) => void;
  onGuia: () => void;
  onAparatos: () => void;
  onSimbologia: () => void;
  onCisterna: () => void;
}

export default function EPInputToolbar({
  isRed,
  updEP,
  unidad,
  setUnidad,
  onGuia,
  onAparatos,
  onSimbologia,
  onCisterna,
}: EPInputToolbarProps) {
  return (
    <div className="flex-row-6 justify-start">
      <button
        type="button"
        onClick={() => updEP('modo', 'red')}
        className="ep-modo-btn"
        data-on={isRed ? 'true' : 'false'}
        data-modo="red"
      >
        <img
          src="/iconos_civilflow/diseno_redes/equipos/succion_red.webp"
          alt="Succión directa"
          width={22}
          height={22}
          className="card-icon-22"
          loading="lazy"
        />{' '}
        Succión directa (red)
      </button>
      <button
        type="button"
        onClick={() => updEP('modo', 'cisterna')}
        className="ep-modo-btn"
        data-on={!isRed ? 'true' : 'false'}
        data-modo="cisterna"
      >
        <img
          src="/iconos_civilflow/diseno_redes/equipos/succion_cisterna.webp"
          alt="Succión cisterna"
          width={22}
          height={22}
          className="card-icon-22"
          loading="lazy"
        />{' '}
        Succión cisterna
      </button>
      <span style={{ flex: 1 }} />
      <button
        type="button"
        className="ep-modo-btn"
        onClick={onGuia}
        title="Esquema guía flotante de cotas y presiones"
      >
        Guía
      </button>
      <button
        type="button"
        className="ep-modo-btn"
        onClick={onAparatos}
        title="Presiones en aparatos: elige uno y carga su confort en Pmin"
      >
        Aparatos
      </button>
      <button
        type="button"
        className="ep-modo-btn"
        onClick={onSimbologia}
        title="Simbología del módulo EPC"
      >
        Simbología
      </button>
      {!isRed ? (
        <button
          type="button"
          className="ep-btn-mini"
          onClick={onCisterna}
          title="Usos, geometría y reposición de la cisterna"
        >
          Cisterna
        </button>
      ) : null}
      <span style={{ flex: 1 }} />
      <div
        className="ep-un-seg"
        role="group"
        aria-label="Unidades de presión"
        title="Unidades de presión: convierte la presentación de entradas y salidas en todas las páginas (el cálculo y el guardado siguen en m.c.a.)"
      >
        {EP_UNIDADES.map((u) => (
          <button
            key={u}
            type="button"
            data-on={unidad === u ? 'true' : 'false'}
            onClick={() => setUnidad(u)}
          >
            {EP_UNI[u].s}
          </button>
        ))}
      </div>
    </div>
  );
}
