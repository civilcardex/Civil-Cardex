// Memoria de equipos para la exportación (split bomba/ep): Bomba AR vive en bombaMemoria.ts,
// Equipo de Presión aquí. Re-exports intactos — los consumidores no cambiaron.
import type { MemoriaTable } from './exportReportFinal.ts';
import { loadFromStorage } from '../services/storageService.ts';
import { fmt as f2 } from './formatUtils.ts';
import { EP_DEFAULTS, type EPData } from '../components/ep/EPShared';
import { estadoTanque } from '../components/ep/epTank.ts';
import { calcEpc } from '../components/ep/epAdapter.ts';
import { perfilDe } from '../constants/countryStandards';
import { fmtGuion } from './formatUtils.ts';
import { construirTablasDiametrosEP } from './pressureEquipmentTables.ts';

export { computeBombaTables, bombaAlertas } from './pumpReport.ts';

const or = (v: string | number | undefined | null): string =>
  v === '' || v == null ? '—' : String(v);

/** Física ep: UN solo motor (calcEpc/epEngine — el de la pestaña). Sin cálculo paralelo:
 *  pantalla, verificaciones, resumen y memoria leen el mismo resultado. */
function epCalc(ep: EPData) {
  return calcEpc({ ...EP_DEFAULTS, ...ep });
}

