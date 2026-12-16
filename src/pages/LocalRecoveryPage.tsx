import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  AVISOS_NO_TRANSFERIBLES,
  clasificarClavesPorOrigen,
} from '../lib/localTransfer/inventoryKeys.ts';
import {
  aplicarClaves,
  aplicarIdb,
  descargarExportacion,
  vistaLocalActual,
} from '../lib/localTransfer/lecturaNavegador.ts';
import {
  exportar,
  importarValido,
  type ExportacionLocal,
  type ResultadoImportacion,
  type VistaLocal,
} from '../lib/localTransfer/transferFormat.ts';

/**
 * Vista de revisión y recuperación de datos locales antes de cambiar de origen
 * (Fase 2D): inventario de lo que vive en este navegador, exportación verificable
 * e importación idempotente que nunca borra el origen ni pisa un borrador más nuevo.
 * Ej: en www.civilcardex.com exportar, y en app.civilcardex.com importar el JSON.
 */
function LocalRecoveryPage() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [vista, setVista] = useState<VistaLocal | null>(null);
  const [exportacion, setExportacion] = useState<ExportacionLocal | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null);
  const [archivo, setArchivo] = useState<unknown>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let vivo = true;
    void vistaLocalActual(userId).then((v) => {
      if (vivo) setVista(v);
    });
    return () => {
      vivo = false;
    };
  }, [userId, aviso]);

  const filas = clasificarClavesPorOrigen(window.location.origin);
  const erroresLectura = [vista?.lectura?.localStorage, vista?.lectura?.idb].filter(
    (e): e is string => Boolean(e),
  );

  const onExportar = () => {
    if (!vista) return;
    if (erroresLectura.length > 0) {
      setError(
        `Lectura incompleta (${erroresLectura.join('; ')}): no se exporta en silencio. Soluciona el bloqueo y reintenta.`,
      );
      return;
    }
    const exp = exportar(vista);
    setExportacion(exp);
    descargarExportacion(exp, `civilcardex-local-${vista.userId}-${Date.now()}.json`);
    setAviso('Exportación descargada. Guárdala antes de cambiar de origen.');
    setError(null);
  };

  const onArchivo = async (file: File | undefined) => {
    if (!file || !userId) return;
    setResultado(null);
    setError(null);
    try {
      const json: unknown = JSON.parse(await file.text());
      setArchivo(json);
      const actual = await vistaLocalActual(userId);
      const claves: Record<string, string> = {};
      for (const e of actual.entradas) claves[e.clave] = e.valor;
      const res = importarValido(json, { userId, claves, idb: actual.idb });
      setResultado(res);
      if (!res.ok) setError(`${res.error.codigo}: ${res.error.mensaje}`);
    } catch {
      setError('El archivo no es un JSON válido de exportación.');
    }
  };

  const onAplicar = async () => {
    if (!resultado?.ok) return;
    // Re-lee el destino al momento de aplicar: lo que cambió se reporta, no se pisa.
    const actual = await vistaLocalActual(userId ?? '');
    const clavesActuales: Record<string, string> = {};
    for (const e of actual.entradas) clavesActuales[e.clave] = e.valor;
    const vigente = importarValido(archivo, {
      userId: userId ?? '',
      claves: clavesActuales,
      idb: actual.idb,
    });
    if (!vigente.ok) {
      setError(`${vigente.error.codigo}: ${vigente.error.mensaje}`);
      return;
    }
    const claves = aplicarClaves(vigente);
    const idb = await aplicarIdb(vigente);
    setResultado(null);
    // Resumen final: escritas + fallidas + conflictos ORIGINALES (vigente.conflictos)
    // y nuevos (detectados al escribir). Los originales nunca se pisan: se reportan.
    const parcial = [
      ...claves.fallidas,
      ...vigente.conflictos,
      ...claves.conflictosNuevos,
      ...idb.fallidas,
      ...idb.conflictosNuevos,
    ];
    if (parcial.length > 0) {
      setError(
        `Aplicación parcial: ${claves.escritas.length} claves y ${idb.escritas.length} borradores escritos; ` +
          `sin escribir (fallos, cuotas, conflictos originales o nuevos): ${parcial.join(', ')}.`,
      );
    } else {
      setAviso(
        `Aplicado: ${claves.escritas.length} claves y ${idb.escritas.length} borradores de Manager.`,
      );
    }
  };

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold">Recuperación de datos locales</h1>
      <p className="text-sm text-on-surface-variant">
        Inventario de lo que vive en este navegador para tu cuenta, exportación verificable e
        importación que nunca borra el origen ni sobrescribe un borrador más reciente. Origen
        actual: <code>{window.location.origin}</code>
        {userId ? ` · cuenta ${userId.slice(0, 8)}…` : ' · sin sesión'}
      </p>
      {!userId && <p role="alert">Inicia sesión para ver y transferir tus datos locales.</p>}
      {erroresLectura.length > 0 && (
        <p role="alert">
          Lectura incompleta de este navegador ({erroresLectura.join('; ')}). La exportación está
          bloqueada para no salir incompleta en silencio.
        </p>
      )}
      {aviso && <p role="status">{aviso}</p>}
      {error && <p role="alert">{error}</p>}

      <section aria-labelledby="inventario">
        <h2 id="inventario" className="mb-2 text-lg font-medium">
          Inventario conocido ({filas.length} claves)
        </h2>
        <ul className="max-h-64 space-y-1 overflow-auto text-xs">
          {filas.map((f) => (
            <li key={`${f.area}:${f.clave}`}>
              <code>{f.clave}</code> · {f.area} · <strong>{f.clasificacion}</strong> — {f.detalle}
            </li>
          ))}
        </ul>
        <h3 className="mb-1 mt-3 text-sm font-medium">
          No transferibles (pendientes / solo-locales)
        </h3>
        <ul className="space-y-1 text-xs">
          {AVISOS_NO_TRANSFERIBLES.map((a) => (
            <li key={a} role="note">
              {a}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="exportar" className="space-y-2">
        <h2 id="exportar" className="text-lg font-medium">
          Exportar desde este origen
        </h2>
        <p className="text-sm text-on-surface-variant">
          Incluye solo claves tuyas del área local y borradores de Manager autorizados. Excluye
          sesión, credenciales y pagos pendientes.
        </p>
        <button
          type="button"
          className="rounded border border-outline-variant px-4 py-2 text-primary"
          onClick={onExportar}
          disabled={!vista || erroresLectura.length > 0}
        >
          Descargar exportación JSON
        </button>
        {exportacion && (
          <p className="text-xs">
            {Object.keys(exportacion.claves).length} claves · {exportacion.idb?.length ?? 0}{' '}
            borradores de Manager · {exportacion.proyectos.length} proyectos
          </p>
        )}
      </section>

      <section aria-labelledby="importar" className="space-y-2">
        <h2 id="importar" className="text-lg font-medium">
          Importar en este origen
        </h2>
        <input
          type="file"
          accept="application/json"
          aria-label="Archivo de exportación"
          onChange={(e) => void onArchivo(e.target.files?.[0])}
          disabled={!userId}
        />
        {resultado?.ok && (
          <div className="space-y-1 text-sm">
            <p>
              A aplicar: {resultado.clavesAplicadas.length} claves ·{' '}
              {resultado.idbAplicables.length} borradores · {resultado.proyectos.length} proyectos.
            </p>
            {resultado.conflictos.length > 0 && (
              <p role="alert">
                Conflictos (se conserva lo del destino, no se sobrescribe):{' '}
                {resultado.conflictos.join(', ')}
              </p>
            )}
            <button
              type="button"
              className="rounded border border-outline-variant px-4 py-2 text-primary"
              onClick={() => void onAplicar()}
            >
              Aplicar importación
            </button>
          </div>
        )}
      </section>
    </main>
  );
}

export default LocalRecoveryPage;
