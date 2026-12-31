import { expect, it } from 'vitest';
import { calcEpc, epEngineIn } from '../epAdapter.ts';
import { calcularEpc as calcularMotor } from '../epEngine.ts';
import type { EPData } from '../EPShared.tsx';
import { estadoTanque } from '../epTank.ts';
import { svgMontaje } from '../epSvgMontaje.ts';
import { MAX_BOMBAS } from '../epHydraulics.ts';

const datos = {
  modo: 'red',
  nt: '2',
  nr: '1',
  qac: '12.8',
  pmin: '7',
  ztop: '30',
  zbomba: '0',
  hfac: '12',
  pred: '10',
  qminp: '10',
  ciclos: '20',
  dif: '5',
  margen: '2',
} as EPData;

it('el tanque insuficiente bloquea el motor y los campos fuera de la vista no afectan la UI', () => {
  const auto = calcEpc(datos);
  expect(estadoTanque(auto)).toBe('Mínimo calculado');
  // La vista de 3 páginas ya no expone el tanque comercial: el adaptador ignora el dato
  // guardado para no dejar al usuario bloqueado por un campo que no puede editar.
  const legado = calcEpc({ ...datos, tanqueSel: '1' });
  expect(estadoTanque(legado)).toBe('Mínimo calculado');
  expect(legado.alertas.some((a) => a.go === 'tanqueSel')).toBe(false);
  // El motor conserva la validación cuando recibe el dato directamente.
  const corto = calcularMotor({ ...epEngineIn(datos), tanqueSel: 1 });
  expect(estadoTanque(corto)).toBe('Insuficiente');
  expect(corto.alertas.some((a) => a.tipo === 'er' && a.go === 'tanqueSel')).toBe(true);
  for (const volumen of [auto.vtk, auto.vtk + 1]) {
    const elegido = calcularMotor({ ...epEngineIn(datos), tanqueSel: volumen });
    expect(estadoTanque(elegido)).toBe('Cumple');
    expect(elegido.alertas.some((a) => a.go === 'tanqueSel')).toBe(false);
  }
  expect(estadoTanque(calcEpc({ ...datos, dif: '0' }))).toBe('Sin determinar');
});

it('un proyecto guardado con campos heredados no dispara diagnósticos invisibles', () => {
  const base = {
    ...datos,
    etab: '0.72',
    etam: '0.9',
    fs: '1.25',
  } as EPData;
  const limpio = calcEpc(base);
  const legado = calcEpc({
    ...base,
    fsJust: '',
    fsIncluido: 'true',
    modBomba: 'X-100',
    potMaxCurva: '0.01',
    opMin: '1',
    dnsuc: '999',
    dnimp: '999',
    dnBsuc: '999',
    dnBimp: '999',
    pn2Pct: '10',
    tanqueSel: '1',
    hfsuc: '50',
  });
  expect(legado.alertas).toEqual(limpio.alertas);
  expect(legado.pins).toBeCloseTo(limpio.pins, 6);
  expect(legado.dnSuc.dn).toBe(limpio.dnSuc.dn);
  expect(legado.tanqueSel).toBe(0);
});

it('los conteos usan la parte entera como V24 (parseInt) y el tope MAX_BOMBAS evita combinaciones absurdas', () => {
  // V24: parseInt('1.5') = 1 bomba de trabajo.
  const fraccion = calcEpc({ ...datos, nt: '1.5', nr: '1' });
  expect(fraccion.nt).toBe(1);
  expect(fraccion.opPuntos).toHaveLength(1);
  expect(fraccion.alertas.some((a) => a.tipo === 'er' && (a.go === 'nt' || a.go === 'nr'))).toBe(
    false,
  );
  // nt < 1 se diagnostica en el motor (el adaptador ya lo lleva a 1 como en 374).
  const cero = calcularMotor({ ...epEngineIn(datos), nt: 0, nr: 1 });
  expect(cero.alertas.some((a) => a.tipo === 'er' && a.go === 'nt')).toBe(true);
  expect(cero.opPuntos).toHaveLength(1);
  // Casos fuera de rango siguen diagnosticados y sin generar combinaciones.
  for (const [nt, nr] of [
    ['10000000000', '0'],
    ['1', '10000000000'],
  ]) {
    const r = calcEpc({ ...datos, nt, nr });
    expect(r.alertas.some((a) => a.tipo === 'er' && (a.go === 'nt' || a.go === 'nr'))).toBe(true);
    expect(r.opPuntos).toHaveLength(1);
    expect(svgMontaje({ ...r, nt: Number(nt), nr: Number(nr) })).toBe('');
  }
  const limite = calcEpc({ ...datos, nt: String(MAX_BOMBAS), nr: '0' });
  expect(limite.opPuntos).toHaveLength(MAX_BOMBAS);
});