/** Tablas de la memoria del ep: lee el ep guardado y formatea el resultado del motor único. */
export function computeEpTables(pais?: string): MemoriaTable[] {
  const ep = loadFromStorage<EPData | null>('ep', null);
  if (!ep) return [];
  const perfil = perfilDe(pais);
  const c = epCalc(ep);
  const estadoAdoptado = estadoTanque(c);
  const isRed = c.isRed;
  const nt = c.nt;
  const nr = c.nr;
  const ntot = c.ntot;
  const ciclos = c.ciclos;
  const fmtHp = fmtGuion(true, 3);
  const fmtBar = fmtGuion(false);
  const fmtLps = fmtGuion(true, 3);
  const fmtM3h = fmtGuion();
  const fmtGpm = fmtGuion(true, 1);
  const fmtMca = fmtGuion(false);
  const fmtL = fmtGuion(true, 1);
  const fmtW = (v: number) => (v > 0 ? v.toFixed(0) : '—');
  const pmaxCmp = c.poffmax != null ? c.poffmax : c.pmax;

  const caudalesDiseno: MemoriaTable = {
    title: 'Equipo presión — caudales de diseño',
    headers: ['Parámetro', 'Valor', 'Ud.', 'Comentario / Referencia'],
    rows: [
      [
        'Caudal diseño AF (red agua fría)',
        or(ep.qac),
        'L/s',
        'Hunter / RAS 2000 — Caudal probable de la red de agua fría (Qd del equipo)',
      ],
      [
        'Caudal diseño ACS (red agua caliente)',
        or(ep.qasc),
        'L/s',
        'Escenario ACS separado: no se suma al Qd del equipo',
      ],
    ],
  };

  const presionesCotas: MemoriaTable = {
    title: 'Equipo presión — presiones y cotas',
    headers: ['Parámetro', 'Valor', 'Ud.', 'Comentario / Referencia'],
    rows: [
      ...(isRed
        ? [['Presión acometida (red pública en entrega)', or(ep.pred), 'm.c.a.', 'Medida en campo']]
        : []),
      ['Presión mínima punto crítico', or(ep.pmin), 'm.c.a.', perfil.refPmin],
      ['Presión máxima sistema', or(ep.pmax), 'm.c.a.', perfil.refPmax],
      ['Cota bomba', or(ep.zbomba), 'm', 'Nivel de instalación del equipo'],
      ['Cota punto más desfavorable', or(ep.ztop), 'm', 'Levantamiento topográfico o planos'],
    ],
  };

  const perdidasCarga: MemoriaTable = {
    title: 'Equipo presión — pérdidas de carga',
    headers: ['Parámetro', 'Valor', 'Ud.', 'Comentario / Referencia'],
    rows: [
      ['Pérdidas red AF', or(ep.hfac), 'm.c.a.', 'Darcy-Weisbach'],
      ['Pérdidas red ACS', or(ep.hfacs), 'm.c.a.', 'Escenario ACS separado'],
      [
        'Pérdidas cuarto de bombas',
        fmtMca(c.hfotros),
        'm.c.a.',
        c.hfauto
          ? 'Método K con accesorios del esquema sugerido (+10 % tramos)'
          : 'Digitada por el usuario (total histórico: se usa una vez en la HMT)',
      ],
      ...(c.hfauto
        ? c.HC.p.map(
            ([nombre, v]) =>
              [
                `  · ${nombre}`,
                fmtMca(v),
                'm.c.a.',
                'Camino activo por bomba (no se suman ramas en paralelo)',
              ] as [string, string, string, string],
          )
        : []),
      ...(isRed
        ? []
        : [
            [
              'Pérdidas de succión Hf_suc (cisterna)',
              or(ep.hfcis),
              'm.c.a.',
              'Fondo de cisterna → bomba',
            ],
          ]),
    ],
  };

  const configBombas: MemoriaTable = {
    title: 'Equipo presión — configuración de bombas',
    headers: ['Parámetro', 'Valor'],
    rows: [
      ['Bombas en trabajo', or(ep.nt)],
      ['Bombas en reserva', or(ep.nr)],
      ['Total bombas', String(ntot)],
      ['Caudal por bomba Qb', fmtLps(c.qb)],
    ],
  };

  const paramsEquipo: MemoriaTable = {
    title: 'Equipo presión — parámetros del equipo (datos del fabricante)',
    headers: ['Parámetro', 'Valor', 'Unidad'],
    rows: [
      ['Eficiencia bomba (η_b)', or(ep.etab), 'dec'],
      ['Eficiencia motor (η_m)', or(ep.etam), 'dec'],
      ['Factor de seguridad potencia', or(ep.fs), 'dec'],
      ['Justificación del factor', c.fsJust || '—', ''],
      [
        'Margen ya incluido por el fabricante',
        c.fsAplicado ? 'No (se aplica)' : 'Sí (no se duplica)',
        '',
      ],
      [
        'Serie comercial del motor',
        c.potSerie === 'iec' ? 'IEC (placa en kW)' : 'NEMA (placa en HP)',
        '',
      ],
      ['Modelo de bomba (fabricante)', c.modBomba || 'sin ficha: predimensionamiento', ''],
      [
        'Máx. potencia al eje de la curva',
        c.potMaxCurvaHp == null ? 'sin dato' : f2(c.potMaxCurvaHp),
        'HP',
      ],
      [
        'Cobertura de la potencia máxima declarada',
        c.curvaEstado === 'cumple'
          ? '✓ cubre'
          : c.curvaEstado === 'no-cumple'
            ? '✗ no cubre'
            : 'pendiente',
        '',
      ],
      [
        'Peor caso en paralelo (predim.)',
        c.opMin != null && c.opPeor
          ? `${c.opPeor.n} bomba(s): ${f2(c.opPeor.pinsHp)} HP`
          : 'operación normal',
        '',
      ],
      ['Ciclos/hora (n)', `${or(ep.ciclos)} (${ciclos > 20 ? 'No O.K.' : 'OK'})`, 'arr/h'],
      ['Fracción útil tanque (α)', c.alfa > 0 ? c.alfa.toFixed(4) : '—', 'dec (Boyle, calculada)'],
      ['Velocidad succión (V_suc)', or(ep.vsuc), 'm/s'],
      ['Velocidad impulsión (V_imp)', or(ep.vimp), 'm/s'],
    ],
  };

  const alturaManometrica: MemoriaTable = {
    title: `Equipo presión — altura manométrica total (${isRed ? 'succión directa' : 'succión desde cisterna'})`,
    headers: ['Parámetro', 'Valor', 'Unidad'],
    rows: [
      ['Desnivel geométrico', `${c.hgOk ? '✓' : '✗'} ${f2(c.hg)}`, 'm.c.a.'],
      ['Pérdidas red AF (Hf_ac)', `${c.hfac > 0 ? '✓' : '✗'} ${f2(c.hfac)}`, 'm.c.a.'],
      ['Pérdidas cuarto de bombas', `${f2(c.hfotros)}`, 'm.c.a.'],
      ...(!isRed ? [['Pérdidas de succión Hf_suc', `${f2(c.hfcis)}`, 'm.c.a.']] : []),
      ['Presión mínima punto crítico', `${c.pminOk ? '✓' : '✗'} ${f2(c.pmin)}`, 'm.c.a.'],
      ...(isRed
        ? [['Presión disponible acometida', `${c.predOk ? '✓' : '✗'} ${f2(c.pred)}`, 'm.c.a.']]
        : []),
      ['Altura manométrica total HMT', `${c.hmtOk ? '✓' : '✗'} ${f2(c.HMT)}`, 'm.c.a.'],
      [
        'Verificación presión máxima del sistema',
        c.alertaPmax
          ? `⚠ parada ${f2(c.poffMca)} > máxima ${f2(pmaxCmp)}`
          : '✓ parada dentro del límite',
        'm.c.a.',
      ],
    ],
  };

  const potenciaBomba: MemoriaTable = {
    title: 'Equipo presión — potencia de la bomba',
    headers: ['Parámetro', 'Valor', 'Ud.'],
    rows: [
      ['Potencia hidráulica por bomba', fmtW(c.phid), 'W'],
      ['Potencia al eje por bomba', fmtW(c.Pfreno_w), 'W'],
      ['Potencia al eje por bomba', fmtHp(c.Pfreno_hp), 'HP'],
      [
        'Potencia mecánica de diseño por bomba (eje × FS)',
        c.Pins_hp > 0 ? `${f2(c.Pins_hp)} HP / ${c.Pins_kw > 0 ? f2(c.Pins_kw) : '—'} kW` : '—',
        '',
      ],
      ['Entrada eléctrica del motor por bomba', fmtW(c.Pelec_w), 'W'],
      ['Entrada eléctrica del motor por bomba', c.Pelec_kw > 0 ? f2(c.Pelec_kw) : '—', 'kW'],
      [
        `Requisito de selección (${c.potSerie === 'iec' ? 'IEC' : 'NEMA'})`,
        c.potSerie === 'iec' ? f2(c.potReqKw) : f2(c.Pins_hp),
        c.potSerie === 'iec' ? 'kW' : 'HP',
      ],
      [
        `Potencia sugerida (${c.potSerie === 'iec' ? 'IEC' : 'NEMA'})`,
        c.potSerie === 'iec' ? f2(c.potSugKw) : f2(c.potSugHp),
        c.potSerie === 'iec' ? 'kW' : 'HP',
      ],
      [
        'Potencia comercial seleccionada',
        c.potSerie === 'iec'
          ? `${f2(c.potComKw)} kW (${f2(c.nemaSel)} HP)`
          : `${c.nemaSel} HP (${f2(c.potComKw)} kW)`,
        '',
      ],
      ['Origen de la potencia comercial', c.potOrigen === 'manual' ? 'Manual' : 'Automática', ''],
      [
        'Margen de la placa sobre el requisito',
        `${c.pComercialOk ? '+' : ''}${c.margenPct.toFixed(1)}%`,
        '%',
      ],
      [
        'Verificación potencia comercial',
        c.potFueraCatalogo
          ? '✗ Fuera de catálogo'
          : c.pComercialOk
            ? '✓ Adecuada'
            : '✗ Insuficiente',
        '',
      ],
      ['Demanda mecánica en servicio (× nt)', f2(c.potSvcHpTot), 'HP'],
      ['Placa instalada total (× todas)', f2(c.potInstHpTot), 'HP'],
      ['Demanda eléctrica simultánea en servicio', f2(c.peleKwSvcTot), 'kW'],
      ['Factor de seguridad aplicado', `${or(ep.fs)}${c.fsJust ? ' — ' + c.fsJust : ''}`, 'dec'],
      [
        'Potencia máxima declarada al eje',
        c.curvaEstado === 'cumple'
          ? `✓ cubre ${f2(c.potMaxCurvaHp ?? 0)} HP`
          : c.curvaEstado === 'no-cumple'
            ? `✗ no cubre ${f2(c.potMaxCurvaHp ?? 0)} HP`
            : 'pendiente (sin ficha)',
        '',
      ],
      ['Selección', 'Predimensionamiento · operación pendiente de verificar', ''],
    ],
  };

  const caudales: MemoriaTable = {
    title: 'Equipo presión — caudales',
    headers: ['Parámetro', 'Valor', 'Ud.'],
    rows: [
      ['Qd = Qac', fmtLps(c.Qd), 'L/s'],
      ['Qd en m³/h', fmtM3h(c.Qm3h), 'm³/h'],
      ['Qd en GPM', fmtGpm(c.Qgpm), 'GPM'],
      ['Qb = Qd / Nt', fmtLps(c.Qb), 'L/s'],
    ],
  };

  const setpointTanque: MemoriaTable = {
    title: 'Equipo presión — setpoint y tanque hidroneumático',
    headers: ['Parámetro', 'Valor', 'Unidad', 'Fórmula'],
    rows: [
      [
        'Presión de arranque',
        fmtMca(c.Pon),
        'm.c.a.',
        'P mín. descarga + margen, redondeado hacia arriba',
      ],
      ['Presión de paro', fmtMca(c.Poff), 'm.c.a.', 'P_arranque + banda de control'],
      ['Presión de arranque en bar', fmtBar(c.Pon_bar), 'bar', 'P_arranque × 0,0980665'],
      ['Presión de paro en bar', fmtBar(c.Poff_bar), 'bar', 'P_paro × 0,0980665'],
      ['Precarga de nitrógeno N₂', fmtBar(c.PN2_bar), 'bar', 'P_precarga = % × P_arranque'],
      ['Volumen útil Vu', fmtL(c.Vu), 'L', 'Vu = Qmín × Tc / 4'],
      [
        'Volumen total tanque Vt',
        estadoAdoptado === 'Sin determinar' ? '—' : fmtL(c.vtk),
        'L',
        'Vt = Vu / α (Boyle)',
      ],
      [
        'Volumen adoptado',
        estadoAdoptado === 'Sin determinar' ? '—' : fmtL(c.Vt),
        'L',
        c.tanqueSel > 0 ? 'Tanque comercial elegido' : 'Mínimo calculado',
      ],
      [
        'Volumen útil disponible del adoptado',
        estadoAdoptado === 'Sin determinar' ? '—' : fmtL(c.vuDisp),
        'L',
        'α × volumen adoptado',
      ],
      ['Verificación del tanque', estadoAdoptado, '', ''],
      ['Arranques por hora máximos', or(ep.ciclos), 'arr/h — máximo del motor/variador'],
    ],
  };

  const [diametrosUsuario, diametrosNominales] = construirTablasDiametrosEP(c);

  const especTecnica: MemoriaTable = {
    title: 'Equipo presión — especificación técnica del equipo',
    headers: ['Parámetro', 'Valor'],
    rows: [
      ['Caudal nominal', `${fmtLps(c.Qd)} L/s = ${fmtM3h(c.Qm3h)} m³/h = ${fmtGpm(c.Qgpm)} GPM`],
      ['Altura manométrica total', `${fmtMca(c.HMT)} m.c.a. = ${fmtBar((c.HMT * 9.81) / 100)} bar`],
      [
        'Configuración de bombas',
        `${ntot} uds: ${nt} trabajo + ${nr} reserva · Qb = ${fmtLps(c.Qb)} L/s c/u`,
      ],
      [
        'Potencia comercial',
        `${c.potSerie === 'iec' ? 'IEC' : 'NEMA'}: ${c.potSerie === 'iec' ? f2(c.potComKw) + ' kW' : c.nemaSel + ' HP'} (calc: ${c.Pins_hp > 0 ? f2(c.Pins_hp) : '—'} HP)${c.predimensionamiento ? ' · predimensionamiento' : ''}`,
      ],
      ['Setpoint P_arranque / P_paro', `${fmtBar(c.Pon_bar)} / ${fmtBar(c.Poff_bar)} bar`],
      [
        'Tanque acumulador',
        `${estadoAdoptado === 'Sin determinar' ? '—' : fmtL(c.Vt)} L · Precarga N₂ = ${fmtBar(c.PN2_bar)} bar`,
      ],
      ['DN succión / impulsión', `DN ${c.dnSuc.dn} / DN ${c.dnImp.dn} mm (${c.matNombre})`],
      ['Control', `VFD × ${ntot} · Transductor 4–20 mA · PLC/SCADA`],
      ['Normas', 'NTC 1500:2018 · RAS 2000 Tít. B · NSR-10 Tít. H · NFPA 20'],
    ],
  };

  return [
    caudalesDiseno,
    presionesCotas,
    perdidasCarga,
    configBombas,
    paramsEquipo,
    alturaManometrica,
    potenciaBomba,
    caudales,
    setpointTanque,
    diametrosUsuario,
    diametrosNominales,
    especTecnica,
  ];
}

/** Alertas ep (Equipo de Presion) del resumen: los ERRORES BLOQUEANTES del motor único
 *  (los mismos que ve la pantalla). Las advertencias y recomendaciones NO impiden emitir.
 *  Ej: NPSH insuficiente → ['NPSH disponible …']. */
export function epAlertas(): string[] | null {
  const ep = loadFromStorage<EPData | null>('ep', null);
  if (!ep) return null;
  return epCalc(ep)
    .alertas.filter((a) => a.tipo === 'er')
    .map((a) => a.msg);
}
