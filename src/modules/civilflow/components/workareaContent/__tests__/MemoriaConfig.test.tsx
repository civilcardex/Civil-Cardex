/** Configuración de memorias: encabezado con icono y cada red con su icono, incluidas las
 *  subredes (Canal recolectora) y los equipos (Equipo presión, Bomba aguas residuales). */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { MemoriaConfig } from '../MemoriaConfig.tsx';

describe('MemoriaConfig', () => {
  it('muestra icono en el encabezado y en todas las redes, incluidas subredes y equipos', () => {
    const html = renderToStaticMarkup(
      createElement(MemoriaConfig, {
        rciCapitulos: [],
        redes: ['san', 'recolectora', 'ep', 'bom'],
        redesTablas: [
          { red: 'san', tablas: [{ id: 'san|Tabla san', titulo: 'Tabla san' }] },
          { red: 'recolectora', tablas: [] },
          {
            red: 'ep',
            tablas: [
              {
                id: 'ep|Memoria EPC · Datos generales',
                titulo: 'Memoria EPC · Datos generales',
              },
              {
                id: 'ep|1. Parámetros de diseño a garantizar',
                titulo: '1. Parámetros de diseño a garantizar',
              },
              {
                id: 'ep|10. Cisterna · usos y consumo',
                titulo: '10. Cisterna · usos y consumo',
              },
            ],
          },
          { red: 'bom', tablas: [{ id: 'bom|Tabla bom', titulo: 'Tabla bom' }] },
        ],
        excluidasRedes: new Set<string>(),
        excluidasTablas: new Set<string>(),
        onToggleRed: () => {},
        onToggleTabla: () => {},
        onTodo: () => {},
      }),
    );
    expect(html).toContain('/iconos_civilflow/memorias_finales.webp');
    expect(html).toContain('/iconos_civilflow/diseno_redes/sanitaria/red_sanitaria.webp');
    expect(html).toContain(
      '/iconos_civilflow/diseno_redes/aguas_lluvias/RALL_Chequeo_canal_cubierta.webp',
    );
    expect(html).toContain('/iconos_civilflow/diseno_redes/equipos/red_equipo_presion.webp');
    expect(html).toContain('/iconos_civilflow/diseno_redes/equipos/red_bomba_ar.webp');
    expect(html).toContain('Equipo presión');
    expect(html).toContain('Bomba aguas residuales');
    expect(html).toContain('Memoria EPC · Datos generales');
    // Tablas EPC agrupadas por categoría con su conteo, como los grupos de RCI.
    expect(html).toContain('Generalidades (1/1)');
    expect(html).toContain('Entrada y configuración (1/1)');
    expect(html).toContain('Cisterna (1/1)');
  });
});
