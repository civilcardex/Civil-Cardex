import type { PlanoBajante } from '../../../lib/PlanoEngine/PlanoState.ts';
import { useDrawingElementContextMenu, type ProbedElement } from './context.ts';
import { BajanteMenu } from './bajanteMenu';
import { BombaAsociarBajantesSection } from './pumpMenu';
import { GabineteMenu } from './cabinetMenu';
import { CodeMenu, CanalMenu, RectFuegoMenu, MuroMenu } from './otherMenus.tsx';
import { GuideLineMenu } from './guideLineMenu.tsx';
import { RamalMenu } from './ramalMenu';
import { assertNever } from '../../../lib/PlanoEngine/nodeTypes.ts';

/** Secciones del menú según el tipo de elemento pinchado: bomba, gabinete, bajante, área,
 *  guía/muro o ramal. Ej: clic derecho en un ramal -> menú de ramal; en un baño -> bajante. */
export function ElementMenuSections() {
  const ctx = useDrawingElementContextMenu();
  const { contextMenuState, setContextMenuState } = ctx;
  const element = contextMenuState.element as ProbedElement;
  // Las BOMBAS no tienen menú contextual (orig. usuario): toda su gestión se hace desde la
  // caja que las originó ("Bomba asociada") y desde el bajante asociado.
  // BOMBA (orig. usuario): menú propio con la lista de bajantes del piso superior a asociar —
  // la creación/solo-lectura sigue en la caja que la originó.
  const isBombaMenu = element.tipo === 'bomba';
  const isBajanteTipo =
    element.tipo === 'bajante' ||
    element.tipo === 'montante' ||
    element.tipo === 'caja_san' ||
    element.tipo === 'caja_ll' ||
    element.tipo === 'gabinete' ||
    element.id?.startsWith('B');
  const isArea = element.id?.startsWith('AR');
  // Las líneas guía también llevan `pts` (reutilizado para la detección de clics) pero nunca
  // deben caer en RamalMenu, que asume que existe todo campo exclusivo de PlanoRamal
  // (accesorios por red, diámetro, etc.).
  const isGuide = element.id?.startsWith('GL');
  const hasPts = !!element.pts && !isGuide;
  const tipo = element.tipo;
  // Menú por tipo de nodo puntual (cola de la cadena de enrutado): switch exhaustivo —
  // si mañana aparece una variante nueva, el compilador obliga a decidir su menú aquí.
  const menuPorTipoNodo = () => {
    switch (tipo) {
      case 'contador':
      case 'calentador':
        return <CodeMenu />;
      case 'canal':
        return <CanalMenu />;
      case 'bajante':
      case 'montante':
      case 'caja_san':
      case 'caja_ll':
      case 'gabinete':
      case 'bomba':
      case 'red_publica':
      case 'ramal':
      case 'tributario':
      case undefined:
        return null;
      default:
        return assertNever(tipo);
    }
  };

  return (
    <>
      {isBombaMenu ? (
        <BombaAsociarBajantesSection
          engineRef={ctx.engineRef}
          plans={ctx.planosCtx?.plans || []}
          bomba={element as unknown as PlanoBajante}
          triggerConfirm={ctx.triggerConfirm}
          onChanged={() =>
            setContextMenuState((prev) => (prev ? { ...prev, element: { ...prev.element } } : null))
          }
        />
      ) : tipo === 'gabinete' ? (
        /* Gabinete GABn (ped. usuario): menú mínimo SOLO con "Ramales asociados" — antes
         * del isBajanteTipo (gabinete es un bajante, caería en el menú completo). */
        <GabineteMenu />
      ) : isBajanteTipo && !hasPts ? (
        <BajanteMenu />
      ) : isArea && (element as { net?: string }).net === 'rci' ? (
        /* Área de la red rci (ped. usuario): SOLO la sección rectángulo de fuego. */
        <RectFuegoMenu />
      ) : isArea ? (
        <CodeMenu />
      ) : isGuide && (element as { esMuro?: boolean }).esMuro ? (
        /* MURO (guía esMuro): menú reducido — solo «Quitar muro» (ped. usuario). */
        <MuroMenu />
      ) : isGuide ? (
        <GuideLineMenu />
      ) : hasPts ? (
        <RamalMenu />
      ) : (
        menuPorTipoNodo()
      )}
    </>
  );
}
