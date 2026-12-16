// La verdad vive en src/lib/workspaceRoutes.ts (funciones puras, sin componentes).
// Este módulo solo reexporta para no tocar a los consumidores existentes durante la migración.
export {
  CM_CATALOGOS,
  CM_SECCIONES,
  TAB_SLUGS,
  TAB_SLUGS_NUEVOS,
  extraerSufijoFlow,
  extraerSufijoManager,
  normalizarRutaAreaTrabajo,
  parseFlowPath,
  parseFlowSplat,
  parseManagerPath,
  parseManagerSplat,
  proyectoDesdeRuta,
  rutaCatalogo,
  rutaEmpresa,
  rutaFlow,
  rutaManager,
  rutaPerfil,
  rutaVisor,
  type FamiliaRutas,
} from '../../../../lib/workspaceRoutes.ts';
