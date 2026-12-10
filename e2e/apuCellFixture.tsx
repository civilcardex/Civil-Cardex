import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ApuCell } from '../src/modules/civilmanager/budgets/ApuCell.tsx';
import type { PresupuestoItem } from '../src/modules/civilmanager/types.ts';

const APUS = [
  { id: 'a1', codigo: 'A-1', nombre: 'Excavación' },
  { id: 'a2', codigo: 'A-2', nombre: 'Concreto' },
];

const fila = (id: string, apu_id = ''): PresupuestoItem =>
  ({ id, descripcion: `Ítem ${id}`, apu_id, alerta_sin_apu: !apu_id }) as PresupuestoItem;

interface HarnessProps {
  items: PresupuestoItem[];
  /** Simula que la fila salió de la página (paginación): al cerrar el selector, la fila entera DESMONTA. */
  filaVolatil?: boolean;
}

/** Padre mínimo que replica el consumo REAL de ItemsPanel: un solo `apuActivo` (id) en estado,
 *  callbacks que ACTUALIZAN estado (no vi.fn()) — así el DOM resultante permite asertar foco. */
function Harness({ items, filaVolatil = false }: HarnessProps) {
  const [apuActivo, setApuActivo] = useState<string | null>(null);
  const [yaCerro, setYaCerro] = useState(false);
  const [asignados, setAsignados] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((it) => [it.id, it.apu_id ?? ''])),
  );
  const activoEnPagina = items.some((it) => it.id === apuActivo) ? apuActivo : null;
  // Tras el primer cierre, la "página nueva" ya no contiene la fila: solo sobrevive la activa.
  const visibles = filaVolatil && yaCerro ? items.filter((it) => it.id === apuActivo) : items;
  return (
    <div>
      {visibles.map((it) => (
        <div key={it.id}>
          <ApuCell
            item={{ ...it, apu_id: asignados[it.id] ?? '' }}
            apus={APUS}
            activo={activoEnPagina === it.id}
            onActivar={() => setApuActivo(it.id)}
            onCerrar={() => {
              setYaCerro(true);
              setApuActivo((actual) => (actual === it.id ? null : actual));
            }}
            onCambiar={(apuId) => setAsignados((prev) => ({ ...prev, [it.id]: apuId }))}
          />
        </div>
      ))}
      <button type="button" aria-label="Control siguiente">
        Control siguiente
      </button>
    </div>
  );
}

const filaVolatil = new URLSearchParams(location.search).has('volatil');
const items = filaVolatil ? [fila('i1', 'a1')] : [fila('i1', 'a1'), fila('i2'), fila('i3', 'a2')];
createRoot(document.getElementById('root')!).render(
  <Harness items={items} filaVolatil={filaVolatil} />,
);
