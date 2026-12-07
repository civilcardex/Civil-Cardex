import { useState } from 'react';
import Acometida from '../SupplyConnection.tsx';
import type { AcometidaProps } from '../SupplyConnection.tsx';

/** Acometida (conexión al acueducto) sin los flags edit1/edit2/edit3: los dueña esta sección. */
type AcometidaSectionProps = Omit<
  AcometidaProps,
  'edit1' | 'setEdit1' | 'edit2' | 'setEdit2' | 'edit3' | 'setEdit3'
>;

/** Sección de la acometida: sus tres bloques (parámetros, longitudes, verificación) se editan
 *  cada uno con su propio botón EDITAR/LISTO. Ej: EDITAR en longitudes habilita solo esos
 *  inputs; los demás bloques quedan en modo lectura. */
export function AcometidaSection(props: AcometidaSectionProps) {
  // Edición POR TABLA de la acometida (ped. usuario): cada sección, su EDITAR/LISTO.
  const [edit1, setEdit1] = useState(false);
  const [edit2, setEdit2] = useState(false);
  const [edit3, setEdit3] = useState(false);
  return (
    <Acometida
      {...props}
      edit1={edit1}
      setEdit1={setEdit1}
      edit2={edit2}
      setEdit2={setEdit2}
      edit3={edit3}
      setEdit3={setEdit3}
    />
  );
}
