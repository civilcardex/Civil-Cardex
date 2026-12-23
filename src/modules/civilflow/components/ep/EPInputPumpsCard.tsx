/** Tabla 3 «Equipo sugerido. variador de frecuencia» de la entrada del ep (Equipo de
 *  Presión), tal cual el HTML de referencia: bombas en trabajo/reserva, ajustes del variador
 *  (margen, banda, caudal mínimo, arranques), eficiencias, factor de seguridad, velocidades
 *  y material del cuarto. Ej: cambiar η_m aquí mueve la potencia eléctrica en Cálculo. */
import React from 'react';
import Card from '../shared/Card.tsx';
import EditButton from '../shared/EditButton.tsx';
import { CampoEp, LazyInp, TablaCampos, type EPData } from './EPShared';
import { EP_MATS } from './epEngine.ts';
import { unS, type EpUn } from './epUnidades.ts';

interface EPInputPumpsCardProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  unidad: EpUn;
  editBombas: boolean;
  setEditBombas: React.Dispatch<React.SetStateAction<boolean>>;
  onVerGuia?: (grupo: string) => void;
}

export default function EPInputPumpsCard({
  ep,
  updEP,
  unidad,
  editBombas,
  setEditBombas,
  onVerGuia,
}: EPInputPumpsCardProps) {
  const inp = (field: keyof EPData, aria: string, conUnidad = false) => (
    <LazyInp
      unidad={conUnidad ? unidad : undefined}
      ep={ep}
      updEP={updEP}
      disabled={!editBombas}
      field={field}
      ariaLabel={aria}
    />
  );
  const dnOpts = (EP_MATS[ep.mat] ?? EP_MATS.pvc40).d.map(([dn]) => dn);
  /** Selector de DN manual de un tramo: «Auto» o un diámetro del catálogo del material. */
  const dnInp = (field: keyof EPData, aria: string) => (
    <select
      className="ds-si"
      value={String(ep[field] ?? '')}
      onChange={(e) => updEP(field, e.target.value)}
      aria-label={aria}
      disabled={!editBombas}
    >
      <option value="">Auto</option>
      {dnOpts.map((dn) => (
        <option key={dn} value={dn}>
          DN {dn}
        </option>
      ))}
    </select>
  );
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/config_bombas.webp"
      iconClassName="card-icon-20"
      title={(ep.modo === 'red' ? 3 : 4) + '. Equipo sugerido. variador de frecuencia'}
      bodyClassName="card-b-p4"
      headerRight={
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className="ep-dim">editable</span>
          <EditButton edit={editBombas} setEdit={setEditBombas} />
        </div>
      }
    >
      <TablaCampos ariaLabel="Equipo sugerido. variador de frecuencia">
        <CampoEp
          titulo="Operan en paralelo a caudal de diseño."
          texto="Bombas en trabajo"
          unidad="ud"
          onVerGuia={onVerGuia}
        >
          {inp('nt', 'Bombas en trabajo')}
        </CampoEp>
        <CampoEp
          titulo="Mínimo 1, con alternancia."
          texto="Bombas en reserva"
          unidad="ud"
          onVerGuia={onVerGuia}
        >
          {inp('nr', 'Bombas en reserva')}
        </CampoEp>
        <CampoEp
          titulo="La presión de arranque se fija en P mín. descarga + margen, redondeada hacia arriba."
          texto="Margen sobre la presión mínima"
          unidad={unS(unidad)}
          onVerGuia={onVerGuia}
        >
          {inp('margen', 'Margen sobre la presión mínima', true)}
        </CampoEp>
        <CampoEp
          titulo="Banda arranque–parada del variador (típ. 0,3–1,0 bar). P objetivo (setpoint) = arranque + banda/2."
          texto="Banda de control del variador"
          unidad={unS(unidad)}
          onVerGuia={onVerGuia}
        >
          {inp('dif', 'Banda de control del variador', true)}
        </CampoEp>
        <CampoEp
          titulo="Bajo este caudal el variador detiene la bomba y el tanque abastece."
          texto="Caudal mínimo de parada"
          unidad="% Qb"
          onVerGuia={onVerGuia}
        >
          {inp('qminp', 'Caudal mínimo de parada')}
        </CampoEp>
        <CampoEp
          titulo="Deje vacío para adoptar el mínimo calculado. Se comprueba el volumen útil disponible."
          texto="Volumen comercial del tanque"
          unidad="L"
          onVerGuia={onVerGuia}
        >
          {inp('tanqueSel', 'Volumen comercial del tanque')}
        </CampoEp>
        <CampoEp
          titulo="Con variador los arranques son suaves; según el motor."
          texto="Arranques por hora máximos"
          unidad="arr/h"
          onVerGuia={onVerGuia}
        >
          {inp('ciclos', 'Arranques por hora máximos')}
        </CampoEp>
        <CampoEp
          titulo="Curva del fabricante."
          texto="Eficiencia de la bomba"
          unidad="dec"
          onVerGuia={onVerGuia}
        >
          {inp('etab', 'Eficiencia de la bomba')}
        </CampoEp>
        <CampoEp
          titulo="Motor IE3 con variador."
          texto="Eficiencia del motor y del variador"
          unidad="dec"
          onVerGuia={onVerGuia}
        >
          {inp('etam', 'Eficiencia del motor y del variador')}
        </CampoEp>
        <CampoEp
          titulo="Serie comercial del motor: NEMA (placa en HP) o IEC (placa en kW). La conversión física no cambia con la serie; cambia el catálogo contra el que se elige el tamaño."
          texto="Serie comercial del motor"
          unidad=""
          onVerGuia={onVerGuia}
        >
          <select
            className="ds-si"
            value={ep.seriePot || 'nema'}
            onChange={(e) => updEP('seriePot', e.target.value)}
            aria-label="Serie comercial del motor"
            disabled={!editBombas}
          >
            <option value="nema">NEMA · placa en HP</option>
            <option value="iec">IEC · placa en kW</option>
          </select>
        </CampoEp>
        <CampoEp
          titulo="Sobre la potencia al eje. Se aplica UNA sola vez: si el fabricante ya incluyó el margen, marque «margen ya incluido» y el factor no se vuelve a multiplicar."
          texto="Factor de seguridad"
          unidad="dec"
          onVerGuia={onVerGuia}
        >
          {inp('fs', 'Factor de seguridad potencia')}
        </CampoEp>
        <CampoEp
          titulo="Justificación del factor (desgaste, desviación del punto de operación, criterio del fabricante…). Es un dato de diseño: queda en la memoria."
          texto="Justificación del factor"
          unidad=""
          onVerGuia={onVerGuia}
        >
          <input
            className="ds-si"
            type="text"
            value={ep.fsJust}
            onChange={(e) => updEP('fsJust', e.target.value)}
            aria-label="Justificación del factor de seguridad"
            disabled={!editBombas}
          />
        </CampoEp>
        <CampoEp
          titulo="El fabricante ya incluyó el margen en su selección: no aplicar el factor otra vez."
          texto="Margen ya incluido por el fabricante"
          unidad=""
          onVerGuia={onVerGuia}
        >
          <input
            type="checkbox"
            checked={ep.fsIncluido === 'true'}
            onChange={(e) => updEP('fsIncluido', e.target.checked ? 'true' : 'false')}
            aria-label="Margen ya incluido por el fabricante"
            disabled={!editBombas}
          />
        </CampoEp>
        <CampoEp
          titulo="Modelo de bomba de la ficha del fabricante. Sin ficha el resultado es un predimensionamiento."
          texto="Modelo de bomba (fabricante)"
          unidad=""
          onVerGuia={onVerGuia}
        >
          <input
            className="ds-si"
            type="text"
            value={ep.modBomba}
            onChange={(e) => updEP('modBomba', e.target.value)}
            aria-label="Modelo de bomba del fabricante"
            disabled={!editBombas}
          />
        </CampoEp>
        <CampoEp
          titulo="Máxima potencia absorbida al eje dentro del intervalo operativo autorizado de la curva (HP, sin factor). La placa debe cubrirla."
          texto="Potencia máxima de la curva"
          unidad="HP"
          onVerGuia={onVerGuia}
        >
          {inp('potMaxCurva', 'Potencia máxima de la curva del fabricante')}
        </CampoEp>
        <CampoEp
          titulo="Velocidad de giro de la bomba en el punto de operación (rpm): trazabilidad de la verificación en paralelo/variador."
          texto="Velocidad de la bomba"
          unidad="rpm"
          onVerGuia={onVerGuia}
        >
          {inp('velBomba', 'Velocidad de la bomba')}
        </CampoEp>
        <CampoEp
          titulo="Bombas mínimas en operación si el equipo debe trabajar también con menos bombas (variador o falla). Vacío = operación normal con todas las bombas en trabajo."
          texto="Bombas mínimas en operación"
          unidad="ud"
          onVerGuia={onVerGuia}
        >
          {inp('opMin', 'Bombas mínimas en operación')}
        </CampoEp>
        {(ep.seriePot || 'nema') === 'iec' && (
          <CampoEp
            titulo="Potencia manual en kW (serie IEC). Vacío = automática (primer tamaño que cubre)."
            texto="Potencia manual (IEC)"
            unidad="kW"
            onVerGuia={onVerGuia}
          >
            {inp('potSelKw', 'Potencia manual en kW')}
          </CampoEp>
        )}
        <CampoEp
          titulo="Rango usual 0,6–1,5 m/s."
          texto="Velocidad de succión"
          unidad="m/s"
          onVerGuia={onVerGuia}
        >
          {inp('vsuc', 'Velocidad de succión')}
        </CampoEp>
        <CampoEp
          titulo="Rango usual 1,5–2,5 m/s."
          texto="Velocidad de impulsión"
          unidad="m/s"
          onVerGuia={onVerGuia}
        >
          {inp('vimp', 'Velocidad de impulsión')}
        </CampoEp>
        <CampoEp
          titulo="Diámetro del colector de succión (caudal total Qd). Auto = primera opción comercial que cumple la velocidad de succión. Manual se conserva aunque exceda la velocidad (se avisa)."
          texto="Colector de succión · DN"
          unidad="mm"
          onVerGuia={onVerGuia}
        >
          {dnInp('dnsuc', 'Diámetro del colector de succión')}
        </CampoEp>
        <CampoEp
          titulo="Diámetro del colector de impulsión (caudal total Qd), con la velocidad de impulsión."
          texto="Colector de impulsión · DN"
          unidad="mm"
          onVerGuia={onVerGuia}
        >
          {dnInp('dnimp', 'Diámetro del colector de impulsión')}
        </CampoEp>
        <CampoEp
          titulo="Ramal de succión por bomba (caudal unitario Qb)."
          texto="Ramal de succión por bomba · DN"
          unidad="mm"
          onVerGuia={onVerGuia}
        >
          {dnInp('dnBsuc', 'Diámetro del ramal de succión por bomba')}
        </CampoEp>
        <CampoEp
          titulo="Ramal de impulsión por bomba (caudal unitario Qb)."
          texto="Ramal de impulsión por bomba · DN"
          unidad="mm"
          onVerGuia={onVerGuia}
        >
          {dnInp('dnBimp', 'Diámetro del ramal de impulsión por bomba')}
        </CampoEp>
        <CampoEp
          titulo="Material de la tubería del cuarto de bombas: carga los diámetros interiores, la presión admisible y las velocidades sugeridas (editables)."
          texto="Tubería del cuarto"
          unidad=""
          onVerGuia={onVerGuia}
        >
          <select
            className="ds-si"
            value={ep.mat}
            onChange={(e) => updEP('mat', e.target.value)}
            aria-label="Material de la tubería del cuarto"
            disabled={!editBombas}
          >
            {Object.values(EP_MATS).map((m) => (
              <option key={m.clave} value={m.clave}>
                {m.corto}
              </option>
            ))}
          </select>
        </CampoEp>
      </TablaCampos>
    </Card>
  );
}
