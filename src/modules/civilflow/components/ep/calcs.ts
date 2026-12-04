/** Diámetros comerciales de tubería PVC (Policloruro de Vinilo) Sch 40 con su diámetro interior
 *  real (mm). La consume selectDN para dimensionar y la verificación del módulo ep (Equipo de
 *  Presión). VIVE AQUÍ para utils/equipmentRows.ts (memoria del Informe); el motor del módulo usa su
 *  propia tabla con presión admisible en epEngine.ts (EP_MATS.pvc40) — mantener ambas si se
 *  agrega un DN. */
export const PVC_SCH40 = [
  { dn: 20, dInt: 20.93 },
  { dn: 25, dInt: 26.64 },
  { dn: 32, dInt: 35.05 },
  { dn: 40, dInt: 40.89 },
  { dn: 50, dInt: 52.5 },
  { dn: 65, dInt: 62.71 },
  { dn: 80, dInt: 77.93 },
  { dn: 100, dInt: 102.26 },
  { dn: 150, dInt: 154.05 },
];

/** Potencias estándar de motor en HP (caballos de fuerza) según NEMA (National Electrical
 *  Manufacturers Association): se toma la primera comercial que cubre la potencia calculada.
 *  Ej: cálculo 6.4 HP -> se redondea a 7.5. */
export const NEMA_HP = [0.5, 0.75, 1, 1.5, 2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100];

/** Devuelve el primer diámetro PVC (Policloruro de Vinilo) Sch 40 cuya velocidad real no supere
 *  vmax * 1.15 (m/s); si ninguno cumple, el mayor del catálogo. Ej: selectDN(5, 2.0) -> dn 65
 *  con Vreal ≈ 1.62 m/s.
 *  @param Qlps caudal en L/s (litros por segundo), > 0.
 *  @param vmax velocidad máxima de diseño en m/s (típico 1.5-2.5).
 *  @returns el diámetro elegido {dn, dInt} con su velocidad real Vreal en m/s. */
export function selectDN(Qlps: number, vmax: number) {
  const Qm3s = Qlps / 1000;
  for (const t of PVC_SCH40) {
    const A = (Math.PI * Math.pow(t.dInt / 1000, 2)) / 4;
    const Vreal = Qm3s / A;
    if (Vreal <= vmax * 1.15) return { ...t, Vreal };
  }
  const last = PVC_SCH40[PVC_SCH40.length - 1];
  const A = (Math.PI * Math.pow(last.dInt / 1000, 2)) / 4;
  return { ...last, Vreal: Qm3s / A };
}
