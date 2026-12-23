/** Tabla «Ruta del montante» de Gabinetes RCI (Red Contra Incendio): encabezado de 2 niveles
 *  con las 21 columnas, filas del montante, avisos de Leq/Ø y modal de accesorios del cuarto.
 *  Ej: Clase III pinta 4 filas y el resumen de errores bajo la tabla. */
import type { ReactNode } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { EditTablaBtn, SecRci } from './RCIUI.tsx';
import { TH10 } from './cabinetTableStyles.ts';
import { CabinetFloorRows } from './CabinetFloorRows.tsx';
import { CabinetRoomAccessoriesModal } from './CabinetRoomAccessoriesModal.tsx';
import type { CabinetEdit } from './useCabinetEdit.ts';
import type { RciState } from '../../lib/rci/types.ts';

/** Camino hidráulico del montante desde las salidas hasta la brida del cuarto de bombas: tabla
 *  de 21 columnas, avisos de Leq/Ø y accesorios de la fila del cuarto. */
export function CabinetRouteTable({
  edit,
  estado,
  botonCompletar,
}: {
  edit: CabinetEdit;
  estado: RciState;
  botonCompletar: ReactNode;
}) {
  const {
    filas,
    editRuta,
    puedeEditar,
    pisosPendientes,
    irAlPisoPendiente,
    aplicarLeqManual,
    setLeqError,
    aplicarDnManual,
    faltaCuarto,
    crearCuarto,
    accCuartoIdx,
    setAccCuartoIdx,
    filaAccCuarto,
    gabAccCuarto,
    aplicarAccCuarto,
    errorDiametro,
    leqError,
    alToggleRuta,
  } = edit;
  return (
    /* Ancla rci-montantes: destino del «Ir al dato» de las verificaciones de montantes. */
    <SecRci
      id="montantes"
      titulo="Ruta del montante"
      /* El Ø se edita en Entradas → Montantes/cuarto; aquí solo la Leq (Longitud Equivalente, Leq). */
      nota="Se genera con las salidas de Pisos y los datos del montante en Entradas; la Leq (m) y el Ø son editables aquí"
      icono="/iconos/montantes_nfpa14.webp"
      extra={
        <>
          {botonCompletar}
          {puedeEditar ? <EditTablaBtn on={editRuta} onToggle={alToggleRuta} /> : null}
        </>
      }
    >
      <TableScroll label="Gabinetes del piso">
        <table
          className="tbl"
          style={{
            fontSize: 12,
            borderCollapse: 'collapse',
          }}
        >
          <caption className="visually-hidden">Ruta del montante</caption>
          <thead>
            <tr>
              <th scope="col" colSpan={2} style={TH10}>
                Tramo del montante
              </th>
              <th scope="col" colSpan={2} style={TH10}>
                Gabinete en el nudo inicial
              </th>
              <th scope="col" colSpan={3} style={TH10}>
                Tubería
              </th>
              <th scope="col" rowSpan={2} style={TH10}>
                <InfoPopover texto="Accesorios del tramo y su longitud equivalente (Leq, Longitud Equivalente) efectiva debajo cuando es positiva; es la misma Leq de la columna Leq (m), sin segundo campo">
                  Accesorios
                </InfoPopover>
              </th>
              <th scope="col" colSpan={2} style={TH10}>
                Cotas (m)
              </th>
              <th scope="col" colSpan={11} style={TH10}>
                Resultados
              </th>
            </tr>
            <tr>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Gab = gabinete del piso; Cambio = punto donde cambia la sección del montante; Base = base del montante; CB = cuarto de bombas">
                  Desde
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Nudo final del tramo, hacia la bomba">Hasta</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Salida que descarga en el cálculo: las dos más remotas (Clase I y III) o la más remota (Clase II)">
                  Salida
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Caudal que descarga la salida de manguera en ese piso (250 gpm por salida en Clase I y III; 100 gpm en Clase II); vacío si ese nudo no descarga">
                  Caudal (gpm)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Material del tramo del montante">Material</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Ø efectivo con el que se calculó el tramo: el del montante asociado al piso del nudo inicial (sección por piso); en el cuarto, el de esa tubería. Si no hay cálculo y el Ø es concreto, muestra ese Ø; en auto sin cálculo, «auto». Se edita en Entradas → Montantes (o el cuarto), no aquí">
                  Ø
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Longitud física del tramo en metros, antes de los accesorios">
                  L (m)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Cota de inicio del tramo (m) sobre la referencia de la bomba">
                  Inicio
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Cota de fin del tramo (m) sobre la referencia de la bomba">
                  Fin
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="En la primera fila: presión mínima de NFPA 14 en la salida más remota">
                  P inicio (psi)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Caudal que descarga la salida del nudo inicial (puede incluir el aporte extra en Base)">
                  q entra (gpm)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Caudal acumulado que transporta el tramo hacia la bomba">
                  Q (gpm)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Coeficiente C de Hazen-Williams (rugosidad) del material del tramo, según el sistema húmedo/seco">
                  C
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Leq (Longitud Equivalente) efectiva del tramo en metros. Automática: sale de los accesorios vigentes. Manual: la digitada sustituye el total automático (no suma); vacío vuelve a Auto y 0 explícito se conserva como manual. En Editar solo esta celda es editable y Accesorios muestra la misma Leq sin segundo campo. Las pérdidas directas especiales en psi no se convierten a Leq y se suman aparte en Pf">
                  Leq (m)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="L total del tramo (m): longitud física L + Leq efectiva de esta fila; no es acumulada de la ruta">
                  L total (m)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Pérdida por fricción del tramo (Hazen-Williams): J × L total. El desglose va en la Leq: fricción recta J × L más fricción de accesorios J × Leq; las pérdidas directas especiales en psi se suman aparte cuando existen">
                  Pf (psi)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Presión por desnivel del tramo (psi): Pe = 0,433 × 3,28084 × (cota inicio − cota fin); negativa al subir, positiva al bajar">
                  Pe (psi)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Presión al final del tramo: P inicio + Pf + Pe">
                  P fin (psi)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Velocidad del agua en el tramo">V (m/s)</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="El verde indica que el tramo cumple. El rojo señala presión alta, presión baja o velocidad alta. El ámbar indica que se requiere una válvula reguladora. «Montante pendiente» permite revisar la conexión del piso.">
                  Estado
                </InfoPopover>
              </th>
            </tr>
          </thead>
          <CabinetFloorRows
            filas={filas}
            edit={editRuta}
            puedeEditar={puedeEditar}
            cuartoCount={estado.mont.cuarto?.length || 0}
            pisosMontantePendiente={pisosPendientes}
            alIrAlPiso={irAlPisoPendiente}
            onLeqManual={aplicarLeqManual}
            alCambiarError={setLeqError}
            onDnManual={aplicarDnManual}
            faltaCuarto={faltaCuarto}
            onCrearCuarto={puedeEditar ? crearCuarto : undefined}
            onEditarAccesorios={puedeEditar && editRuta ? (idx) => setAccCuartoIdx(idx) : undefined}
          />
        </table>
      </TableScroll>
      {errorDiametro && (
        <p role="alert" className="rci-err-note">
          {errorDiametro}
        </p>
      )}
      {leqError ? (
        <p role="alert" className="rci-err-note">
          {leqError.msg}
        </p>
      ) : null}
      {filaAccCuarto && accCuartoIdx !== null ? (
        <CabinetRoomAccessoriesModal
          filaAccCuarto={filaAccCuarto}
          gabAccCuarto={gabAccCuarto}
          estado={estado}
          onGuardar={(cambios) => aplicarAccCuarto(accCuartoIdx, cambios)}
          onCerrar={() => setAccCuartoIdx(null)}
        />
      ) : null}
    </SecRci>
  );
}
