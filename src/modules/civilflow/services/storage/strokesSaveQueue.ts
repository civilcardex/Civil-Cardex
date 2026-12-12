// Cola de guardado de trazos por plano: una sola secuencia en vuelo por plano y el ÚLTIMO
// documento pendiente (los intermedios se pisan entre sí). El envío real (RPC, borrador de
// rescate, diario) lo inyecta `strokesDb.ts` como ejecutor: esta pieza solo ordena y coalesce.
// En la app existe UNA instancia (`crearColaGuardadoTrazos` en `strokesDb.ts`); los planos
// distintos siguen en paralelo porque la cola es por clave de plano, no global.

/** Documento esperando turno con proyectoId/generacion capturados al encolar, para que el ejecutor distinga envíos de otra sesión/proyecto.
 * Ej: encolar('501',{proyectoId:'P1',generacion:3}) en vuelo → el ejecutor recibe esa misma foto, no el proyecto actual. */
export interface EnvioTrazosPendiente {
  data: unknown;
  proyectoId: string | null;
  generacion: number;
}

/** Envía un documento ya drenado de la cola devolviendo si subió: contrato sin rechazos, para que la cola resuelva siempre a cada llamador.
 * Ej: ejecutor de strokesDb (doSaveTrazosToDB) sin sesión → false, no throw. */
export type EjecutorEnvioTrazos = (
  planoId: string,
  envio: EnvioTrazosPendiente,
) => Promise<boolean>;

export interface ColaGuardadoTrazos {
  encolar: (planoId: string, envio: EnvioTrazosPendiente) => Promise<boolean>;
  reiniciar: () => void;
}

interface TrazoPendiente extends EnvioTrazosPendiente {
  promesa: Promise<boolean>;
  resolver: (ok: boolean) => void;
  /** Generación de cola al encolar, distinta de la de sesión: si reiniciar() avanzó, el drenaje viejo cede el pendiente en vez de ejecutarlo.
   * Ej: drenaje gen 0 ve pendiente generacionCola 1 → arranca drenaje gen 1 y termina. */
  generacionCola: number;
}

/** Crea la cola de un ejecutor: un drenaje por plano que repite solo con la última edición en vuelo, nunca una intermedia vieja.
 * Ej: 3 encolar(501) con el 1º en vuelo → el ejecutor recibe el 1º y el último; los coalescidos resuelven con el resultado del último. */
export function crearColaGuardadoTrazos(ejecutar: EjecutorEnvioTrazos): ColaGuardadoTrazos {
  const drenajes = new Map<string, Promise<void>>();
  const pendientes = new Map<string, TrazoPendiente>();
  // Token de generación de la cola: `reiniciar()` lo incrementa y los drenajes viejos dejan de
  // tomar pendientes (ver `iniciarDrenaje`), así un reinicio con envío en vuelo no crea un
  // segundo `ejecutar` concurrente del mismo plano que complete fuera de orden.
  let generacionActual = 0;

  /** Arranca el único drenaje de un plano para una generación: si el pendiente es de generación posterior (hubo reiniciar()), le cede el turno a un drenaje nuevo, así nunca corren dos ejecuciones del mismo plano.
   * Ej: llega pendiente generacionCola=1 con drenaje de gen 0 → inicia drenaje gen 1 y este termina sin ejecutar. */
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
    /** Pide guardar un plano pisando el pendiente vivo (proyecto/generación incluidos) y compartiendo su promesa: cola de 1 para no enviar intermedios viejos.
     * Ej: doc ts (marca de tiempo en ms) 1000 en vuelo + encolar(doc ts 2000) + encolar(doc ts 3000) → viajan el de 1000 y el de 3000. */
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

    /** Vacía pendientes cerrando sus promesas false y avanza la generación de cola, para que ningún test quede esperando sin romper el envío en vuelo.
     * No borra drenajes: al despertar, el viejo cede el pendiente nuevo a la generación vigente. Ej: pendiente de 501 → reiniciar() lo resuelve false. */
    reiniciar(): void {
      generacionActual += 1;
      // Un pendiente huérfano dejaría promesas sin resolver: se cierran antes de vaciar.
      for (const pendiente of pendientes.values()) pendiente.resolver(false);
      pendientes.clear();
    },
  };
}
