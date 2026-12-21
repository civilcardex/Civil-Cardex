import type { PerfilDemandaPais } from './types.ts';
import { TABLA_BO_TANQUE, TABLA_BO_VALVULA } from './boliviaTables.ts';
import { TABLA_PE_TANQUE, TABLA_PE_VALVULA } from './peruTables.ts';

/** Referencias para evaluar métodos de suministro. El estado de la fórmula no habilita su uso en proyectos. */
export const PERFILES_DEMANDA: PerfilDemandaPais[] = [
  {
    pais: 'CO',
    nombre: 'Colombia',
    metodo: 'tabulado',
    referencia: 'NTC 1500:2023 (Hunter tabulado por verificar contra ejemplar oficial)',
    estado: 'pendiente',
    nota: 'Tabla oficial pendiente de contraste; hasta validarla se usa el método legado con aviso explícito (decisión 2026-12-21: seguir en legado hasta obtener la NTC 1500:2023).',
  },
  {
    pais: 'PE',
    nombre: 'Perú',
    metodo: 'tabulado',
    referencia: 'RNE IS.010 Anexo 3 (Gastos probables, método de Hunter)',
    estado: 'verificado',
    nota: 'Anexo 3 transcrito (3–4000 UG, gastos en L/s). Anomalía oficial 10→12 UG sin corregir. Unidades por aparato (Anexos 1-2) pendientes de integrar al catálogo.',
    tablas: { tanque: TABLA_PE_TANQUE, valvula: TABLA_PE_VALVULA },
  },
  {
    pais: 'BO',
    nombre: 'Bolivia',
    metodo: 'tabulado',
    referencia: 'RENISDA Tabla 1.10 (Caudales máximos probables, Método de Hunter)',
    estado: 'verificado',
    nota: 'Tabla 1.10 transcrita de la fuente oficial, hasta 1000 UG (la oficial llega a 4000): sobre 1000 queda fuera de rango. Selección tanque/válvula según el aparato.',
    tablas: { tanque: TABLA_BO_TANQUE, valvula: TABLA_BO_VALVULA },
  },
  {
    pais: 'CL',
    nombre: 'Chile',
    metodo: 'gasto-instalado',
    referencia: 'RIDAA D.S. 50 Art. 52: QMP = 1.7391 · QI^0.6891 (L/min)',
    estado: 'verificado',
    nota: 'Requiere datos por aparato: acumula gasto instalado (L/min) por aparato.',
  },
  {
    pais: 'EC',
    nombre: 'Ecuador',
    metodo: 'simultaneidad',
    referencia: 'NEC-11 Cap. 16 (texto 2011, vigencia por confirmar) — Q = k · Σqᵢ',
    estado: 'pendiente',
    nota: 'Requiere k y caudales individuales de la jurisdicción; sin ellos no se calcula.',
  },
  {
    pais: 'AR',
    nombre: 'Argentina',
    metodo: 'simultaneidad',
    referencia: 'Guía ERAS/AySA Res. 641/2023 (solo ámbito AySA) — Q = k · Σqᵢ',
    estado: 'referencial',
    nota: 'Aplicación condicionada a jurisdicción/prestador; fuera de AySA es referencia técnica.',
  },
];

/** Perfil de demanda del país; desconocido o vacío -> legado (compatibilidad, nunca una tabla ajena). Ej: perfilDemandaDe('Chile').metodo = 'gasto-instalado'. */
export function perfilDemandaDe(pais: string | undefined): PerfilDemandaPais {
  const n = (pais || '').trim().toLowerCase();
  const p = PERFILES_DEMANDA.find(
    (x) => x.pais.toLowerCase() === n || x.nombre.toLowerCase() === n,
  );
  if (p) return p;
  return {
    pais: 'LEGADO',
    nombre: 'Legado',
    metodo: 'legado',
    referencia: 'Curva histórica de CivilFlow (compatibilidad con proyectos existentes)',
    estado: 'referencial',
    nota: 'País sin perfil validado: se conserva el método legado.',
  };
}
