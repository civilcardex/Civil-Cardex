/** Tabla "Diseño de red" COMPARTIDA por las memorias af (Agua Fría) y ac (Agua Caliente):
 *  encabezados (grupos + columnas) y formateo de fila idénticos; solo difiere el título.
 *  Ej: tablaDisenoRed(rows, 'Diseño de red agua fría', pisoCorto). */
export function tablaDisenoRed<
  R extends {
    id: string;
    ini: string;
    fin: string;
    piso: string | number;
    udPropia: number;
    udTotal: number;
    Qprob: number;
    diamEst: number;
    diamDis: string;
    dInt: number;
    cHW: number;
    Vmms: number;
    Lh: number;
    Lv: number;
    Le: number;
    Lt: number;
    hfPct: number;
    hfM: number;
    Pin: number;
    Pfin: number;
  },
>(
  rows: R[],
  titulo: string,
  pisoCorto: (piso: string | number) => string,
): {
  title: string;
  headerGroups: Array<string | { label: string; span: number }>;
  headers: string[];
  rows: Array<Array<string | number>>;
} | null {
  if (rows.length === 0) return null;
  const f2 = (n: number): string => (Number.isFinite(n) ? n.toFixed(2) : '—');
  return {
    title: titulo,
    headerGroups: [
      'Tramo',
      'Inicio',
      'Final',
      'Piso',
      { label: 'Unidades Consumo', span: 3 },
      'Caudal (lps)',
      'Diámetro estimado',
      { label: 'Diámetro', span: 2 },
      'Coeficiente C',
      'Vel. (mm/s)',
      { label: 'Longitud (m)', span: 4 },
      { label: 'Pérdidas por fricción', span: 2 },
      { label: 'Presión', span: 2 },
    ],
    headers: [
      'Tramo',
      'Inicio',
      'Final',
      'Piso',
      'Propia',
      'Otros Ramales',
      'Total',
      'Caudal (lps)',
      'Diámetro estimado',
      'Diseño',
      'Interno',
      'Coeficiente C',
      'Vel. (mm/s)',
      'Horizontal',
      'Vertical',
      'Eq. Accesorios',
      'Total',
      '%',
      'm',
      'Inicial',
      'Final',
    ],
    rows: rows.map((r) => [
      r.id,
      r.ini,
      r.fin,
      pisoCorto(r.piso),
      f2(r.udPropia),
      f2(Math.max(0, r.udTotal - r.udPropia)),
      f2(r.udTotal),
      r.Qprob > 0 ? r.Qprob.toFixed(3) : '—',
      f2(r.diamEst),
      r.diamDis,
      f2(r.dInt),
      String(r.cHW),
      f2(r.Vmms),
      f2(r.Lh),
      f2(r.Lv),
      f2(r.Le),
      f2(r.Lt),
      f2(r.hfPct),
      f2(r.hfM),
      f2(r.Pin),
      f2(r.Pfin),
    ]),
  };
}
