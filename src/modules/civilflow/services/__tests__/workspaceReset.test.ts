import { describe, it, expect, beforeEach } from 'vitest';
import { clearLocalWorkspace } from '../workspaceReset.ts';
import { resetStorage, seedTrazos, trazosDe } from '../../../../test/storageHarness.ts';
import { leerDocDePlan, registrarDocEnMemoria } from '../../utils/readPlanDrawing.ts';

// RESET DEL WORKSPACE: qué sobrevive al abrir/cambiar de proyecto.
//
// Causa raíz que fijan estos tests (orig. usuario 2026-10-28: "los elementos de la cubierta
// desaparecen al cerrar la pestaña y reabrir el proyecto"): abrir un proyecto borraba TODO el
// namespace `civilflow_*`, incluida la caché local de trazos de cada piso
// (`civilflow_trazos_<planoId>`). Si el guardado en la nube de ese piso había fallado (o la BD
// quedó con una copia vacía), la única copia del dibujo moría en la apertura.
//
// Solo se conservan los planos del proyecto que se ABRE: la propagación enumera TODAS las
// claves de trazos del navegador, así que una copia de otro proyecto se colaría en los conteos
// (misma familia que el piso fantasma `_bak`). El logout y el borrado de proyecto no pasan
// planos: borran todo (equipo compartido / datos borrados a propósito).

const lsGet = (k: string) => localStorage.getItem(k);

