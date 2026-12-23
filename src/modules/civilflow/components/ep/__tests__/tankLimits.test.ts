import { expect, it } from 'vitest';
import { calcEpc } from '../epAdapter.ts';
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

it('el tanque insuficiente bloquea la emisión y el mínimo exacto cumple', () => {
  const auto = calcEpc(datos);
  expect(estadoTanque(auto)).toBe('Mínimo calculado');
  const corto = calcEpc({ ...datos, tanqueSel: '1' });
  expect(estadoTanque(corto)).toBe('Insuficiente');
  expect(corto.alertas.some((a) => a.tipo === 'er' && a.go === 'tanqueSel')).toBe(true);
  for (const volumen of [auto.vtk, auto.vtk + 1]) {
    const elegido = calcEpc({ ...datos, tanqueSel: String(volumen) });
    expect(estadoTanque(elegido)).toBe('Cumple');
    expect(elegido.alertas.some((a) => a.go === 'tanqueSel')).toBe(false);
  }
  expect(estadoTanque(calcEpc({ ...datos, dif: '0' }))).toBe('Sin determinar');
});

it('los conteos inválidos se diagnostican antes de generar combinaciones y montaje', () => {
  for (const [nt, nr] of [
    ['0', '1'],
    ['1.5', '1'],
    ['2', '-1'],
    ['2', '1.5'],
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
