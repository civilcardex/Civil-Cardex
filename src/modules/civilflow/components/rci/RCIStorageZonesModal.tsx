/** Modal de zonas de almacenamiento de un piso (RCI, Red Contra Incendio): se edita en un
 *  BORRADOR y «Guardar zonas» confirma altas/ediciones/bajas en conjunto. Ej:
 *  <RCIStorageZonesModal ctx={ctx} piso={{ clave: '12', nombre: 'Piso 3' }} onClose={...} />. */
/* Con piso=null reasigna las fichas cuyo piso ya no existe (modo REASIGNAR). */
import { useMemo, useState } from 'react';
import { ModalOverlay } from '../../../../components/shared/ModalShell.tsx';
import { evaluarZona, nuevoIdZona, pisoDeZona } from '../../lib/rci/storageZones.ts';
import type { ZonaAlmacenamientoRci } from '../../lib/rci/types.ts';
import type { RciCtx } from './RCIUI.tsx';
import { BTN, FichaZona } from './StorageZoneFields.tsx';
import { aplicarBorradorZonas, validarBorradorZonas } from './storageZonesDraft.ts';
import './rciStorageZones.css';
import type { CSSProperties } from 'react';

/* Primario DISCRETO (ped. 2026-11-27): contorno RCI en vez del relleno sólido. */
const BTN_PRIMARIO: CSSProperties = {
  ...BTN,
  background: 'rgba(248, 113, 113, 0.14)',
  borderColor: 'var(--rci)',
  color: 'var(--rci)',
  fontWeight: 700,
};
const BTN_X: CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--line)',
  borderRadius: 4,
  color: 'var(--txt2)',
  cursor: 'pointer',
  padding: '2px 8px',
  fontSize: 13,
};

/** Props del modal: `piso` fija el piso objetivo (sus fichas + altas); `piso=null` abre el
 *  modo REASIGNAR con solo las fichas huérfanas. AGREGAR zona solo con EDITAR activo
 *  (ped. usuario 2026-11-27): `puedeAgregar` llega del EDITAR de la tabla de pisos. */
