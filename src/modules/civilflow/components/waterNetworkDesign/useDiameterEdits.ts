import { useCallback, useState } from 'react';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { writeDiametroToDrawing } from '../../utils/writeDiameterToDrawing.ts';
import { avisarDiametroInvalido } from '../../utils/diameterValidation.ts';

type DiamOpts = Array<{ pulg: number; nominal: string; label: string; dInt: number }>;
type UpdTramo = (id: string, field: string, val: string | number | boolean) => void;

interface UseDiameterEditsParams {
  diamOpts: DiamOpts;
  networkType: 'af' | 'ac';
  plans: PlanItem[];
  updTramo: UpdTramo;
}

/** Ediciones hechas DESDE la tabla de diseño: el diámetro elegido por tramo (maps de pulgadas/
 *  nominal, con escritura al dibujo y aviso si un accesorio queda más ancho que el tubo) y los
 *  overrides manuales de presión inicial/final. Ej: elegir '3/4"' en RAF1 escribe el dibujo y
 *  guarda diamIntMap['RAF1'] = el diámetro interno de 3/4". */
export function useDiameterEdits({
  diamOpts,
  networkType,
  plans,
  updTramo,
}: UseDiameterEditsParams) {
  const [diamIntMap, setDiamIntMap] = useState<Record<string, number>>({});
  const [diamNomMap, setDiamNomMap] = useState<Record<string, string>>({});

  const handleDiamChange = useCallback((tramoId: string, nominal: string) => {
    const opt = diamOpts.find((o) => o.nominal === nominal);
    if (!opt) return;
    const pulg = opt.pulg;
    const res = writeDiametroToDrawing(tramoId, networkType, opt.label, plans);
    if (!res.ok && res.reason === 'accessory-larger') {
      // Mostrar el mismo AlertDialog de la app que el flujo del motor (espejo de
      // ExtremeAccessoryEditor.tsx:110-117, que valida la dirección inversa). Sin esto la escritura
      // de la tabla de diseño tendría éxito en silencio y un accesorio más ancho terminaría dibujado
      // alrededor de un tubo más delgado — físicamente absurdo.
      if (
        avisarDiametroInvalido(
          `El diámetro del ramal no puede ser menor al del accesorio conectado en el extremo ${res.accessoryEnd} (${res.accessoryDiam}). Reduce el diámetro del accesorio o selecciona un ramal mayor.`,
        )
      )
        return;
    }
    // Redes de presión: sin bloqueo salida/entrada (retirado — orig. usuario); la tabla
    // converge los vecinos al mayor vía writeDiametroToDrawing.
    updTramo(tramoId, 'diamDisPulg', pulg);
    setDiamIntMap((prev) => ({ ...prev, [tramoId]: opt.dInt }));
    setDiamNomMap((prev) => ({ ...prev, [tramoId]: opt.nominal }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [presIniEdit, setPresIniEdit] = useState(() => new Map());
  const [presFinEdit, setPresFinEdit] = useState(() => new Map());

  const setPresIni = useCallback((tramoId: string, v: number | undefined) => {
    setPresIniEdit((prev) => {
      const next = new Map(prev);
      if (v === undefined) next.delete(tramoId);
      else next.set(tramoId, v);
      return next;
    });
  }, []);

  const setPresFin = useCallback((tramoId: string, v: number | undefined) => {
    setPresFinEdit((prev) => {
      const next = new Map(prev);
      if (v === undefined) next.delete(tramoId);
      else next.set(tramoId, v);
      return next;
    });
  }, []);

  return {
    diamIntMap,
    diamNomMap,
    handleDiamChange,
    presIniEdit,
    presFinEdit,
    setPresIni,
    setPresFin,
  };
}
