/** Tabla 2 «Presiones y cotas» de la entrada del ep (Equipo de Presión), tal cual el HTML de
 *  referencia: succión (Pred en red; z_cis + Hf_suc en cisterna), aparato crítico con su Pmin,
 *  cotas, presión máxima, parada máxima del Perfil, altitud y temperatura.
 *  Ej: en modo cisterna la fila de succión muestra el nivel de la cisterna, no Pred. */
import React from 'react';
import Card from '../shared/Card.tsx';
import EditButton from '../shared/EditButton.tsx';
import { CampoEp, LazyInp, TablaCampos, type EPData } from './EPShared';
import { EP_APARATOS, apLim } from './epAparatos.ts';
import { unS, type EpUn } from './epUnidades.ts';

interface EPInputPressuresCardProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  unidad: EpUn;
  isRed: boolean;
  editPresiones: boolean;
  setEditPresiones: React.Dispatch<React.SetStateAction<boolean>>;
  onImportar: () => void;
  onVerGuia?: (grupo: string) => void;
}

export default function EPInputPressuresCard({
  ep,
  updEP,
  unidad,
  isRed,
  editPresiones,
  setEditPresiones,
  onImportar,
  onVerGuia,
}: EPInputPressuresCardProps) {
  const inp = (field: keyof EPData, aria: string, conUnidad = false) => (
    <LazyInp
      unidad={conUnidad ? unidad : undefined}
      ep={ep}
      updEP={updEP}
      disabled={!editPresiones}
      field={field}
      ariaLabel={aria}
    />
  );
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/presiones_y_cotas.webp"
      iconClassName="card-icon-22"
      title="2. Presiones y cotas"
      bodyClassName="card-b-p4"
      headerRight={
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            className="ep-btn-mini"
            onClick={onImportar}
            title="Importar los 7 datos del Perfil de presiones (revisión todo o nada)"
          >
            ⇩ Importar Perfil
          </button>
          <EditButton edit={editPresiones} setEdit={setEditPresiones} />
        </div>
      }
    >
      <TablaCampos ariaLabel="Presiones y cotas">
        {isRed ? (
          <CampoEp
            titulo="Presión mínima garantizada por la empresa de servicios, medida en la succión del equipo."
            texto="Presión en la succión"
            g="g-pred"
            onVerGuia={onVerGuia}
            unidad={unS(unidad)}
          >
            {inp('pred', 'Presión en la succión', true)}
          </CampoEp>
        ) : (
          <>
            <CampoEp
              titulo="NAM, misma referencia de cotas."
              texto="Nivel mínimo de la cisterna"
              g="g-zcis"
              onVerGuia={onVerGuia}
              unidad="m"
            >
              {inp('zcis', 'Nivel mínimo de la cisterna')}
            </CampoEp>
            <CampoEp
              titulo="Tubería y accesorios desde la toma (campana o válvula de pie) hasta el colector de succión del cuarto de bombas. Las pérdidas dentro del cuarto se calculan aparte."
              texto="Pérdidas de carga en la succión"
              g="g-hfs"
              onVerGuia={onVerGuia}
              unidad={unS(unidad)}
            >
              {inp('hfcis', 'Pérdidas de carga en la succión', true)}
            </CampoEp>
          </>
        )}
        <CampoEp
          titulo="Presión mínima de diseño en el aparato crítico. Se carga la de confort del aparato elegido; editable entre su mínima y su máxima."
          texto="Presión mínima del aparato"
          g="g-pm"
          onVerGuia={onVerGuia}
          unidad={unS(unidad)}
        >
          {inp('pmin', 'Presión mínima del aparato', true)}
        </CampoEp>
        <CampoEp
          titulo="Tipo de aparato más desfavorable: define el rango de Pmin y carga su presión de confort"
          texto="Aparato crítico"
          onVerGuia={onVerGuia}
        >
          <select
            className="ds-si"
            value={ep.apsel}
            onChange={(e) => {
              const i = parseInt(e.target.value, 10);
              const a = apLim(i);
              updEP('apsel', e.target.value);
              // «Otro» conserva el nombre actual (se edita en el campo personalizado).
              if (a) {
                updEP('pmin', String(a.confort));
                updEP('apcrit', a.nombre);
              }
            }}
            aria-label="Tipo de aparato crítico"
            disabled={!editPresiones}
          >
            {EP_APARATOS.map((a, i) => (
              <option key={a.nombre} value={String(i)}>
                {a.nombre}
              </option>
            ))}
            <option value="-1">Otro (personalizado)</option>
          </select>
        </CampoEp>
        {ep.apsel === '-1' && (
          <CampoEp
            titulo="Nombre libre del aparato crítico cuando no está en la tabla (ej: equipo especial del proyecto). Sus límites de presión se revisan con la ficha del fabricante."
            texto="Aparato crítico personalizado"
            onVerGuia={onVerGuia}
            unidad=""
          >
            <input
              className="ds-si"
              type="text"
              value={ep.apcrit}
              disabled={!editPresiones}
              onChange={(e) => updEP('apcrit', e.target.value)}
              aria-label="Nombre del aparato crítico personalizado"
            />
          </CampoEp>
        )}
        <CampoEp
          titulo="Cota de la descarga del equipo (presostato o transductor)."
          texto="Cota de la descarga"
          g="g-zb"
          onVerGuia={onVerGuia}
          unidad="m"
        >
          {inp('zbomba', 'Cota de la descarga')}
        </CampoEp>
        <CampoEp
          titulo="NPT del piso crítico + altura de la salida del aparato."
          texto="Cota del aparato crítico"
          g="g-zt"
          onVerGuia={onVerGuia}
          unidad="m"
        >
          {inp('ztop', 'Cota del aparato crítico')}
        </CampoEp>
        <CampoEp
          titulo="Estática máxima en aparatos (norma del país). Se verifica piso a piso en el Perfil."
          texto="Presión máxima del sistema"
          onVerGuia={onVerGuia}
          unidad={unS(unidad)}
        >
          {inp('pmax', 'Presión máxima del sistema', true)}
        </CampoEp>
        <CampoEp
          titulo="Del Perfil de presiones: menor entre el límite por tubería y la estática en pisos sin VRP. Vacío = sin verificar."
          texto="Presión de parada máxima admisible (Perfil)"
          onVerGuia={onVerGuia}
          unidad={unS(unidad)}
        >
          {inp('poffmax', 'Presión de parada máxima admisible', true)}
        </CampoEp>
        <CampoEp
          titulo="Para la presión atmosférica (NPSH y tanque)."
          texto="Altitud del proyecto"
          onVerGuia={onVerGuia}
          unidad="m s.n.m."
        >
          {inp('altitud', 'Altitud del proyecto')}
        </CampoEp>
        <CampoEp
          titulo="Para la presión de vapor (NPSH)."
          texto="Temperatura del agua"
          onVerGuia={onVerGuia}
          unidad="°C"
        >
          {inp('temp', 'Temperatura del agua')}
        </CampoEp>
        <CampoEp
          titulo="Curva de la bomba elegida: NPSH requerido al caudal de diseño. Sin este dato la comprobación de cavitación queda pendiente."
          texto="NPSH requerido por el fabricante"
          onVerGuia={onVerGuia}
          unidad="m"
        >
          {inp('npshr', 'NPSH requerido por el fabricante')}
        </CampoEp>
      </TablaCampos>
    </Card>
  );
}