export function RCIStorageZonesModal({
  ctx,
  piso,
  puedeAgregar = false,
  onClose,
}: {
  ctx: RciCtx;
  /** Piso objetivo (clave estable planId||planta y nombre) o null para reasignar huérfanas. */
  piso: { clave: string; nombre: string } | null;
  /** EDITAR de la tabla de pisos: gobierna el botón Agregar zona del modal. */
  puedeAgregar?: boolean;
  onClose: () => void;
}) {
  const { estado } = ctx;
  const pisos = estado.pisos.rows;
  /** Borrador: en modo piso son las fichas de ESE piso (con altas nuevas); en reasignar, las
   *  huérfanas. Guardar las fusiona por id sobre clas.zonasAlmacenamiento. */
  const [borrador, setBorrador] = useState<ZonaAlmacenamientoRci[]>(() => {
    const zonas = estado.clas.zonasAlmacenamiento ?? [];
    const claves = new Set(pisos.map((p) => pisoDeZona(p)).filter(Boolean));
    const enModo = (z: ZonaAlmacenamientoRci): boolean =>
      piso ? z.piso === piso.clave : !z.piso || !claves.has(z.piso);
    return zonas.filter(enModo).map((z) => ({ ...z }));
  });
  /* Ficha abierta (una a la vez); null = lista. La primera zona nueva se abre directa. */
  const [abierta, setAbierta] = useState<string | null>(null);
  /* H-04 (remediación 2026-11-27): las BAJAS se llevan por ID aparte — si solo se filtrara el
   * borrador, una zona eliminada sobreviviría en clas.zonasAlmacenamiento al fusionar. */
  const [eliminadas, setEliminadas] = useState<Set<string>>(new Set());
  const [sucio, setSucio] = useState(false);
  const [confirma, setConfirma] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const cerrar = (): void => {
    if (sucio) setConfirma(true);
    else onClose();
  };
  const cambiar = (fn: (prev: ZonaAlmacenamientoRci[]) => ZonaAlmacenamientoRci[]): void => {
    setBorrador(fn);
    setSucio(true);
    setErr(null);
  };
  const agregar = (): void => {
    const id = nuevoIdZona();
    cambiar((prev) => [...prev, { id, piso: piso?.clave ?? '', nombre: '', personalizada: true }]);
    setAbierta(id);
  };
  const quitar = (id: string): void => {
    cambiar((prev) => prev.filter((z) => z.id !== id));
    setEliminadas((prev) => new Set(prev).add(id));
    if (abierta === id) setAbierta(null);
  };
  const { error: errorValidacion, arrumes } = validarBorradorZonas(borrador, pisos);
  const guardar = (): void => {
    if (errorValidacion) {
      setErr(errorValidacion);
      return;
    }
    aplicarBorradorZonas({ ctx, pisoClave: piso?.clave ?? null, borrador, eliminadas });
    /* Desde la FICHA: «Guardar zona» escribe y vuelve a la LISTA sin cerrar el modal
     * (ped. usuario 2026-11-27). En la lista, «Guardar zonas» confirma y cierra. */
    if (fichaAbierta) {
      setAbierta(null);
      setSucio(false);
      return;
    }
    onClose();
  };
  const fichaAbierta = borrador.find((z) => z.id === abierta);
  /* La ficha muestra el estado del PISO con riesgo real (para el aviso de G2), no del borrador. */
  const evaluaciones = useMemo(
    () =>
      new Map(
        borrador.map((z) => [
          z.id,
          evaluarZona(
            z,
            estado.pisos.rows.find((p) => pisoDeZona(p) === z.piso),
          ),
        ]),
      ),
    [borrador, estado.pisos.rows],
  );

  return (
    <ModalOverlay ariaLabel="Zonas de almacenamiento" onClose={cerrar}>
      <div
        style={{
          background: 'var(--bg2)',
          border: '1px solid var(--line)',
          borderRadius: 8,
          width: 'min(760px, calc(100vw - 40px))',
          maxWidth: '100%',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 12px 30px rgba(0,0,0,.5)',
        }}
      >
        {/* Encabezado con icono + título RCI + X (patrón de la Guía de diseño). */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 12px',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <img
            src="/iconos/pisos_edificio.webp"
            alt=""
            loading="lazy"
            style={{ width: 22, height: 22, objectFit: 'contain' }}
          />
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--rci)' }}>
            Zonas de almacenamiento
          </h3>
          <span style={{ fontSize: 11, color: 'var(--txt3)', fontFamily: 'var(--mono)' }}>
            {piso ? piso.nombre : 'Por reasignar'}
          </span>
          {/* H-08: la X usa `cerrar` (no onClose directo) — con borrador sucio pide
           * confirmación, igual que Escape y Cancelar. */}
          <button
            type="button"
            onClick={cerrar}
            aria-label="Cerrar zonas de almacenamiento"
            style={{ ...BTN_X, marginLeft: 'auto' }}
          >
            ✕
          </button>
        </div>
        <p
          style={{
            margin: 0,
            padding: '8px 12px 0',
            fontSize: 12.5,
            color: 'var(--txt2)',
          }}
        >
          {piso
            ? 'Una ficha por sector. TODOS los campos son obligatorios para guardar; los cambios se aplican al guardar.'
            : 'Estas fichas quedaron sin piso válido. Elíjale piso a cada una y guarde; los datos se conservan.'}
        </p>
        <div
          style={{
            padding: '10px 12px',
            overflowY: 'auto',
            overflowX: 'hidden',
            minHeight: 0,
            overscrollBehavior: 'contain',
          }}
        >
          {borrador.length > 0 && !fichaAbierta && (
            <p style={{ margin: '8px 0', fontSize: 12.5, color: 'var(--txt2)' }}>
              Mayor altura registrada:{' '}
              {arrumes.length ? `${Math.max(...arrumes).toLocaleString('es-CO')} m` : '—'}.
              {arrumes.length < borrador.length
                ? ' Faltan alturas de arrume: el máximo no es definitivo.'
                : ''}
            </p>
          )}
          {!fichaAbierta && (
            <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {borrador.map((z) => {
                const ev = evaluaciones.get(z.id);
                return (
                  <li
                    key={z.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '7px 10px',
                      border: '1px solid var(--line)',
                      borderInlineStart: '3px solid var(--rci)',
                      borderRadius: 6,
                      background: 'var(--bg3)',
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                      <b>{z.nombre.trim() || 'Zona sin nombre'}</b>
                      {ev ? <span style={{ color: 'var(--txt3)' }}> · {ev.estado}</span> : null}
                    </span>
                    <button
                      type="button"
                      style={BTN}
                      onClick={() => {
                        setAbierta(z.id);
                        setErr(null);
                      }}
                    >
                      Editar
                    </button>
                    {/* Eliminar disponible también en REASIGNAR: una ficha huérfana que ya
                        no corresponde a nada se puede quitar aquí (ped. 2026-11-27). */}
                    <button type="button" style={BTN} onClick={() => quitar(z.id)}>
                      Eliminar
                    </button>
                  </li>
                );
              })}
              {borrador.length === 0 && (
                <li style={{ padding: '8px 0', color: 'var(--txt2)', fontSize: 13 }}>
                  {piso
                    ? 'Sin zonas en este piso. Agregue una ficha por sector de almacenamiento.'
                    : 'Ninguna ficha quedó sin piso.'}
                </li>
              )}
            </ul>
          )}
          {fichaAbierta && (
            <FichaZona
              zona={fichaAbierta}
              pisos={pisos}
              muestraPiso={!piso}
              onRemove={piso ? () => quitar(fichaAbierta.id) : undefined}
              onChange={(campo, val) =>
                cambiar((prev) =>
                  prev.map((z) => {
                    if (z.id !== fichaAbierta.id || z[campo] === val) return z;
                    if (campo === 'piso') {
                      return { ...z, piso: val, zonaBaseId: undefined, personalizada: true };
                    }
                    return { ...z, [campo]: val, ...(z.zonaBaseId ? { personalizada: true } : {}) };
                  }),
                )
              }
            />
          )}
          {err ? (
            <p role="alert" style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--err)' }}>
              {err}
            </p>
          ) : null}
          {confirma ? (
            <div
              role="alert"
              style={{
                margin: '10px 0 0',
                padding: '8px 10px',
                border: '1px solid rgba(224,164,0,.55)',
                borderRadius: 6,
                background: 'rgba(224,164,0,.12)',
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 12.5 }}>¿Descartar los cambios sin guardar?</span>
              <button
                type="button"
                style={{ ...BTN, marginLeft: 'auto' }}
                onClick={() => {
                  setConfirma(false);
                  onClose();
                }}
              >
                Descartar
              </button>
              <button type="button" style={BTN_PRIMARIO} onClick={() => setConfirma(false)}>
                Seguir editando
              </button>
            </div>
          ) : null}
        </div>
        {/* Acciones siempre visibles (fuera de la zona que se desplaza). */}
        <div
          style={{
            display: 'flex',
            gap: 8,
            justifyContent: 'flex-end',
            padding: '8px 12px',
            borderTop: '1px solid var(--line)',
          }}
        >
          {!fichaAbierta && piso ? (
            <button
              type="button"
              style={{ ...BTN, marginRight: 'auto', opacity: puedeAgregar ? 1 : 0.45 }}
              disabled={!puedeAgregar}
              title={
                puedeAgregar
                  ? 'Nueva ficha de zona en este piso'
                  : 'Active EDITAR en la tabla de pisos para agregar zonas'
              }
              onClick={agregar}
            >
              Agregar zona
            </button>
          ) : null}
          {fichaAbierta ? (
            <button
              type="button"
              style={{ ...BTN, marginRight: 'auto' }}
              onClick={() => setAbierta(null)}
            >
              Volver a la lista
            </button>
          ) : null}
          <button type="button" style={BTN} onClick={cerrar}>
            Cancelar
          </button>
          {/* Guardar visible TAMBIÉN mientras se edita una ficha: valida las alturas y escribe
              el conjunto sin volver a la lista. En singular si se está creando UNA zona. */}
          <button type="button" style={BTN_PRIMARIO} onClick={guardar}>
            {fichaAbierta ? 'Guardar zona' : 'Guardar zonas'}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
export default RCIStorageZonesModal;
