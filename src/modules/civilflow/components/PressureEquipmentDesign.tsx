/** Diseño de ep (Equipo de Presión): datos de entrada, cálculo de la demanda y verificación
 *  del sistema de bombeo. Ej: ajustar la presión mínima del sistema recalcula el ep necesario. */
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import PageNav from './PageNav.tsx';
import EPInputPage from './ep/EPInputPage.tsx';
import EPVerificationPage from './ep/EPVerificationPage.tsx';
import EPInputToolbar from './ep/EPInputToolbar.tsx';
import EPInputModals from './ep/EPInputModals.tsx';
import { EP_APARATOS, apLim } from './ep/epAparatos.ts';
import { usePersistedState } from '../../../hooks/usePersistedState.ts';
import { useDebouncedEffect } from '../../../hooks/useDebouncedEffect.ts';
import { useProyecto } from '../context/ProjectContext.tsx';
import { perfilDe } from '../constants/countryStandards';
import type { EPData } from './ep/EPShared';
import { EP_DEFAULTS } from './ep/EPShared';
import { type EpUn } from './ep/epUnidades.ts';
import { getActiveProyectoId } from '../services/storageService.ts';
import { guardaConReintento } from '../../../utils/saveToCloud.ts';
import { loadEpDatos, saveEpDatos } from '../services/epService.ts';
import { calcEpc } from './ep/epAdapter.ts';

/** Página de cada dato. En cisterna la potencia se edita en Control y tanque. */
const CAMPO_PAGINA: Record<string, number> = {
  qac: 0,
  hfac: 0,
  pred: 0,
  pmin: 0,
  pmax: 0,
  zbomba: 0,
  ztop: 0,
  poffmax: 0,
  apsel: 0,
  nt: 0,
  nr: 0,
  margen: 0,
  dif: 0,
  qminp: 0,
  ciclos: 0,
  etab: 0,
  etam: 0,
  fs: 0,
  vsuc: 0,
  vimp: 0,
  mat: 0,
  diametros: 0,
  npshr: 0,
  potMaxCurva: 0,
  tanqueSel: 0,
  opMin: 0,
  'cis-hu': 0,
  diasauto: 0,
  vincendio: 0,
  zcis: 0,
  hfcis: 0,
  'cis-qa': 0,
};
/** Campo de incidencia → fragmento del aria-label del control a enfocar. */
const CAMPO_ARIA: Record<string, string> = {
  qac: 'Caudal de diseño',
  hfac: 'Pérdidas de carga en la red',
  pred: 'Presión en la succión',
  pmin: 'Presión mínima del aparato',
  pmax: 'Presión máxima del sistema',
  zbomba: 'Cota de la descarga',
  ztop: 'Cota del aparato crítico',
  poffmax: 'Presión de parada máxima admisible',
  nt: 'Bombas en trabajo',
  nr: 'Bombas en reserva',
  margen: 'Margen sobre la presión mínima',
  dif: 'Banda de control del variador',
  qminp: 'Caudal mínimo de parada',
  ciclos: 'Arranques por hora máximos',
  etab: 'Eficiencia de la bomba',
  etam: 'Eficiencia del motor',
  fs: 'Factor de seguridad',
  vsuc: 'Velocidad de succión',
  vimp: 'Velocidad de impulsión',
  mat: 'Material de la tubería',
  diametros: 'Diámetro',
  npshr: 'NPSH requerido',
  potSel: 'Potencia comercial',
  potSelKw: 'Potencia comercial',
  potMaxCurva: 'Potencia máxima de la curva del fabricante',
  tanqueSel: 'Volumen comercial del tanque',
  opMin: 'Bombas mínimas en operación',
  'cis-hu': 'Días de autonomía',
  diasauto: 'Días de autonomía',
  vincendio: 'Reserva contra incendio',
  zcis: 'Nivel mínimo de la cisterna',
  hfcis: 'Pérdidas de carga en la succión',
  'cis-qa': 'Q acometida',
};

/** Estado EP (Equipo de Presion) sincronizado con la BD (ep_datos_proyecto, 1:1 con el proyecto) — compartido por el diseño EP (Equipo de Presion) en Redes y el esquema
 * solo-lectura en la sub-pestaña de Isometría, para que ambos vean/editen el MISMO dato. */
