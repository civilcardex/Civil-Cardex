import type { KeyboardEvent } from 'react';
import { SUSCRIPCIONES_ACTIVAS } from '../../lib/subscriptions/catalog.ts';
import BillingPortalButton from '../../components/subscriptions/BillingPortalButton.tsx';
import type { PerfilState } from './useProfileData.ts';

const campos = [
  { key: 'nombre', label: 'Nombre' },
  { key: 'apellido', label: 'Apellido' },
  { key: 'profesion', label: 'Profesión' },
  { key: 'matricula', label: 'Matrícula Profesional' },
  { key: 'telefono', label: 'Teléfono' },
];

interface ProfilePersonalInfoProps {
  email: string | undefined;
  perfil: PerfilState;
  /** Campo con el editor inline abierto (null = ninguno). */
  editField: string | null;
  editValue: string;
  editError: string | null;
  /** Campo siendo guardado (muestra "Guardando…" y deshabilita los botones). */
  saving: string | null;
  onEditStart: (field: string) => void;
  onEditCancel: () => void;
  onEditSave: (field: string) => void;
  onEditKeyDown: (e: KeyboardEvent, field: string) => void;
  onEditValueChange: (value: string) => void;
}

/** Tarjeta "Información Personal": correo de la cuenta y los 5 campos editables inline (Enter guarda · Esc cancela). */
export function ProfilePersonalInfo({
  email,
  perfil,
  editField,
  editValue,
  editError,
  saving,
  onEditStart,
  onEditCancel,
  onEditSave,
  onEditKeyDown,
  onEditValueChange,
}: ProfilePersonalInfoProps) {
  return (
    <section
      aria-labelledby="info-personal-heading"
      className="border border-outline-variant bg-surface-container p-6"
    >
      <h2
        id="info-personal-heading"
        className="text-[11px] font-bold tracking-widest uppercase text-on-surface-variant mb-4"
      >
        Información Personal
      </h2>
      <ul
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        style={{ listStyle: 'none', margin: 0, padding: 0 }}
      >
        <li className="border-l-2 border-primary pl-3 py-2 min-h-[92px] flex flex-col justify-center">
          <span className="text-[11px] font-bold tracking-widest uppercase text-on-surface-variant block mb-1">
            Correo Electrónico
          </span>
          <span className="text-[13px] text-on-surface font-medium">{email || '—'}</span>
        </li>
        {campos.map(({ key, label }) => (
          <li
            key={key}
            /* Al editar OCUPA LAS DOS COLUMNAS: en una sola el botón «Cancelar» y la
               pista de teclado se salían de la tarjeta. El resto de la rejilla se
               reacomoda, pero nada se desborda. */
            className={`border-l-2 border-primary pl-3 py-2 min-h-[92px] flex flex-col justify-center group ${
              editField === key ? 'sm:col-span-2' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-bold tracking-widest uppercase text-on-surface-variant">
                {label}
              </span>
              {editField === key ? (
                <span className="text-[9px] font-bold tracking-widest uppercase text-primary">
                  Editando
                </span>
              ) : null}
            </div>
            {editField === key ? (
              /* Panel discreto: borde neutro, foco solo en el input y acciones alineadas
                 a la derecha con la pista de teclado a la izquierda. El borrador se
                 conserva si el guardado falla. */
              <div
                role="group"
                aria-label={`Editar ${label}`}
                aria-busy={saving === key}
                className="border border-outline-variant bg-surface-container-low p-2.5 flex flex-col gap-2"
              >
                <input
                  type="text"
                  value={editValue}
                  aria-label={label}
                  aria-invalid={Boolean(editError)}
                  onChange={(e) => onEditValueChange(e.target.value)}
                  onKeyDown={(e) => onEditKeyDown(e, key)}
                  // autoFocus intencional: al abrir el editor inline el foco cae en el input.
                  // eslint-disable-next-line jsx-a11y/no-autofocus
                  autoFocus
                  className="w-full h-9 px-2.5 border border-outline-variant bg-surface text-[13px] text-on-surface transition-colors focus:border-primary focus:outline-none"
                  style={{ fontFamily: 'var(--mono)' }}
                />
                <div className="flex items-center gap-2">
                  <span className="mr-auto text-[10px] text-on-surface-variant">
                    Enter guarda · Esc cancela
                  </span>
                  <button
                    type="button"
                    onClick={onEditCancel}
                    disabled={saving === key}
                    className="h-8 px-2.5 border border-outline-variant text-on-surface-variant text-[10px] font-bold tracking-wider uppercase cursor-pointer transition-colors hover:bg-surface hover:text-on-surface disabled:opacity-60"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void onEditSave(key)}
                    disabled={saving === key}
                    className="h-8 px-2.5 bg-primary text-on-primary text-[10px] font-bold tracking-wider uppercase cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-60"
                  >
                    {saving === key ? 'Guardando…' : 'Guardar'}
                  </button>
                </div>
                {editError ? (
                  <p role="alert" className="text-[11px] text-error">
                    {editError}
                  </p>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                aria-label={`Editar ${label}`}
                className="flex items-center gap-2 cursor-pointer hover:text-primary transition-colors bg-transparent border-0 p-0 text-left font-inherit w-full"
                onClick={() => onEditStart(key)}
              >
                <span className="text-[13px] text-on-surface font-medium">
                  {(perfil as Record<string, string>)[key] || (
                    <span className="text-on-surface-variant italic opacity-50">
                      Click para editar
                    </span>
                  )}
                </span>
                <span
                  aria-hidden
                  className="material-symbols-outlined text-xs! text-on-surface-variant opacity-45 group-hover:opacity-80 transition-opacity"
                >
                  edit
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {SUSCRIPCIONES_ACTIVAS && <BillingPortalButton />}
    </section>
  );
}
