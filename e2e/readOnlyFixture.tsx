import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '../src/context/AuthContext.tsx';
import RequireModule from '../src/components/subscriptions/RequireModule.tsx';
import { usePuedeEditar } from '../src/components/shared/WriteGuard.tsx';
import { setActiveProyectoId } from '../src/modules/civilflow/services/storage/localStorage.ts';
import { supabase } from '../src/lib/supabase.ts';

/** Fixture del RECORRIDO DE SOLO LECTURA (e2e/readOnlyJourney.spec.ts): RequireModule real
 *  sobre Supabase de mentira, con el escenario elegido por `?caso=`:
 *    · lector  → lectura del proyecto sin edición (miembro con puede_editar=false);
 *    · editor  → lectura y edición;
 *    · vencido → titular con la licencia vencida: consulta, no edita.
 *  El contenido de prueba distingue navegación (nav), exportación (data-lectura) y edición. */

type Caso = 'lector' | 'editor' | 'vencido';

const usuario = { id: 'e2e00000-2222-4222-8222-00000000e2e2', email: 'e2e@civilcardex.test' };
const proyectoId = 'e2e00000-3333-4333-8333-00000000e2e3';

const escenarios: Record<
  Caso,
  {
    modulo: { acceso: boolean; motivo: string };
    proyecto: { puede_leer: boolean; puede_editar: boolean; motivo: string };
  }
> = {
  lector: {
    modulo: { acceso: true, motivo: 'activo' },
    proyecto: { puede_leer: true, puede_editar: false, motivo: 'solo_lectura' },
  },
  editor: {
    modulo: { acceso: true, motivo: 'activo' },
    proyecto: { puede_leer: true, puede_editar: true, motivo: 'activo' },
  },
  vencido: {
    modulo: { acceso: false, motivo: 'vencido' },
    proyecto: { puede_leer: true, puede_editar: false, motivo: 'vencido' },
  },
};

const caso = (new URLSearchParams(location.search).get('caso') ?? 'lector') as Caso;
const escenario = escenarios[caso] ?? escenarios.lector;

Object.defineProperty(supabase.auth, 'getSession', {
  value: async () => ({ data: { session: { user: usuario } }, error: null }),
});
Object.defineProperty(supabase.auth, 'getUser', {
  value: async () => ({ data: { user: usuario }, error: null }),
});
Object.defineProperty(supabase.auth, 'onAuthStateChange', {
  value: () => ({ data: { subscription: { unsubscribe() {} } } }),
});
Object.defineProperty(supabase, 'rpc', {
  value: async (nombre: string) => {
    if (nombre === 'mis_accesos_detalle') {
      return {
        data: {
          sistema_activo: true,
          ahora: new Date().toISOString(),
          modulos: {
            flow: { ...escenario.modulo, proximo_cambio: null },
            manage: { acceso: true, motivo: 'activo', proximo_cambio: null },
          },
          proyecto: escenario.proyecto,
        },
        error: null,
      };
    }
    return { data: null, error: { message: `rpc no stub: ${nombre}` } };
  },
});
Object.defineProperty(supabase, 'from', {
  value: () => {
    const resultado = Promise.resolve({ data: [], error: null });
    return Object.assign(resultado, {
      select: () => resultado,
      eq: () => resultado,
      order: () => resultado,
      limit: () => resultado,
      maybeSingle: async () => ({ data: null, error: null }),
    });
  },
});

function Contenido() {
  const puedeEditar = usePuedeEditar();
  const [tablas, setTablas] = useState(false);
  const [exportado, setExportado] = useState(false);
  const [ediciones, setEdiciones] = useState(0);
  const [nombre, setNombre] = useState('');
  return (
    <main style={{ padding: 24 }} data-puede-editar={puedeEditar ? 'si' : 'no'}>
      <nav aria-label="Secciones">
        <button type="button" onClick={() => setTablas(true)}>
          Ir a tablas
        </button>
      </nav>
      <button type="button" onClick={() => setEdiciones((n) => n + 1)}>
        Agregar aparato
      </button>
      <button type="button" data-lectura="true" onClick={() => setExportado(true)}>
        Exportar
      </button>
      <input aria-label="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
      <p>{tablas ? 'Tablas abiertas' : 'Sin tablas'}</p>
      <p>{exportado ? 'Exportado' : 'Sin exportar'}</p>
      <p>Ediciones: {ediciones}</p>
      <p>Nombre: {nombre || '(vacío)'}</p>
    </main>
  );
}

// RequireModule resuelve el proyecto activo desde el almacenamiento de esta pestaña
// (setActiveProyectoId fija también la caché en memoria de la sesión).
setActiveProyectoId(proyectoId);

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <BrowserRouter>
      <Routes>
        <Route
          path="/e2e/readOnly.html"
          element={
            <RequireModule modulo="flow">
              <Contenido />
            </RequireModule>
          }
        />
      </Routes>
    </BrowserRouter>
  </AuthProvider>,
);
