import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FocusEvent } from 'react';
import type { useProject } from '../context/ProjectContext.tsx';
import type { Piso } from '../lib/shared/projectTypes.ts';
import { parseDecimalInput, parseIntInput } from '../utils/parseDecimal.ts';

function useSyncedRef<T>(initial: T): [T, (v: T) => void, React.MutableRefObject<T>] {
  const [val, _set] = useState<T>(initial);
  const ref = useRef(val);
  useEffect(() => {
    ref.current = val;
  }, [val]);
  const set = useCallback((v: T) => {
    ref.current = v;
    _set(v);
  }, []);
  return [val, set, ref];
}

/** Conserva el borrador del generador de pisos mientras se navega por el proyecto. */
export function useWorkAreaFloorEditor(
  projectCtx: Pick<ReturnType<typeof useProject>, 'pisos' | 'setPisos'>,
) {
  const [nSotanos, setNSotanos, nSotanosRef] = useSyncedRef<string>('');
  const [nPisos, setNPisos, nPisosRef] = useSyncedRef<string>('');
  const [altPiso, setAltPiso, altPisoRef] = useSyncedRef<string>('');
  const [altSotano, setAltSotano, altSotanoRef] = useSyncedRef<string>('');
  const [nptPiso1, setNptPiso1, nptPiso1Ref] = useSyncedRef<string>('');
  const [conCubierta, setConCubierta, conCubiertaRef] = useSyncedRef<boolean>(false);

  // Mantiene los inputs del generador sincronizados con la lista de pisos misma. Una vez
  // generada, la lista es la fuente de verdad (y lo único que sobrevive recargas — localStorage
  // ahora, restauración en la nube en un navegador nuevo), así que los inputs deben reflejarla
  // en lugar de quedarse en sus valores iniciales vacíos. Editar un input nunca cambia `pisos`,
  // por lo que este efecto solo se dispara cuando la lista realmente cambia (generar, agregar/
  // quitar manual, restauración en la nube) — nunca mientras se escribe.
  useEffect(() => {
    if (projectCtx.pisos.length === 0) return;
    const niveles = projectCtx.pisos.filter((p) => p.tipo === 'piso');
    const sotanos = projectCtx.pisos.filter((p) => p.tipo === 'sotano');
    if (niveles.length > 0) {
      setNPisos(String(niveles.length));
      const h = niveles[0].h;
      if (h) setAltPiso(String(h));
      const p1 = niveles.find((p) => p.n === 1);
      if (p1 && p1.npt !== '' && p1.npt != null) setNptPiso1(String(p1.npt));
    }
    if (sotanos.length > 0) {
      setNSotanos(String(sotanos.length));
      const h = sotanos[0].h;
      if (h) setAltSotano(String(h));
    }
    setConCubierta(projectCtx.pisos.some((p) => p.tipo === 'cubierta'));
  }, [
    projectCtx.pisos,
    setNPisos,
    setNSotanos,
    setAltPiso,
    setAltSotano,
    setNptPiso1,
    setConCubierta,
  ]);

  const [alertMsg, setAlertMsg] = useState<string | null>(null);
  const [nivelesGenerados, setNivelesGenerados] = useState<number | null>(null);

  useEffect(() => {
    if (!alertMsg) return;
    const t = setTimeout(() => setAlertMsg(null), 5000);
    return () => clearTimeout(t);
  }, [alertMsg]);

  const generarPisos = () => {
    setNivelesGenerados(null);
    const MAX = 50;
    const nSot = Math.min(parseIntInput(nSotanosRef.current) || 0, MAX);
    const nPis = Math.min(parseIntInput(nPisosRef.current) || 0, MAX);

    if (nPis > 0 && !nptPiso1Ref.current.trim()) {
      setAlertMsg('Ingrese NPT Piso 1');
      return;
    }
    let nSotFinal = nSot;
    if (nSot > 0 && !altSotanoRef.current.trim()) {
      nSotFinal = 0; // se ignoran los sótanos si no hay altura
      if (nPis === 0) {
        setAlertMsg('Ingrese la altura de sótano');
        return;
      }
    }
    if (nPis > 0 && !altPisoRef.current.trim()) {
      setAlertMsg('Ingrese la altura de entrepiso');
      return;
    }
    if (nPis === 0 && nSotFinal === 0) {
      setAlertMsg('Ingrese la cantidad de pisos o sótanos válidos');
      return;
    }

    const hPis = parseDecimalInput(altPisoRef.current) || 0;
    const hSot = parseDecimalInput(altSotanoRef.current) || 0;
    const npt1 = parseDecimalInput(nptPiso1Ref.current) || 0;
    const l: Piso[] = [];
    for (let i = nSotFinal; i >= 1; i--)
      l.push({
        id: 's' + i,
        n: -i,
        npt: +(npt1 - i * hSot).toFixed(2),
        ok: false,
        tipo: 'sotano',
        h: hSot.toFixed(2),
      });
    for (let i = 1; i <= nPis; i++)
      l.push({
        id: 'p' + i,
        n: i,
        npt: +(npt1 + (i - 1) * hPis).toFixed(2),
        ok: false,
        tipo: 'piso',
        h: hPis.toFixed(2),
      });
    if (conCubiertaRef.current)
      l.push({
        id: 'cub',
        n: 99,
        npt: +(npt1 + nPis * hPis).toFixed(2),
        ok: false,
        tipo: 'cubierta',
        h: hPis.toFixed(2),
      });
    projectCtx.setPisos(l);
    setAlertMsg(null);
    setNivelesGenerados(l.length);
  };

  const onIntChange = useCallback(
    (setter: (v: string) => void) => (e: ChangeEvent<HTMLInputElement>) => {
      const onlyDigits = e.target.value.replace(/[^\d]/g, '');
      setter(onlyDigits);
    },
    [],
  );
  const onIntBlur = useCallback(
    (setter: (v: string) => void) => (e: FocusEvent<HTMLInputElement>) => {
      const v = parseIntInput(e.target.value);
      if (v !== null) setter(String(v));
    },
    [],
  );
  const onDecChange = useCallback(
    (setter: (v: string) => void) => (e: ChangeEvent<HTMLInputElement>) => {
      const normalized = e.target.value.replace(/,/g, '.');
      setter(normalized);
    },
    [],
  );
  const onDecBlur = useCallback(
    (setter: (v: string) => void) => (e: FocusEvent<HTMLInputElement>) => {
      const v = parseDecimalInput(e.target.value);
      if (v !== null) {
        setter(v.toFixed(2));
      }
    },
    [],
  );

  const delPiso = (id: string | number) =>
    projectCtx.setPisos((prev: Piso[]) => prev.filter((p) => p.id !== id));

  const addPiso = () => {
    if (!altPisoRef.current.trim()) {
      setAlertMsg('Ingrese la altura de entrepiso');
      return;
    }
    projectCtx.setPisos((prev: Piso[]) => {
      const pisosPOS = prev.filter((p) => p.tipo === 'piso').sort((a, b) => b.n - a.n);
      const maxN = pisosPOS.length ? Math.max(...pisosPOS.map((p) => p.n)) : 0;
      const hPis = parseFloat(altPisoRef.current) || 0;
      const baseNpt = pisosPOS.length
        ? parseFloat(String(pisosPOS[0].npt)) || 0
        : parseFloat(nptPiso1Ref.current) || 0;
      const newNpt = +(baseNpt + (pisosPOS.length > 0 ? hPis : 0)).toFixed(2);
      const newPiso = {
        id: Date.now(),
        n: maxN + 1,
        npt: newNpt,
        ok: false,
        tipo: 'piso',
        h: hPis.toFixed(2),
      };
      const cubIx = prev.findIndex((p) => p.tipo === 'cubierta');
      const insertAt = cubIx >= 0 ? cubIx + 1 : 0;
      const copy = [...prev];
      copy.splice(insertAt, 0, newPiso);
      return copy;
    });
  };

  const addSotano = () => {
    if (!altSotanoRef.current.trim()) {
      setAlertMsg('Ingrese la altura de sótano');
      return;
    }
    projectCtx.setPisos((prev: Piso[]) => {
      const pisoNEG = prev.filter((p) => p.tipo === 'sotano').sort((a, b) => a.n - b.n);
      const minN = pisoNEG.length ? Math.min(...pisoNEG.map((p) => p.n)) : 0;
      const hSot = parseFloat(altSotanoRef.current) || 0;
      const baseNpt = pisoNEG.length
        ? parseFloat(String(pisoNEG[0].npt)) || 0
        : parseFloat(nptPiso1Ref.current) || 0;
      const newNpt = +(baseNpt - hSot).toFixed(2);
      const newSotano = {
        id: Date.now(),
        n: minN === 0 ? -1 : minN - 1,
        npt: newNpt,
        ok: false,
        tipo: 'sotano',
        h: hSot.toFixed(2),
      };
      return [...prev, newSotano];
    });
  };

  return {
    nSotanos,
    setNSotanos,
    nPisos,
    setNPisos,
    altPiso,
    setAltPiso,
    altSotano,
    setAltSotano,
    nptPiso1,
    setNptPiso1,
    conCubierta,
    setConCubierta,
    generarPisos,
    alertMsg,
    nivelesGenerados,
    setAlertMsg,
    onIntChange,
    onIntBlur,
    onDecChange,
    onDecBlur,
    delPiso,
    addPiso,
    addSotano,
  };
}
