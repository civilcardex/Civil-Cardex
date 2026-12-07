import { useEffect, useRef, useState } from 'react';
import { propagarAparatosPresion } from '../../utils/propagation';
import { EV_STORAGE } from '../../utils/fixtureEvents.ts';

// ponytail: las 4 lecturas try/catch del libro de aparatos (la firma que decide si re-corre la
// propagación) comparten una sola lectura. null = localStorage lanzó (modo privado/cuota) —
// cada llamada decide con null qué hacer, igual que sus catch: 2 abortan la corrida y 2
// conservan la firma previa. Ej: libro '{"RAF1_abc": {"lvm":2}}' → esa misma cadena.
const leerLibroAparatos = (): string | null => {
  try {
    return localStorage.getItem('civilflow_aparatos_by_tramo_v2') || '';
  } catch {
    return null;
  }
};

/** Re-corre la propagación de aparatos (conteos por tramo) de la red af (Agua Fría)/ac (Agua Caliente)
 *  cuando el libro de aparatos en disco cambia. Devuelve `propTick`, el tick que invalida los memos
 *  que leen los libros de herencia. Ej: otro piso escribe conteos y despacha EV_STORAGE → sube el tick. */
export function useAparatosPropagation(networkType: 'af' | 'ac'): { propTick: number } {
  // Asegura claves = carga (propia + heredada) antes de leer totales; idempotente. El
  // listener re-corre cuando otra superficie escribe conteos (auditoría #5: la primera
  // pintura pre-propagación mostraba solo-propios y quedaba congelada hasta remontar).
  // Guarda anti-loop: la propagación despacha EV_STORAGE siempre (aunque no cambie nada);
  // solo se re-corre si la firma del disco cambió desde la última corrida.
  const firmaRef = useRef('');
  const [propTick, setPropTick] = useState(0);
  useEffect(() => {
    const correr = (): void => {
      const firma = leerLibroAparatos();
      if (firma === null) return;
      if (firma === firmaRef.current && firmaRef.current !== '') return;
      firmaRef.current = firma;
      propagarAparatosPresion(networkType);
      const firmaPost = leerLibroAparatos();
      if (firmaPost !== null) firmaRef.current = firmaPost;
    };
    // El listener se registra ANTES de la corrida inicial: la propagación despacha
    // EV_STORAGE, y sin listener en ese instante nadie invalida los memos que leen los
    // libros de herencia (el montaje quedaba con el libro viejo).
    const h = (): void => setPropTick((x) => x + 1);
    window.addEventListener(EV_STORAGE, h);
    correr();
    return () => window.removeEventListener(EV_STORAGE, h);
  }, [networkType]);
  useEffect(() => {
    if (propTick === 0) return;
    const firma = leerLibroAparatos();
    if (firma === null) return;
    if (firma === firmaRef.current) return;
    firmaRef.current = firma;
    propagarAparatosPresion(networkType);
    const firmaPost = leerLibroAparatos();
    if (firmaPost !== null) firmaRef.current = firmaPost;
  }, [propTick, networkType]);
  return { propTick };
}