function useEpSincronizado(): {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  errorCarga: string | null;
} {
  const { proy } = useProyecto();
  const [ep, setEP] = usePersistedState<EPData>('ep', EP_DEFAULTS, (saved) => ({
    ...EP_DEFAULTS,
    ...(saved as Partial<EPData>),
  }));
  /** Error de lectura BD (Base de Datos): mientras exista, hydratedRef queda en false. */
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const hydratedRef = useRef(false);
  useEffect(() => {
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return;
    let cancelled = false;
    void loadEpDatos(proyectoId)
      .then((d) => {
        if (cancelled) return;
        setErrorCarga(null);
        // El loader omite las claves EPC ausentes/vacías: este spread conserva sus defaults
        // (dif, margen, usos…). Mandarlas como '' rompía el cálculo del tanque al recargar.
        if (d) setEP({ ...EP_DEFAULTS, ...d });
        else {
          // Proyecto nuevo sin datos: pmin/pmax del país (pMinRed/pMax del perfil).
          // Solo si siguen en el default — nunca se pisa lo que el usuario ya editó.
          const perfil = perfilDe(proy?.pais);
          setEP((prev) => ({
            ...prev,
            pmin: prev.pmin === EP_DEFAULTS.pmin ? String(perfil.af.pMinRed) : prev.pmin,
            pmax: prev.pmax === EP_DEFAULTS.pmax ? String(perfil.af.pMax) : prev.pmax,
          }));
        }
        hydratedRef.current = true;
      })
      .catch((e: unknown) => {
        // Fallo real de lectura: hydratedRef queda en false (autoguardado apagado, sin
        // defaults que se guarden) y la pantalla muestra el aviso. Ej: corte de red.
        if (cancelled) return;
        setErrorCarga(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [setEP, proy?.pais]);

  useDebouncedEffect(
    () => {
      if (!hydratedRef.current) return;
      const proyectoId = getActiveProyectoId();
      if (!proyectoId) return;
      // Si el guardado falla, se reintenta y se avisa: el informe PDF se genera desde la BD,
      // así que un fallo silencioso entregaba la bomba con los valores viejos.
      void guardaConReintento('equipo-presion', () => saveEpDatos(proyectoId, ep));
    },
    1200,
    [ep],
  );

  const updEP = useCallback(
    (field: keyof EPData, val: EPData[keyof EPData]) => {
      setEP((prev) => ({ ...prev, [field]: val }));
    },
    [setEP],
  );

  return { ep, updEP, errorCarga };
}

export default function PressureEquipmentDesign() {
  const [page, setPage] = useState(1);
  const { ep, updEP, errorCarga } = useEpSincronizado();
  /* Unidad de presentación del EPC (ped. usuario 2026-11-20): convierte lo que se VE en
   *  todas las páginas; el motor y la BD siguen en m.c.a. Persistida por navegador. */
  const [unidad, setUnidad] = usePersistedState<EpUn>('ep_unidad', 'mca');
  const isRed = ep.modo === 'red';
  // Los MISMOS diagnósticos del motor que gatean la memoria: la pantalla no puede callar
  // un error bloqueante que Informes sí conoce (una sola fuente).
  const alertas = useMemo(() => calcEpc(ep).alertas, [ep]);

  /* Barra superior y modales de referencia VIVEN AQUÍ (no en la página 1): deben estar en
   *  todas las páginas del EPC. Los estados de cada modal se comparten con los campos ⓘ. */
  const [impAbierto, setImpAbierto] = useState(false);
  const [apaAbierto, setApaAbierto] = useState(false);
  const [simAbierto, setSimAbierto] = useState(false);
  const [cisAbierto, setCisAbierto] = useState(false);
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [focoGuia, setFocoGuia] = useState<string | null>(null);
  const verGuia = useCallback((g: string): void => {
    setFocoGuia(g);
    setGuiaAbierta(true);
  }, []);
  const pickAparato = (i: number): void => {
    updEP('apsel', String(i));
    const lim = apLim(i);
    if (lim) updEP('pmin', String(lim.confort));
    updEP('apcrit', EP_APARATOS[i]?.nombre ?? '');
  };
  const cargarPerfil = (doc: { ts: number; datos: Record<string, number | string> }): void => {
    const d = doc.datos;
    const set = (k: keyof EPData, v: number | string): void => {
      updEP(k, typeof v === 'number' ? String(Math.round(Number(v) * 1000) / 1000) : String(v));
    };
    if (d.qac != null) set('qac', d.qac);
    if (d.hfac != null) set('hfac', d.hfac);
    if (d.pmin != null) set('pmin', d.pmin);
    if (d.pmax != null) set('pmax', d.pmax);
    if (d.zbomba != null) set('zbomba', d.zbomba);
    if (d.ztop != null) set('ztop', d.ztop);
    if (d.poffmax != null) set('poffmax', d.poffmax);
    if (d.apcrit) {
      set('apcrit', String(d.apcrit));
      const i = EP_APARATOS.findIndex((a) => a.nombre === String(d.apcrit));
      set('apsel', String(i));
    }
  };

  // «Ir al dato» (H): la incidencia sabe su campo (`go`); aquí se abre la página que lo
  // contiene y se enfoca el control por su aria-label. No modifica ningún dato.
  const irAlDato = useCallback(
    (go: string): void => {
      if (go === 'potSel' || go === 'potSelKw') setPage(isRed ? 2 : 5);
      else if (CAMPO_PAGINA[go] !== undefined) setPage(1);
      const aria = CAMPO_ARIA[go];
      if (!aria) return;
      setTimeout(() => {
        const el = document.querySelector(`[aria-label*="${aria}"]`);
        if (el instanceof HTMLElement) {
          el.scrollIntoView({ block: 'center' });
          el.focus?.();
        }
      }, 60);
    },
    [isRed],
  );

  const pages = useMemo(() => {
    const entrada = {
      t: 'Datos y equipo',
      icon: '/iconos_civilflow/diseno_redes/general/datos_de_entrada.webp',
      c: (
        <EPInputPage
          ep={ep}
          updEP={updEP}
          unidad={unidad}
          onVerGuia={verGuia}
          onImportar={() => setImpAbierto(true)}
          onCisterna={() => setCisAbierto(true)}
        />
      ),
    };
    const cisterna = {
      t: 'Cisterna',
      icon: '/iconos_civilflow/diseno_redes/equipos/succion_cisterna.webp',
      c: (
        <EPVerificationPage
          section="cisterna"
          ep={ep}
          updEP={updEP}
          unidad={unidad}
          onGo={irAlDato}
        />
      ),
    };
    return [
      entrada,
      // Cisterna: página propia en modo cisterna (6 vistas); en red se omite (5 vistas).
      ...(!isRed ? [cisterna] : []),
      {
        t: 'Hidráulica y potencia',
        icon: '/iconos_civilflow/diseno_redes/general/datos_de_entrada.webp',
        c: (
          <EPVerificationPage
            section="params"
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            onGo={irAlDato}
          />
        ),
      },
      {
        t: 'Diámetros y montaje',
        icon: '/iconos_civilflow/diseno_redes/equipos/diametros_velocidades.webp',
        c: (
          <EPVerificationPage
            section="diametros"
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            onGo={irAlDato}
          />
        ),
      },
      {
        t: 'Control y tanque',
        icon: '/iconos_civilflow/diseno_redes/equipos/setpoint_tanque.webp',
        c: (
          <EPVerificationPage
            section="control"
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            onGo={irAlDato}
          />
        ),
      },
      {
        t: 'Verificaciones',
        icon: '/iconos_civilflow/diseno_redes/general/datos_de_entrada.webp',
        c: (
          <EPVerificationPage
            section="checks"
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            onGo={irAlDato}
          />
        ),
      },
    ];
  }, [ep, updEP, unidad, isRed, verGuia, irAlDato]);

  const pagina = Math.min(page, pages.length);

  return (
    <div
      className="fu"
      style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minHeight: 0 }}
    >
      {/* Fallo real de lectura: aviso visible, jamás defaults editables que el autoguardado
       *  pudiera pisar sobre el diseño guardado. Ej: corte de red al abrir la pantalla. */}
      {errorCarga ? (
        <div role="alert" style={{ padding: 12, color: 'var(--txt2)', fontSize: 13 }}>
          No se pudo cargar el diseño guardado ({errorCarga}). Reintente al reabrir la pantalla;
          mientras tanto no se guardará nada.
        </div>
      ) : null}
      <PageNav
        page={pagina}
        setPage={setPage}
        total={pages.length}
        color="var(--ep)"
        labels={pages.map((p) => p.t)}
      />
      {/* Barra común a TODAS las páginas (modo, guía, aparatos, simbología, unidades),
          debajo de la sección de páginas. */}
      <EPInputToolbar
        isRed={isRed}
        updEP={updEP}
        unidad={unidad}
        setUnidad={setUnidad}
        onGuia={() => setGuiaAbierta(!guiaAbierta)}
        onAparatos={() => setApaAbierto(true)}
        onSimbologia={() => setSimAbierto(true)}
      />
      {alertas.length > 0 ? (
        <div
          aria-live="polite"
          aria-label="Diagnósticos del cálculo EPC"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
            maxHeight: 132,
            overflowY: 'auto',
            padding: '2px 4px',
            fontSize: 12,
            lineHeight: 1.35,
          }}
        >
          {alertas.map((a, i) => (
            <div
              key={`${a.tipo}-${i}`}
              style={{
                color:
                  a.tipo === 'er' ? 'var(--err)' : a.tipo === 'wa' ? 'var(--warn)' : 'var(--txt4)',
              }}
            >
              <b>
                {a.tipo === 'er'
                  ? '✗ No cumple'
                  : a.tipo === 'wa'
                    ? '⚠ Advertencia'
                    : 'ℹ Recomendación'}
                :
              </b>{' '}
              {a.msg}
              {a.h.length > 0 ? <span className="ep-dim"> {a.h.join(' · ')}</span> : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="cf-network-sheet" style={{ padding: 6 }}>
        {pages[pagina - 1].c}
      </div>
      <EPInputModals
        ep={ep}
        updEP={updEP}
        isRed={isRed}
        impAbierto={impAbierto}
        apaAbierto={apaAbierto}
        simAbierto={simAbierto}
        cisAbierto={cisAbierto}
        guiaAbierta={guiaAbierta}
        focoGuia={focoGuia}
        setFocoGuia={setFocoGuia}
        cargarPerfil={cargarPerfil}
        pickAparato={pickAparato}
        onCerrarImp={() => setImpAbierto(false)}
        onCerrarApa={() => setApaAbierto(false)}
        onCerrarSim={() => setSimAbierto(false)}
        onCerrarCis={() => setCisAbierto(false)}
        onCerrarGuia={() => setGuiaAbierta(false)}
      />
    </div>
  );
}
