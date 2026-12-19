/** Extractor RCI (Red Contra Incendio): convierte los trazos dibujados al estado del motor
 *  (parte gris con candado) y conserva lo amarillo digitado al re-exportar, por id estable. Ej:
 *  mezclarOverrides(gris, prev).estado.redes['7'].ramales[0].fluyen === 3 conserva lo digitado. */
/* Detalle del extractor (contrato de ids y orden):
 * extraerGris lee por piso el doc de trazos (el que vive en TRAZOS_PREFIX + plano.id; el
 * consumidor UI lo carga como hace GasDesign: loadFromStorage(TRAZOS_PREFIX + plano.id) y
 * filtra net === 'rci' && tipo !== 'tributario' en ramales, net === 'rci' && tipo === 'montante'
 * en bajantes) y arma, para cada piso con trazos RCI: ramales y tramos EN EL ORDEN DEL DIBUJO
 * (el primero es el más remoto — regla HU), nombres generados R1…/T1…, ids ESTABLES
 * "<planId>|<idTrazo>" (renombrar en el dibujo cambia code, no id), nudos A, B, C… desde lo
 * más remoto hasta la derivación (última letra, donde conecta el montante), el tramo hacia la
 * derivación con L = planta + bajada (techo − altDeriv) y sus 2 codos, y los rociadores
 * dibujados por ramal. La red se guarda bajo la clave del planId (id estable del piso); el
 * amarillo de la tipología/clasificación decide después qué red usa cada tipología.
 * mezclarOverrides(gris, prev) re-arma el estado completo: lo gris se re-extrae (geometría) y
 * lo amarillo sobrevive POR ID ESTABLE (nunca por nombre — renombrar en el plano no pierde
 * datos), incluidas las claves de red que la UI edita (raiz, zRam, cotas de nudos) y el orden
 * manual de los ramales. Todo id del prev que quede sin dueño en el gris se reporta en
 * `huerfanos` (con sus datos, para que la UI avise y permita rescatarlo) — jamás se borra en silencio.
 * Simplificaciones Fase 1 (documentadas): techo 5.30 m por defecto (la tipología lo pasará vía
 * opciones.techo); el tronco es lineal (si se ramifica se toma la ruta más larga y se avisa);
 * un ramal se conecta donde su punta toca el tronco, o hereda el nudo del ramal ya conectado
 * con el que toca (cadena ramal→ramal); la tee con giro la lleva el elemento ENTRANTE al nudo
 * (su flujo gira) salvo que el dibujo ya traiga una tee en ese vértice; la derivación no lleva
 * auto-tee; el piso se exporta SIEMPRE que tenga trazos — sin montante conectado la red sale
 * con raíz vacía (los avisos de conexión los pone computeRed al calcular) y el ramal marcado
 * «ramal final de derivación» aporta su fila R garantizada (≥1 codo 90° y ≥1 tee). */

import { ESP_DEF, type EspAcc } from '../../lib/rci/tables.ts';
import type { MontCfg, MontanteCfg, PisoRow, RciState, Red } from '../../lib/rci/types.ts';
import type { DrawingData } from '../drawingSyncTypes.ts';
import { extraerRedDePiso, TECHO_DEF } from './ExtractNetwork.ts';
import { conjuntoCodigosEsp } from './extractNetwork/puras.ts';
import type { AvisoRci } from './ExtractNetwork.ts';
import type { GrisRci, MontDibujo } from './mergeNetworkEdits.ts';

export type { AvisoRci } from './ExtractNetwork.ts';
export { mezclarOverrides, RCI_FORMAT_VERSION } from './mergeNetworkEdits.ts';
export type { GrisRci, HuerfanoRci, MezclaRci, MontDibujo } from './mergeNetworkEdits.ts';

/** Un piso del proyecto con sus trazos: el consumidor lee el doc del storage
 *  (`TRAZOS_PREFIX + planId`) y pasa { id, label, npt } reales del plano. */
export interface PisoRciFuente {
  /** Id del plano: la identidad ESTABLE del piso (renombrar el piso no la cambia). */
  planId: string;
  /** Nombre real del piso (el que muestra el proyecto). */
  label: string;
  /** NPT (Nivel de Piso Terminado) del piso, en m. */
  npt: number;
  /** Doc de trazos del piso (crudo, tal como lo devuelve loadFromStorage). */
  doc: DrawingData | null;
}

/** Opciones de extracción: la tipología (fase siguiente) pasará aquí su techo real. */
interface OpcionesExtract {
  /** Altura del techo en m sobre el NPT (Nivel de Piso Terminado); 5.3 por defecto en Fase 1. */
  techo?: number;
  /** Catálogo de especiales del proyecto (RciState.esp): sus códigos personalizados también
   *  se cuentan desde las marcas accMed del dibujo (H-02). Sin él solo cuentan los estándar. */
  catalogoEsp?: readonly EspAcc[];
}

/** Extrae la parte "gris con candado" del estado RCI (Red Contra Incendio) desde los trazos dibujados de cada piso.
 *  Ej: extraerGris([{ planId: '7', label: 'P1', npt: 0, doc }]).estado.redes['7'].ramales[0].dib = 5. */
