// Cola de guardado de trazos por plano: una sola secuencia en vuelo por plano y el ÚLTIMO
// documento pendiente (los intermedios se pisan entre sí). El envío real (RPC, borrador de
// rescate, diario) lo inyecta `strokesDb.ts` como ejecutor: esta pieza solo ordena y coalesce.
// En la app existe UNA instancia (`crearColaGuardadoTrazos` en `strokesDb.ts`); los planos
// distintos siguen en paralelo porque la cola es por clave de plano, no global.

/** Documento esperando turno, con el proyecto y la generación de sesión capturados al pedirlo. */
export interface EnvioTrazosPendiente {
  data: unknown;
  proyectoId: string | null;
  generacion: number;
}

/** Envía un documento ya sacado de la cola. Nunca rechaza: `true` si subió, `false` si quedó local. */
export type EjecutorEnvioTrazos = (
  planoId: string,
  envio: EnvioTrazosPendiente,
) => Promise<boolean>;

/** Superficie de la cola: encolar (coalesciendo pendings) y reiniciar para tests. */
export interface ColaGuardadoTrazos {
  encolar: (planoId: string, envio: EnvioTrazosPendiente) => Promise<boolean>;
  reiniciar: () => void;
}

interface TrazoPendiente extends EnvioTrazosPendiente {
  promesa: Promise<boolean>;
  resolver: (ok: boolean) => void;
  /** Generación de la cola al encolar (interna; distinta de `generacion` de sesión del envío): si `reiniciar()` la avanzó, el drenaje viejo NO toca este pendiente, cede el turno a un drenaje de la generación vigente. */
  generacionCola: number;
}

/** Crea la cola con el ejecutor dado: un drenaje por plano que envía el pendiente y, si llegaron más ediciones en vuelo, repite solo con la última (nunca una intermedia vieja).
 *  Ej: tres `encolar` del plano 501 con el primer envío en vuelo → el ejecutor recibe el 1º y el último; el 1º llamador resuelve con el 1º y los coalescidos con el último.
 *  @param ejecutar envío real (en `strokesDb.ts`, `doSaveTrazosToDB`). @returns la cola; `strokesDb.ts` crea una sola instancia para no duplicar secuencias. */
export function crearColaGuardadoTrazos(ejecutar: EjecutorEnvioTrazos): ColaGuardadoTrazos {
  const drenajes = new Map<string, Promise<void>>();
  const pendientes = new Map<string, TrazoPendiente>();
  // Token de generación de la cola: `reiniciar()` lo incrementa y los drenajes viejos dejan de
  // tomar pendientes (ver `iniciarDrenaje`), así un reinicio con envío en vuelo no crea un
  // segundo `ejecutar` concurrente del mismo plano que complete fuera de orden.
  let generacionActual = 0;

  /** Arranca el único drenaje de un plano para una generación de cola dada: toma el pendiente solo si es de esa generación; si el vivo es de una generación posterior (hubo `reiniciar()`), cede el turno a un drenaje nuevo de la generación vigente y termina — el envío viejo ya resolvió, así que nunca hay dos `ejecutar` a la vez. */
  function iniciarDrenaje(key: string, planoId: string, generacionDrenaje: number): void {
    // Caja con la promesa del drenaje: el finally la consulta por identidad después del
    // primer await (ya asignada) sin pelear con la inicialización de un `const`.
    const caja: { promesa: Promise<void> } = { promesa: Promise.resolve() };
    caja.promesa = (async () => {
      try {
        for (;;) {
          const siguiente = pendientes.get(key);
          if (!siguiente) break;
          if (siguiente.generacionCola !== generacionDrenaje) {
            iniciarDrenaje(key, planoId, siguiente.generacionCola);
            break;
          }
          pendientes.delete(key);
          siguiente.resolver(
            await ejecutar(planoId, {
              data: siguiente.data,
              proyectoId: siguiente.proyectoId,
              generacion: siguiente.generacion,
            }),
          );
        }
      } finally {
        // Solo borra SU entrada: una cesión pudo dejar paso a un drenaje nuevo.
        if (drenajes.get(key) === caja.promesa) drenajes.delete(key);
      }
    })();
    drenajes.set(key, caja.promesa);
  }

  return {
    /** Pide guardar un plano: si ya hay uno esperando turno, lo pisa con este último (proyecto/generación incluidos) y devuelve la promesa compartida del pendiente vivo; si no, lo encola y arranca el único drenaje de ese plano. Ej: plano 501 con envío en vuelo, `encolar(501, ts 2000)` y `encolar(501, ts 3000)` → solo viajan ts 1000 (en vuelo) y ts 3000. */
    encolar(planoId: string, envio: EnvioTrazosPendiente): Promise<boolean> {
      const key = String(planoId);

      // Ya hay un doc esperando turno: se reemplaza por el más nuevo (cola de 1). Todos los
      // llamadores comparten la promesa del pendiente vivo, que resuelve con el resultado del
      // ÚLTIMO estado enviado.
      const pendiente = pendientes.get(key);
      if (pendiente) {
        pendiente.data = envio.data;
        pendiente.proyectoId = envio.proyectoId;
        pendiente.generacion = envio.generacion;
        pendiente.generacionCola = generacionActual;
        return pendiente.promesa;
      }

      let resolver!: (ok: boolean) => void;
      const promesa = new Promise<boolean>((res) => {
        resolver = res;
      });
      pendientes.set(key, { ...envio, promesa, resolver, generacionCola: generacionActual });

      // Un solo drenaje por plano: toma el pendiente, lo vacía y lo envía; si llegaron más
      // ediciones mientras el envío estaba en vuelo, el bucle repite con la última. Si hubo
      // `reiniciar()` el drenaje viejo conserva su entrada hasta que su `ejecutar` resuelva y
      // entonces cede el pendiente nuevo (ver `iniciarDrenaje`), nunca en paralelo.
      if (!drenajes.has(key)) iniciarDrenaje(key, planoId, generacionActual);
      return promesa;
    },

    /** Vacía la cola (tests): cierra los pendientes huérfanos con `false` para que nadie quede esperando, avanza la generación y deja la cola usable. No limpia `drenajes`: un envío puede seguir en vuelo y su drenaje conserva la entrada hasta que resuelva; al despertar ve la generación vieja y cede el pendiente nuevo a un drenaje de la generación vigente (un `encolar` posterior a la misma clave no arranca un segundo `ejecutar` concurrente). */
    reiniciar(): void {
      generacionActual += 1;
      // Un pendiente huérfano dejaría promesas sin resolver: se cierran antes de vaciar.
      for (const pendiente of pendientes.values()) pendiente.resolver(false);
      pendientes.clear();
    },
  };
}
