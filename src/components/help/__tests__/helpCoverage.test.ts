// Contrato de cobertura de la ayuda: toda clave de contexto que una pantalla puede
// reportar (tabs/redes de Civil Flow, secciones de Civil Manager) debe tener guía;
// y si tiene tour, el tour debe existir. Evita huecos como cf:redes:vent sin contenido.
import { describe, expect, it } from 'vitest';
import { GUIA } from '../HelpPanel.tsx';
import { TOURS, tourDe } from '../../tour/tourSteps.ts';
import { NAV_TABS, REDES } from '../../../modules/civilflow/constants/uiConfig.ts';

describe('cobertura de ayuda por pantalla', () => {
  it('cada pestaña de Civil Flow (salvo redes/iso, especiales) tiene guía', () => {
    for (const t of NAV_TABS) {
      if (t.id === 'redes' || t.id === 'iso') continue;
      expect(GUIA[`cf:${t.id}`], `falta guía cf:${t.id}`).toBeTruthy();
    }
    expect(GUIA['cf:visor']).toBeTruthy();
  });

  it('cada red de Civil Flow tiene guía propia', () => {
    for (const r of REDES) {
      const guia = GUIA[`cf:redes:${r.id}`];
      expect(guia && guia.length > 0, `falta guía cf:redes:${r.id}`).toBe(true);
    }
  });

  it('isometría (5 sub-vistas) y recorte tienen guía', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      expect(GUIA[`cf:iso:${n}`], `falta guía cf:iso:${n}`).toBeTruthy();
    }
    expect(GUIA['cf:recorte']).toBeTruthy();
  });

  it('cada sección de Civil Manager tiene guía', () => {
    // MAIN_SECTIONS/CATALOGO_TABS no se exportan desde WorkAreaCivilManager: se listan
    // acá a mano; si se agrega una sección allá, este contrato debe crecer con ella.
    for (const clave of [
      'cm:catalogos:configuracion',
      'cm:catalogos:colaboradores',
      'cm:catalogos:cuadrillas',
      'cm:catalogos:equipos',
      'cm:catalogos:insumos',
      'cm:catalogos:proveedores',
      'cm:apus',
      'cm:presupuestos',
    ]) {
      expect(GUIA[clave], `falta guía ${clave}`).toBeTruthy();
    }
  });

  it('todo contexto con tour mapea a un tour existente', () => {
    const claves = [
      ...NAV_TABS.filter((t) => t.id !== 'redes' && t.id !== 'iso').map((t) => `cf:${t.id}`),
      ...REDES.map((r) => `cf:redes:${r.id}`),
      'cf:visor',
      'cf:recorte',
      'cm:apus',
      'cm:presupuestos',
      'cm:catalogos:insumos',
    ];
    for (const clave of claves) {
      const tour = tourDe(clave);
      expect(tour, `${clave} sin tour`).toBeTruthy();
      expect(TOURS[tour!], `falta tour ${tour} (para ${clave})`).toBeTruthy();
    }
  });
});
