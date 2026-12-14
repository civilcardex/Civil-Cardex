import type { ModuloId } from '../../lib/subscriptions/catalog.ts';

/** Chip de vencimiento que muestra el header cuando una suscripción está vencida o por vencer. */
export interface ChipVencimiento {
  tipo: 'rojo' | 'ambar';
  texto: string;
  modulo: ModuloId;
}

interface ProfileHeaderProps {
  nombreCompleto: string;
  profesion: string;
  matricula: string;
  chip: ChipVencimiento | null;
  /** Navega a /pricing con el módulo sembrado para renovar ESE módulo. */
  onRenovar: (modulo: ModuloId) => void;
}

/** Iniciales para el avatar del header (2 palabras máx). */
function inicialesDe(nombre: string): string {
  return (
    nombre
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || '??'
  );
}

/** Cabecera del perfil: avatar con iniciales, nombre, profesión, matrícula y el chip de renovación. */
export function ProfileHeader({
  nombreCompleto,
  profesion,
  matricula,
  chip,
  onRenovar,
}: ProfileHeaderProps) {
  return (
    <header className="border border-outline-variant bg-surface-container p-6 pt-8">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            aria-hidden
            className="w-14 h-14 shrink-0 rounded-full flex items-center justify-center text-lg font-black select-none"
            style={{
              background: 'linear-gradient(135deg, var(--primary, #4D8FF7), #7c5cf0)',
              color: '#fff',
              fontFamily: 'Geist, monospace',
            }}
          >
            {inicialesDe(nombreCompleto || 'CC')}
          </div>
          <div>
            <h1 className="text-headline-md font-bold text-on-surface">
              {nombreCompleto || 'Sin nombre'}
            </h1>
            <p className="text-body-md text-on-surface-variant mt-1">
              {profesion || 'Profesión no definida'}
            </p>
            {matricula && (
              <div className="flex items-center gap-2 mt-3">
                <span className="px-2 py-1 text-[11px] font-bold tracking-wider uppercase bg-secondary text-on-secondary-container border border-outline-variant">
                  {matricula}
                </span>
              </div>
            )}
          </div>
        </div>
        {chip && (
          <button
            type="button"
            onClick={() => onRenovar(chip.modulo)}
            aria-label={
              chip.tipo === 'rojo'
                ? 'Suscripción vencida: renovar en planes'
                : `${chip.texto}: renovar en planes`
            }
            className="shrink-0 px-2.5 py-1 rounded-md uppercase text-[10px] tracking-[0.08em] font-bold cursor-pointer transition-all hover:brightness-110"
            style={{
              fontFamily: 'Geist, monospace',
              color: chip.tipo === 'rojo' ? '#fecdd3' : '#fde68a',
              background: chip.tipo === 'rojo' ? 'rgba(244,63,94,0.16)' : 'rgba(245,158,11,0.16)',
              border: `1px solid ${chip.tipo === 'rojo' ? '#f43f5e' : '#f59e0b'}`,
            }}
          >
            {chip.texto}
          </button>
        )}
      </div>
    </header>
  );
}
