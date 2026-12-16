// Consulta de equipo (cupo efectivo y fin de ampliación) de las suscripciones activas de los
// módulos elegidos en /pricing: una firma (usuario + intento + filas elegidas) manda y una
// respuesta tardía de otra firma se DESCARTA (flag `vigente` al desmontar/cambiar la firma),
// así nunca pisa la selección nueva. Misma firma → ninguna petición nueva.
import { useEffect, useMemo, useState } from 'react';
import { type ModuloId } from '../../lib/subscriptions/catalog.ts';
import { leerEquipo, type EquipoSuscripcion } from '../../lib/subscriptions/companyService.ts';
import { estaActiva, type SuscripcionRow } from '../../lib/subscriptions/subscriptionsService.ts';

/** Entrada de la consulta de equipo: filas del usuario, selección efectiva y modo/puestos locales. */
export interface EntradaEquipoPricing {
  userId: string | null;
  rows: SuscripcionRow[];
  seleccionEfectiva: Set<ModuloId>;
  /** Módulo a ampliar (?tipo=ampliacion), si aplica; fuerza modo empresarial y sugiere cupo+1. */
  moduloAmpliar: ModuloId | undefined;
  modoLocal: 'individual' | 'empresarial';
  puestosLocales: Record<ModuloId, number>;
}

/** Equipos de las suscripciones activas elegidas: cupo efectivo/fin de ampliación por módulo, con descarte de respuestas obsoletas.
 *  Ej: cambia la selección de flow a manage a mitad de consulta → la respuesta de flow llega tarde y se ignora. */
export function usePricingTeam({
  userId,
  rows,
  seleccionEfectiva,
  moduloAmpliar,
  modoLocal,
  puestosLocales,
}: EntradaEquipoPricing) {
  const [intentoEquipo, setIntentoEquipo] = useState(0);
  const [consultaEquipo, setConsultaEquipo] = useState<{
    firma: string;
    equipos: Partial<Record<ModuloId, EquipoSuscripcion>>;
    fallida: boolean;
  }>();

  /** Reintentar la consulta de equipo (botón de error y «cupo cambiado» del checkout): bump de la firma → nueva ronda. */
  function reintentarEquipo() {
    setIntentoEquipo((anterior) => anterior + 1);
  }

  const filasEquipo = rows.filter((fila) => seleccionEfectiva.has(fila.modulo) && estaActiva(fila));
  const firmaEquipo = JSON.stringify([
    userId,
    intentoEquipo,
    ...filasEquipo.map(({ id, modulo, puestos, fecha_fin }) => [id, modulo, puestos, fecha_fin]),
  ]);
  const equipoRequerido = filasEquipo.length > 0;
  const equipos = consultaEquipo?.firma === firmaEquipo ? consultaEquipo : undefined;
  useEffect(() => {
    const [, , ...filas] = JSON.parse(firmaEquipo) as [
      string | null,
      number,
      ...[number, ModuloId, number | undefined, string][],
    ];
    if (!filas.length) return;
    let vigente = true;
    void Promise.all(
      filas.map(async ([id, modulo]) => [modulo, (await leerEquipo(id)).data] as const),
    )
      .then((resultados) => {
        if (!vigente) return;
        const disponibles: Partial<Record<ModuloId, EquipoSuscripcion>> = {};
        for (const [modulo, equipo] of resultados) {
          if (equipo) disponibles[modulo] = equipo;
        }
        setConsultaEquipo({
          firma: firmaEquipo,
          equipos: disponibles,
          fallida: resultados.some(([, equipo]) => !equipo),
        });
      })
      .catch(() => {
        if (vigente) setConsultaEquipo({ firma: firmaEquipo, equipos: {}, fallida: true });
      });
    return () => {
      vigente = false;
    };
  }, [firmaEquipo]);

  const filaAmpliar = filasEquipo.find((fila) => fila.modulo === moduloAmpliar);
  const equipoAmpliar = moduloAmpliar ? equipos?.equipos[moduloAmpliar] : undefined;
  const modo = moduloAmpliar ? 'empresarial' : modoLocal;
  const puestos = useMemo(
    () =>
      moduloAmpliar && equipoAmpliar
        ? { ...puestosLocales, [moduloAmpliar]: Math.max(2, equipoAmpliar.cupo + 1) }
        : puestosLocales,
    [moduloAmpliar, equipoAmpliar, puestosLocales],
  );

  return {
    equipos,
    equipoRequerido,
    /** Sin equipo requerido, o con respuesta de la firma vigente y sin fallo. */
    equipoListo: !equipoRequerido || Boolean(equipos && !equipos.fallida),
    filaAmpliar,
    equipoAmpliar,
    modo,
    puestos,
    reintentarEquipo,
  };
}
