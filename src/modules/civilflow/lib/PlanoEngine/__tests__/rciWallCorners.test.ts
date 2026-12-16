import { describe, it, expect } from 'vitest';
import { chequeoMurosTrazo } from '../RCIAutoDraw.ts';
import { motorDe, ramalDe } from './rciAutoDrawTestHelpers.ts';
import { muroEnL, muroSalonGrande } from './rciWallFixtures.ts';

// Chequeo de muros al terminar el trazo rci (Red Contra Incendio): motorDe([], guías) recibe los muros como guideLines y el trazo va en pts de plano. Ej: muro a 200 px del extremo, con Dmuro = 1,7 m, bloquea a 2,65 m.
// Aquí muros en ángulo y de esquina (L y salón); distancias perpendiculares y multisegmento
// quedan en rciAutoDrawWalls.test.ts. Datos en rciWallFixtures.ts (guía nueva por llamada).
describe('chequeoMurosTrazo (en vivo al terminar el trazo rci)', () => {
  it('muro en L: se juzga por su arista MÁS CERCANA, no por el extremo lejano', () => {
    // El muro es UNA polilínea (0,0)→(620,0)→(620,500). El trazo dobla junto a la parte
    // superior (80 px = 1,06 m ≤ DMR 1,7): el extremo derecho del MISMO muro (240 px = 3,17 m)
    // no se reporta por separado. Antes cada arista competía sola y bloqueaba.
    const pts = [
      [50, 80],
      [380, 80],
      [380, 290],
    ];
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 250],
          [550, 250],
        ]),
      ],
      [muroEnL('GL-L')],
    );
    expect(chequeoMurosTrazo(eng, pts, 1.7)).toBeNull();
    // Sin el ramal que atiende ese muro, el trazo sigue pasando: manda la arista superior.
    expect(chequeoMurosTrazo(motorDe([], [muroEnL('GL-L')]), pts, 1.7)).toBeNull();
    // Trazo lejos de TODA la L: la arista más cercana (220 px = 2,91 m) sí bloquea.
    expect(
      chequeoMurosTrazo(
        motorDe([], [muroEnL('GL-L')]),
        [
          [50, 250],
          [400, 250],
          [400, 500],
        ],
        1.7,
      ),
    ).toContain('2,91 m');
    // Un trazo que SÍ llega (extremo a 1,19 m ≤ Dmuro del muro vertical) pasa.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [50, 80],
          [530, 80],
          [530, 290],
        ],
        1.7,
      ),
    ).toBeNull();
  });

  it('SALÓN GRANDE (captura): trazo PEGADO al muro superior → null (proximidad ok)', () => {
    // Caja trazada como UNA guía: (0,0)→(1000,0)→(1000,600)→(0,600). Trazo pegado al muro
    // superior (y=100): cada tramo del trazado tiene su muro más cercano a ≤ Dmuro → el
    // trazado pasa. NO bloquean la vertical derecha ni el inferior (proximidad, ped.
    // usuario 2026-11-13: solo los muros que el trazado tiene cerca).
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [130, 100],
          [880, 100],
        ]),
      ],
      [muroSalonGrande('GL1')],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [130, 100],
          [880, 100],
        ],
        2,
      ),
    ).toBeNull();
  });

  it('SALÓN GRANDE: trazo CENTRAL lejos de todos los muros → bloquea por proximidad', () => {
    // El trazo está a ~2,17 m de TODOS los muros con Dmuro 2: el muro más cercano a cada
    // tramo supera la DMR → alerta (doctrina original: el trazado no debe alejarse de los
    // muros más de S máx/2).
    const eng = motorDe([], [muroSalonGrande('GL1')]);
    const err = chequeoMurosTrazo(
      eng,
      [
        [400, 300],
        [600, 300],
      ],
      2,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('queda a');
    expect(err).toContain('(DMR) es de 2 m');
  });
});
