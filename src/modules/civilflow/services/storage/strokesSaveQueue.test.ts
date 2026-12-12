import { describe, it, expect, vi } from 'vitest';
import { crearColaGuardadoTrazos, type EnvioTrazosPendiente } from './strokesSaveQueue.ts';

// Caracterización de la cola extraída de strokesDb (A-STROKES): una sola secuencia por plano,
// coalescencia de pendings (gana el ÚLTIMO pedido, los intermedios no viajan) y ningún pending
// perdido cuando el envío en vuelo falla. La integración con el RPC real la cubren
// strokesSaveQueue/strokesRpcFailure en services/__tests__/.

const envio = (ts: number): EnvioTrazosPendiente => ({
  data: { ramales: [{ id: 'R1' }], ts },
  proyectoId: '11111111-1111-4111-8111-111111111111',
  generacion: 0,
});

/** Ejecutor diferido: cada envío queda en vuelo hasta que el test lo confirma. */
function ejecutorDiferido() {
  const llamados: Array<{ planoId: string; envio: EnvioTrazosPendiente }> = [];
  const respuestas: Array<(ok: boolean) => void> = [];
  const ejecutar = vi.fn(
    (planoId: string, e: EnvioTrazosPendiente) =>
      new Promise<boolean>((res) => {
        llamados.push({ planoId, envio: e });
        respuestas.push(res);
      }),
  );
  return { ejecutar, llamados, respuestas };
}

describe('crearColaGuardadoTrazos (una secuencia por plano)', () => {
  it('tres guardados solapados del mismo plano: viaja el primero y el ÚLTIMO pendiente, sin intercalar versiones', async () => {
    const { ejecutar, llamados, respuestas } = ejecutorDiferido();
    const cola = crearColaGuardadoTrazos(ejecutar);

    const p1 = cola.encolar('501', envio(1000));
    const p2 = cola.encolar('501', envio(2000));
    const p3 = cola.encolar('501', envio(3000));

    // Solo el primero salió; el segundo quedó pendiente y el tercero lo pisó (misma promesa).
    expect(llamados).toHaveLength(1);
    expect(llamados[0].envio.data).toEqual({ ramales: [{ id: 'R1' }], ts: 1000 });
    expect(p2).toBe(p3);

    respuestas[0](true);
    await vi.waitFor(() => expect(llamados).toHaveLength(2));
    // El intermedio (2000) nunca viajó: el segundo envío es el último pedido (3000).
    expect(llamados[1].envio.data).toEqual({ ramales: [{ id: 'R1' }], ts: 3000 });

    respuestas[1](true);
    await expect(p1).resolves.toBe(true);
    await expect(p2).resolves.toBe(true);
    await expect(p3).resolves.toBe(true);
    expect(ejecutar).toHaveBeenCalledTimes(2);
  });

  it('si el envío en vuelo falla, el último pendiente se envía igual (no se pierde)', async () => {
    const { ejecutar, llamados, respuestas } = ejecutorDiferido();
    const cola = crearColaGuardadoTrazos(ejecutar);

    const primero = cola.encolar('501', envio(1000));
    const ultimo = cola.encolar('501', envio(2000));

    respuestas[0](false);
    await vi.waitFor(() => expect(llamados).toHaveLength(2));
    expect(llamados[1].envio.data).toEqual({ ramales: [{ id: 'R1' }], ts: 2000 });

    respuestas[1](true);
    await expect(primero).resolves.toBe(false);
    await expect(ultimo).resolves.toBe(true);
  });

  it('el pendiente coalescido conserva proyecto y generación del ÚLTIMO pedido', async () => {
    const { ejecutar, llamados, respuestas } = ejecutorDiferido();
    const cola = crearColaGuardadoTrazos(ejecutar);

    const primero = cola.encolar('501', envio(1000));
    const ultimo = cola.encolar('501', {
      data: { ramales: [{ id: 'R1' }], ts: 2000 },
      proyectoId: '22222222-2222-4222-8222-222222222222',
      generacion: 7,
    });

    respuestas[0](true);
    await vi.waitFor(() => expect(llamados).toHaveLength(2));
    expect(llamados[1].envio.proyectoId).toBe('22222222-2222-4222-8222-222222222222');
    expect(llamados[1].envio.generacion).toBe(7);

    respuestas[1](false);
    await expect(primero).resolves.toBe(true);
    await expect(ultimo).resolves.toBe(false);
  });

  it('planos distintos siguen en paralelo: una secuencia por plano, no global', async () => {
    const { ejecutar, llamados, respuestas } = ejecutorDiferido();
    const cola = crearColaGuardadoTrazos(ejecutar);

    const a = cola.encolar('501', envio(1));
    const b = cola.encolar('502', envio(2));

    expect(llamados.map((l) => l.planoId)).toEqual(['501', '502']);
    for (const res of respuestas.splice(0)) res(true);
    await expect(a).resolves.toBe(true);
    await expect(b).resolves.toBe(true);
  });

  it('reiniciar cierra los pendientes huérfanos con false y deja la cola usable', async () => {
    const { ejecutar, llamados, respuestas } = ejecutorDiferido();
    const cola = crearColaGuardadoTrazos(ejecutar);

    const enVuelo = cola.encolar('501', envio(1000));
    const pendiente = cola.encolar('501', envio(2000));
    cola.reiniciar();
    await expect(pendiente).resolves.toBe(false);

    // El drenaje viejo seguía en vuelo: al confirmarlo no resucita el pendiente reiniciado.
    respuestas[0](true);
    await expect(enVuelo).resolves.toBe(true);
    expect(llamados).toHaveLength(1);

    const nuevo = cola.encolar('501', envio(3000));
    await vi.waitFor(() => expect(llamados).toHaveLength(2));
    respuestas[1](true);
    await expect(nuevo).resolves.toBe(true);
  });

  it('reiniciar con envío en vuelo: encolar la misma clave NO arranca en paralelo; al resolver el viejo, el nuevo viaja una sola vez y en orden', async () => {
    const { ejecutar, llamados, respuestas } = ejecutorDiferido();
    const cola = crearColaGuardadoTrazos(ejecutar);

    const enVuelo = cola.encolar('501', envio(1000));
    cola.reiniciar();

    // Intercalación clave (distinta a la del test anterior): se encola ANTES de resolver el
    // envío viejo. El drenaje viejo conserva su entrada, así que el ejecutor aún no recibe
    // el segundo documento: nada de dos RPC concurrentes del mismo plano.
    const nuevo = cola.encolar('501', envio(3000));
    const pisado = cola.encolar('501', envio(4000));
    expect(pisado).toBe(nuevo);
    expect(llamados).toHaveLength(1);

    respuestas[0](true);
    await expect(enVuelo).resolves.toBe(true);
    await vi.waitFor(() => expect(llamados).toHaveLength(2));
    // Solo viajó el ÚLTIMO pedido tras el reinicio (4000), una sola vez y después del viejo.
    expect(llamados[1].envio.data).toEqual({ ramales: [{ id: 'R1' }], ts: 4000 });

    respuestas[1](true);
    await expect(nuevo).resolves.toBe(true);
    await expect(pisado).resolves.toBe(true);
    expect(ejecutar).toHaveBeenCalledTimes(2);
  });
});