export function extraerGris(pisos: readonly PisoRciFuente[], opciones?: OpcionesExtract): GrisRci {
  const techo = opciones?.techo ?? TECHO_DEF;
  const codigosEsp = opciones?.catalogoEsp ? conjuntoCodigosEsp(opciones.catalogoEsp) : undefined;
  const avisos: AvisoRci[] = [];

  /* Pisos: uno por plano, ordenados por NPT (el motor los agrupa y calcula en ese orden).
     La SALIDA nace 'Ninguna': ninguna info de gabinetes sale del dibujo (ped. usuario
     2026-12-10) — la define el diseñador en Pisos del edificio; el visor solo avisa en
     su franja S/L si falta dibujar el gabinete de un piso con salida definida. */
  const filasPiso: (PisoRow & { planId: string })[] = pisos
    .map((p) => ({
      nombre: p.label,
      npt: p.npt,
      planId: p.planId,
      uso: '',
      planta: '',
      pisoTipo: '',
      riesgo: '',
      sistema: '',
      htecho: '',
      qr: '',
      constr: '',
      techoIncl: '',
      ocultoComb: '',
      K: '',
      S: '',
      L: '',
      salida: 'Ninguna',
      tip: 'auto',
    }))
    .sort((a, b) => a.npt - b.npt);
  const idxPorPlanId = new Map<string, number>();
  filasPiso.forEach((f, i) => idxPorPlanId.set(f.planId, i));

  /* Redes: una por piso con trazos RCI, bajo la clave del planId (id estable del piso).
     El montante activo (Fase 1) = el del primer piso con red extraída. */
  const redes: Record<string, Red> = {};
  const montantes: MontanteCfg[] = [];
  let mont: MontCfg = {
    mat: '',
    dn: '',
    hS: '',
    hD: '',
    zBase: '',
    holgura: '',
    cuarto: [],
  };
  let montDibujo: MontDibujo = { mat: null, dn: null, altDeriv: null };
  for (const piso of pisos) {
    const rdp = extraerRedDePiso(piso, techo, avisos, codigosEsp);
    if (!rdp.red) continue;
    redes[piso.planId] = rdp.red;
    const idx = idxPorPlanId.get(piso.planId);
    /* Piso sin montante conectado (la red se exporta sin raíz): nada que listar — un
       montante con nombre vacío sería una fila fantasma en la pestaña Montantes. */
    if (!rdp.idMont) continue;
    montantes.push({
      id: `${piso.planId}|${rdp.idMont}`,
      nombre: rdp.nombreMont,
      pisos: idx === undefined ? [] : [idx],
    });
    if (montantes.length === 1) {
      mont = {
        mat: rdp.matMont || '',
        dn: rdp.dnMont || '',
        hS: '',
        hD: rdp.altDeriv ?? '',
        zBase: '',
        holgura: '',
        cuarto: [],
      };
      montDibujo = { mat: rdp.matMont || null, dn: rdp.dnMont || null, altDeriv: rdp.altDeriv };
    }
  }
  return {
    estado: estadoVacio(filasPiso, redes, montantes, mont),
    montDibujo,
    avisos,
  };
}

/** Estado completo con lo gris lleno y lo amarillo en vacíos (lo rellena el diseñador o el merge). */
function estadoVacio(
  filasPiso: (PisoRow & { planId: string })[],
  redes: Record<string, Red>,
  montantes: MontanteCfg[],
  mont: MontCfg,
): RciState {
  return {
    meta: { proyecto: '', pais: '', ciudad: '', disenador: '', revision: '' },
    local: {
      codLocal: '',
      ocupLocal: '',
      exigeRoc: '',
      refRoc: '',
      exigeSP: '',
      refSP: '',
      adopNac: '',
      normElec: '',
      reqSismo: '',
      normSis: '',
      parSismo: '',
      zonaSis: '',
      cp: '',
      losaRestr: '',
    },
    clas: {
      almacen: '',
      arrumeH: '',
      riesgo: '',
      sistema: '',
      qr: '',
      htecho: '',
      constr: '',
      techoIncl: '',
      ocultoComb: '',
    },
    roc: { K: '', Pmin: '', S: '', L: '', Dmuro: '' },
    tub: { Vmax: '', Pcomp: '' },
    mang: { mangBomba: '', mangTanque: '', duracion: '' },
    sp: { clase: '', num: '', rociado: '', diam: '', zMinSalida: '' },
    bomba: {
      margen: '',
      qrManual: '',
      fchurn: '',
      etaN: '',
      eta150: '',
      fs: '',
      zFondo: '',
      hmin: '',
      hmax: '',
      matSuc: '',
      dnSuc: '',
      lSuc: '',
      c90: '',
      tee: '',
      comp: '',
      chq: '',
      altitud: '',
      patmManual: '',
      tagua: '',
      npshr: '',
      margenNpsh: '',
      qjockey: '',
    },
    tanque: { vextra: '', vconsumo: '' },
    sia: {
      n: '',
      entradas: '',
      rosca: '',
      npt: '',
      h: '',
      mat: '',
      dn: '',
      L: '',
      c90: '',
      tee: '',
      chq: '',
      cierre: '',
      drenaje: '',
      hidrante: '',
    },
    inf: { secs: {}, matricula: '', revs: [] },
    montantes,
    redes,
    mont,
    esp: ESP_DEF(),
    pisos: {
      zBomba: '',
      activa: '',
      rep: {},
      estado: {},
      gen: { sot: 0, pis: filasPiso.length, h: 3, hs: 3, z1: 0 },
      rows: filasPiso,
    },
    notas: '',
  };
}
