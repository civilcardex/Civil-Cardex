/** Memoria HTML: escape de nombres y descripciones (un piso «<script>» no debe inyectar
 *  código en la vista previa ni en la exportación) y una sección por tabla. */
import { expect, it } from 'vitest';
import { memoriaHtml } from '../reportHtml.ts';

it('escapa títulos, encabezados y celdas, y arma una sección por tabla', () => {
  const html = memoriaHtml('Memoria <RCI>', [
    { title: 'T & <x>', headers: ['A', 'B'], rows: [['<script>alert(1)</script>', 2]] },
    { title: 'Vacía', headers: ['C'], rows: [] },
  ]);
  expect(html).toContain('Memoria &lt;RCI&gt;');
  expect(html).toContain('T &amp; &lt;x&gt;');
  expect(html).not.toContain('<script>');
  expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  expect(html).toContain('<h2>Vacía</h2>');
  expect(html).toContain('Sin datos.');
});

it('impresión: página horizontal y tabla ajustada (la última columna no se corta)', () => {
  const html = memoriaHtml('M', [
    { title: 'T', headers: ['Fuerza Tractiva', '>0.15'], rows: [[0.19, 'O.K.']] },
  ]);
  expect(html).toContain('@page{size:A4 landscape');
  expect(html).toContain('@media print');
  expect(html).toContain('table-layout:fixed');
  expect(html).toContain('&gt;0.15');
});

it('marca el documento como borrador solo cuando hay bloqueos', () => {
  const tablas = [{ title: 'T', headers: ['A'], rows: [[1]] }];
  const sin = memoriaHtml('M', tablas);
  expect(sin).not.toContain('class="marca-borrador"');
  expect(sin).not.toContain('BORRADOR · NO VALIDADO');
  const borrador = memoriaHtml('M', tablas, { borrador: true });
  expect(borrador).toContain('class="marca-borrador"');
  expect(borrador).toContain('BORRADOR · NO VALIDADO');
});