describe('clearLocalWorkspace', () => {
  beforeEach(() => {
    resetStorage();
  });

  it('sin planosVigentes (logout / borrado de proyecto) borra también los trazos', () => {
    seedTrazos('101', { ts: Date.now(), ramales: [{ id: 'R1' }] });
    localStorage.setItem('civilflow_civilflow_proy', JSON.stringify({ nombre: 'A' }));

    clearLocalWorkspace();

    expect(lsGet('civilflow_trazos_101')).toBeNull();
    expect(lsGet('civilflow_civilflow_proy')).toBeNull();
  });

  it('al abrir proyecto conserva los trazos de SUS planos y limpia el resto', () => {
    seedTrazos('101', { ts: Date.now(), ramales: [{ id: 'RALL1', net: 'll' }] });
    seedTrazos('202', { ts: Date.now(), ramales: [{ id: 'AJENO', net: 'll' }] });
    localStorage.setItem('civilflow_civilflow_proy', JSON.stringify({ nombre: 'A' }));
    localStorage.setItem('civilflow_plans_meta', JSON.stringify([{ id: 101 }]));
    localStorage.setItem('civilflow_net_af', '#00dce5'); // preferencia del dispositivo
    localStorage.setItem('civilflow_pdf_hidden_nets', JSON.stringify(['gas']));

    clearLocalWorkspace({ planosVigentes: [101] });

    // El dibujo del piso del proyecto abierto sobrevive: es el respaldo de un guardado fallido.
    expect(trazosDe('101').ramales).toEqual([{ id: 'RALL1', net: 'll' }]);
    // El de OTRO proyecto no puede quedarse (la propagación enumera todas las claves).
    expect(lsGet('civilflow_trazos_202')).toBeNull();
    // El resto del workspace NO (evita que el proyecto anterior se mezcle con el entrante).
    expect(lsGet('civilflow_civilflow_proy')).toBeNull();
    expect(lsGet('civilflow_plans_meta')).toBeNull();
    expect(lsGet('civilflow_active_proyecto_id')).toBeNull();
    // Las preferencias del navegador siguen intactas.
    expect(lsGet('civilflow_net_af')).toBe('#00dce5');
    expect(lsGet('civilflow_pdf_hidden_nets')).toBe(JSON.stringify(['gas']));
  });

  it('un proyecto nuevo (lista vacía) no conserva trazos de nadie', () => {
    seedTrazos('101', { ts: Date.now(), ramales: [{ id: 'R1' }] });

    clearLocalWorkspace({ planosVigentes: [] });

    expect(lsGet('civilflow_trazos_101')).toBeNull();
  });

  it('crear otro proyecto deja el rescate intacto, sin montarlo como dibujo del nuevo', () => {
    seedTrazos('101', { ts: 1, ramales: [{ id: 'R1' }] });
    const key = 'civilflow_plano_borrador_rescate_u1:101';
    const borrador = lsGet('civilflow_trazos_101')!;
    localStorage.setItem(key, borrador);
    clearLocalWorkspace({ conservarRescates: true });
    expect(lsGet(key)).toBe(borrador);
    expect(lsGet('civilflow_trazos_101')).toBeNull();
    clearLocalWorkspace();
    expect(lsGet(key)).toBeNull();
  });

  it('un doc ilegible se conserva: puede ser el único respaldo del piso', () => {
    localStorage.setItem('civilflow_trazos_roto', '{esto no es json');

    clearLocalWorkspace({ planosVigentes: ['roto'] });

    expect(lsGet('civilflow_trazos_roto')).toBe('{esto no es json');
  });

  it('retirar el espejo invalida también el overlay en memoria del plano retirado (el vigente sobrevive)', () => {
    seedTrazos('101', { ts: 1, ramales: [{ id: 'VIGENTE' }] });
    seedTrazos('202', { ts: 1, ramales: [{ id: 'AJENO' }] });
    registrarDocEnMemoria('101', { ts: 2, ramales: [{ id: 'VIGENTE-MEM' }] });
    registrarDocEnMemoria('202', { ts: 2, ramales: [{ id: 'AJENO-MEM' }] });

    clearLocalWorkspace({ planosVigentes: [101] });

    // El retirado ya no se lee ni del espejo ni de la memoria.
    expect(leerDocDePlan('202')).toBeNull();
    // El vigente conserva su lectura (overlay incluido).
    const vigente = leerDocDePlan<{ ramales: Array<{ id: string }> }>('101');
    expect(vigente?.ramales[0].id).toBe('VIGENTE-MEM');
  });

  it('H-05: una copia SOLO en memoria (primer guardado falló por cuota) no sobrevive al cierre de sesión', () => {
    // Sin clave en localStorage: el fallo de cuota impidió el espejo, pero el overlay existe.
    registrarDocEnMemoria('303', { ts: 2, ramales: [{ id: 'SOLO-MEM' }] });
    expect(leerDocDePlan('303')).not.toBeNull();

    clearLocalWorkspace(); // logout / borrado de proyecto

    expect(leerDocDePlan('303')).toBeNull();
  });

  it('H-05: al abrir proyecto, la copia en memoria de un plano VIGENTE se conserva', () => {
    registrarDocEnMemoria('404', { ts: 2, ramales: [{ id: 'SOLO-MEM' }] });

    clearLocalWorkspace({ planosVigentes: [404] });

    expect(leerDocDePlan('404')).not.toBeNull();
  });

  it('abrir proyecto (A -> B) NO borra login ni pagos: solo el workspace viaja', () => {
    seedTrazos('101', { ts: 1, ramales: [{ id: 'DE-A' }] });
    seedTrazos('202', { ts: 2, ramales: [{ id: 'DE-B' }] });
    localStorage.setItem('civilflow_no_recordar', '1');
    localStorage.setItem('civilflow_pedido_pendiente', JSON.stringify({ modulos: ['flow'] }));
    localStorage.setItem('civilflow_pago_pendiente', JSON.stringify({ referencia: 'REF1' }));
    localStorage.setItem('civilflow_pago_pendiente_u1', JSON.stringify({ referencia: 'REF2' }));

    clearLocalWorkspace({ planosVigentes: [202], conservarRescates: true });

    // Login y recuperación de compra sobreviven al cambio de proyecto.
    expect(lsGet('civilflow_no_recordar')).toBe('1');
    expect(lsGet('civilflow_pedido_pendiente')).toBe(JSON.stringify({ modulos: ['flow'] }));
    expect(lsGet('civilflow_pago_pendiente')).toBe(JSON.stringify({ referencia: 'REF1' }));
    expect(lsGet('civilflow_pago_pendiente_u1')).toBe(JSON.stringify({ referencia: 'REF2' }));
    // Reabrir B nunca muestra trazos de A: la copia de A muere, la de B queda.
    expect(lsGet('civilflow_trazos_101')).toBeNull();
    expect(trazosDe('202').ramales).toEqual([{ id: 'DE-B' }]);
  });

  it('logout (limpiarCuentaYPagos) sí borra login y pagos pendientes', () => {
    localStorage.setItem('civilflow_no_recordar', '1');
    localStorage.setItem('civilflow_pedido_pendiente', JSON.stringify({ modulos: ['flow'] }));
    localStorage.setItem('civilflow_pago_pendiente', JSON.stringify({ referencia: 'REF1' }));
    localStorage.setItem('civilflow_pago_pendiente_u1', JSON.stringify({ referencia: 'REF2' }));
    seedTrazos('101', { ts: 1, ramales: [{ id: 'DE-A' }] });

    clearLocalWorkspace({ limpiarCuentaYPagos: true });

    expect(lsGet('civilflow_no_recordar')).toBeNull();
    expect(lsGet('civilflow_pedido_pendiente')).toBeNull();
    expect(lsGet('civilflow_pago_pendiente')).toBeNull();
    expect(lsGet('civilflow_pago_pendiente_u1')).toBeNull();
    expect(lsGet('civilflow_trazos_101')).toBeNull();
  });
});
