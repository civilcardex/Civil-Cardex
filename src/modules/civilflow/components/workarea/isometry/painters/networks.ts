import { NETS } from '../../../../lib/PlanoEngine/PlanoState.ts';
import { splitPtr } from '../../../../utils/keys.ts';
import { dibujaCodoIso } from '../elbowIso.ts';
import {
  CODO_RADIO,
  construyeJuncCodo,
  nivelDePlanId,
  preparaCodos,
  recortaExtremoCodo,
} from '../elbowTrim.ts';
import { project, ISO_SCALE, type IsoRamal, type IsoBajante } from '../geometry';
import { calculaConexionVertical, calculaSpansVerticales } from './isometryConnections.ts';
import { drawIsoCuboid } from '../isoDrawUtils.ts';
import { pintaAccesoriosRciIso } from './rciAccesoriosIso';
import type { IsoSegment } from '../useIsometryInteraction.ts';
import type { PlanItem } from '../../../../context/PlansContext.tsx';
import type { VistaIso } from './isoView.ts';

/* El resolver de destino entre pisos vive en bajanteTarget.ts (revisión 2026-12-11). */

/** ¿Se dibuja esta bajante/montante con el filtro de pisos activo? Su piso visible → sí; piso
 * oculto pero descarga en piso visible → sí (la tubería cruza); sin descarga o con descarga
 * oculta → no. Ej: bajante del piso 2 con pisos visibles {1,3} y descarga en el 3 → true; con
 * descarga en el 2 → false. El pase de canales (channels.ts) aplica el mismo criterio. */
export function bajanteVisible(
  b: IsoBajante,
  pisosVisibles: Set<number> | null,
  confirmedPlanos: PlanItem[],
): boolean {
  if (!pisosVisibles || pisosVisibles.has(b.planNivel)) return true;
  if (!b.descargaEnId) return false;
  return pisosVisibles.has(nivelDePlanId(confirmedPlanos, splitPtr(b.descargaEnId, '')[0]) ?? NaN);
}

/** Pase 3 de la isometría: dibuja las redes activas — primero los ramales (con recorte exacto
 * de codos) y luego las bajantes/montantes de cada red, con su conector entre pisos resuelto y
 * el círculo con flecha de dirección en su piso propio. Ej: la red san (Sanitaria) pinta sus
 * ramales en el color de la red y cada bajante como columna vertical con flecha "Baja". */
export function pintaRedes(args: {
  ctx: CanvasRenderingContext2D;
  dataByNet: Record<string, { ramales: IsoRamal[]; bajantes: IsoBajante[] }>;
  activeNets: Set<string>;
  profByNet: Record<string, number>;
  nptMap: Record<number, number>;
  selTramo: string | null;
  pisosVisibles: Set<number> | null;
  confirmedPlanos: PlanItem[];
  segments: IsoSegment[];
  vista: VistaIso;
  getIsoCoords: (px: number, py: number, nivel: number) => { x: number; y: number };
  getZPix: (zMm: number, nivel?: number) => number;
}): void {
  const {
    ctx,
    dataByNet,
    activeNets,
    profByNet,
    nptMap,
    selTramo,
    pisosVisibles,
    confirmedPlanos,
    segments,
    vista,
    getIsoCoords,
    getZPix,
  } = args;
  const { rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy } = vista;
  // Dibuja cada red activa
  for (const [netId, netData] of Object.entries(dataByNet)) {
    if (!activeNets.has(netId)) continue;
    const netColor = NETS.find((n) => n.id === netId)?.col || '#888';
    const prof = profByNet[netId] ?? 0;

    ctx.strokeStyle = netColor;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';

    const projPt = (px: number, py: number, pz: number) =>
      project(px, py, pz, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy);

    // Codos 90° de bajantes/montantes PREPARADOS antes del loop de ramales: por elemento
    // con ramal conectado calcula el vértice (intersección ramal × vertical del centro),
    // el lado donde el tubo sigue y el recorte EXACTO del ramal a su tangencia.
    const proyectaNet = (iso: { x: number; y: number }, zP: number) =>
      project(iso.x, iso.y, zP, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy);
    const codoJunc = construyeJuncCodo(netData.bajantes, pisosVisibles, confirmedPlanos);
    const codo = preparaCodos({
      bajantes: netData.bajantes,
      ramales: netData.ramales,
      proyecta: proyectaNet,
      isoDe: getIsoCoords,
      nptMap,
      prof,
      getZPix,
      zoom,
    });
    const spansVert = calculaSpansVerticales({
      bajantes: netData.bajantes,
      netData,
      nptMap,
      profByNet,
      getIsoCoords,
      getZPix,
      proyectaNet,
      esVisible: (bb) => bajanteVisible(bb, pisosVisibles, confirmedPlanos),
    });

    // Rectángulo acostado en el plano del piso (cajas CAN/CALL y red_publica): esquinas en
    // unidades iso (1 m = ISO_SCALE) proyectadas a los 4 vértices, solo trazo.
    const drawIsoRect = (
      iso: { x: number; y: number },
      zPix: number,
      wM: number,
      dM: number,
      stroke: string,
      lw: number,
    ) => {
      const hw = (wM / 2) * ISO_SCALE;
      const hd = (dM / 2) * ISO_SCALE;
      const corners: [number, number][] = [
        [iso.x - hw, iso.y - hd],
        [iso.x + hw, iso.y - hd],
        [iso.x + hw, iso.y + hd],
        [iso.x - hw, iso.y + hd],
      ];
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const pr = project(
          corners[i][0],
          corners[i][1],
          zPix,
          rotZ,
          rotX,
          scaleZ,
          zoom,
          offX,
          offY,
          cx,
          cy,
        );
        if (i === 0) ctx.moveTo(pr.sx, pr.sy);
        else ctx.lineTo(pr.sx, pr.sy);
      }
      ctx.closePath();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    };
    for (const r of netData.ramales) {
      // Piso oculto por el usuario → fuera (los ramales no cruzan pisos).
      if (pisosVisibles && !pisosVisibles.has(r.planNivel)) continue;
      // `prof` (Parámetros de Diseño > Materiales por red > "Profundidad de instalación
      // respecto a NPT") se guarda NEGATIVO para instalaciones bajo losa (p. ej. sanitaria
      // -0.70). En esta proyección un z MÁS POSITIVO se renderiza MÁS ABAJO en pantalla (ver
      // project() en geometry.ts: y2 crece con z en el rotX=-45° por defecto), por lo que una
      // profundidad negativa debe RESTARSE para empujar el trazo hacia abajo — sumarla (el
      // comportamiento anterior) empujaba los trazos hacia arriba.
      const z = (nptMap[r.planNivel] || 0) - prof * 1000;
      const z_pix = getZPix(z, r.planNivel);
      const pts = r.pts;
      if (pts.length < 2) continue;
      // Extremo que toca un bajante/montante CON codo: recorte exacto a la tangencia
      // (distancia preparada por preparaCodos; si no hay prep, sin recorte). Clave con planId:
      // el mismo id de ramal existe en varios pisos y todos se dibujan en la isometría.
      const t0C = codo.porRamal.get(`${r.planId}:${r.id}:0`);
      const tLC = codo.porRamal.get(`${r.planId}:${r.id}:1`);
      const k0 =
        t0C !== undefined ||
        codoJunc.has(`${Math.round(pts[0][0] * 10)}|${Math.round(pts[0][1] * 10)}|${r.planNivel}`);
      const kL =
        tLC !== undefined ||
        codoJunc.has(
          `${Math.round(pts[pts.length - 1][0] * 10)}|${Math.round(pts[pts.length - 1][1] * 10)}|${r.planNivel}`,
        );
      const selKey = `${netId}:${r.planId}:${r.id}`;
      const isSel = selKey === selTramo;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p =
          k0 && i === 0
            ? recortaExtremoCodo(pts[0], pts[1], t0C ?? 0)
            : kL && i === pts.length - 1
              ? recortaExtremoCodo(pts[pts.length - 1], pts[pts.length - 2], tLC ?? 0)
              : pts[i];
        const iso = getIsoCoords(p[0], p[1], r.planNivel);
        const pr = project(iso.x, iso.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy);
        if (i === 0) ctx.moveTo(pr.sx, pr.sy);
        else ctx.lineTo(pr.sx, pr.sy);
      }
      ctx.strokeStyle = isSel ? '#FFEB3B' : netColor;
      ctx.lineWidth = isSel ? 3.5 : 2;
      ctx.stroke();
      for (let i = 1; i < pts.length; i++) {
        const iso1 = getIsoCoords(pts[i - 1][0], pts[i - 1][1], r.planNivel);
        const iso2 = getIsoCoords(pts[i][0], pts[i][1], r.planNivel);
        const a = project(iso1.x, iso1.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy);
        const b = project(iso2.x, iso2.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy);
        segments.push({
          sx1: a.sx,
          sy1: a.sy,
          sx2: b.sx,
          sy2: b.sy,
          z: z_pix,
          id: selKey,
          label: r.label || r.id,
          isBaj: false,
          netId,
        });
      }

      if (isSel) {
        const midI = Math.floor(pts.length / 2);
        const isoMid = getIsoCoords(pts[midI][0], pts[midI][1], r.planNivel);
        const mp = project(isoMid.x, isoMid.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy);
        ctx.fillStyle = '#FFEB3B';
        ctx.font = 'bold 11px Geist,monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const lbl = `${r.label || r.id} L=${r.totalL}m`;
        ctx.fillText(lbl, mp.sx, mp.sy - 8);
      }
    }

    /* Accesorios RCI sobre la tubería real (rociadores, válvulas, soportes y riostras). */
    if (netId === 'rci') {
      pintaAccesoriosRciIso({
        ctx,
        ramales: netData.ramales,
        pisosVisibles,
        proyecta: (p, nivel) => {
          const z = (nptMap[nivel] || 0) - prof * 1000;
          const zPix = getZPix(z, nivel);
          const iso = getIsoCoords(p[0], p[1], nivel);
          return project(iso.x, iso.y, zPix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy);
        },
      });
    }

    for (const b of netData.bajantes) {
      // Piso oculto (orig. usuario): fuera, SALVO bajantes con asociación entre pisos cuyo
      // destino (descargaEnId) esté en un piso visible — la tubería cruza y conecta con lo
      // que sí se ve, se dibuja igual.
      if (!bajanteVisible(b, pisosVisibles, confirmedPlanos)) continue;
      // Un CrossFloorGhost solo se consulta como referencia (a qué bajante real se conecta este
      // origen y en qué piso) — ver las llamadas a `netData.bajantes.find` más abajo. Ya no
      // necesita representación visual propia: el conector real origen→destino ahora se ancla
      // directamente sobre la posición del bajante destino real, así que dibujar aquí el stub
      // de un solo piso del ghost solo dejaba un segmento de bajante huérfano en las coordenadas
      // del ghost (= las crudas del origen), sin conectar con nada.
      if (b._isCrossFloorGhost) continue;

      // Calentador/contador se renderizan como cajas de equipo 3D en el piso, en lugar de un
      // stub de bajante.
      if (b.tipo === 'calentador' || b.tipo === 'contador') {
        const selKey = `${netId}:${b.planId}:${b.id}`;
        const isSel = selKey === selTramo;
        const zB = (nptMap[b.planNivel] || 0) - prof * 1000;
        const zPixB = getZPix(zB, b.planNivel);
        const isoB = getIsoCoords(b.x, b.y, b.planNivel);
        const dims =
          b.tipo === 'calentador' ? { w: 0.5, d: 0.5, h: 0.5 } : { w: 0.25, d: 0.25, h: 0.25 };
        drawIsoCuboid(
          ctx,
          projPt,
          isoB.x,
          isoB.y,
          zPixB,
          dims.w,
          dims.d,
          dims.h,
          netColor,
          isSel ? '#FFEB3B' : netColor,
          isSel,
        );
        if (isSel) {
          const topC = projPt(isoB.x, isoB.y, zPixB + dims.h * ISO_SCALE);
          ctx.fillStyle = '#FFEB3B';
          ctx.font = 'bold 11px Geist,monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(b.code || b.id, topC.sx, topC.sy - 6);
        }
        continue;
      }

      // Los canales ya se dibujaron en la pasada de fondo anterior.
      if (b.tipo === 'canal') continue;

      // Cajas CAN/CALL: doble cuadrado SOLO trazo acostado en el plano del piso (espejo
      // del símbolo 2D) — sin stub vertical, sin círculo, sin triángulo de dirección.
      if (b.tipo === 'caja_san' || b.tipo === 'caja_ll') {
        const selKey = `${netId}:${b.planId}:${b.id}`;
        const isSel = selKey === selTramo;
        const zB = (nptMap[b.planNivel] || 0) - prof * 1000;
        const zPixB = getZPix(zB, b.planNivel);
        const isoB = getIsoCoords(b.x, b.y, b.planNivel);
        const stroke = isSel ? '#FFEB3B' : netColor;
        // exterior 1.0×1.0 m, interior 0.7×0.7 m (cuadrados, espejo del 2D)
        drawIsoRect(isoB, zPixB, 1.0, 1.0, stroke, isSel ? 3 : 2);
        drawIsoRect(isoB, zPixB, 0.7, 0.7, stroke, isSel ? 3 : 2);
        if (isSel) {
          const cc = projPt(isoB.x, isoB.y, zPixB);
          ctx.fillStyle = '#FFEB3B';
          ctx.font = 'bold 11px Geist,monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(b.code || b.id, cc.sx, cc.sy - 8);
        }
        continue;
      }

      // red_publica: cuadrado pequeño con "RP" a nivel del piso.
      if (b.tipo === 'red_publica') {
        const selKey = `${netId}:${b.planId}:${b.id}`;
        const isSel = selKey === selTramo;
        const zB = (nptMap[b.planNivel] || 0) - prof * 1000;
        const zPixB = getZPix(zB, b.planNivel);
        const isoB = getIsoCoords(b.x, b.y, b.planNivel);
        const stroke = isSel ? '#FFEB3B' : netColor;
        drawIsoRect(isoB, zPixB, 0.45, 0.45, stroke, isSel ? 3 : 2);
        const cc = projPt(isoB.x, isoB.y, zPixB);
        ctx.fillStyle = stroke;
        ctx.font = 'bold 10px Geist,monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('RP', cc.sx, cc.sy);
        continue;
      }

      const preps = codo.porBajante.get(`${b.planId}:${b.id}`) ?? [];
      const {
        pBase,
        pCima,
        vBase,
        vCima,
        esquinas,
        targetPt,
        targetPlanNivel,
        targetBajante,
        targetZ,
        lo,
        baseZ_pix,
        cimaZ_pix,
        selKey,
        circR,
        dirY,
        marcX,
        marcY,
        profB,
      } = calculaConexionVertical({
        b,
        netData,
        netId,
        nptMap,
        profByNet,
        vista,
        getIsoCoords,
        getZPix,
        preps,
        spansVert,
      });
      const isSel = selKey === selTramo;

      ctx.beginPath();
      ctx.moveTo(vBase.sx, vBase.sy);
      ctx.lineTo(vCima.sx, vCima.sy);
      ctx.strokeStyle = isSel ? '#FFEB3B' : netColor;
      ctx.lineWidth = isSel ? 3.5 : 2;
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = netColor;
      ctx.lineWidth = 1.5;
      ctx.fillStyle = '#14161a';
      ctx.beginPath();
      ctx.arc(marcX, marcY, circR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Triángulo de dirección dentro del círculo
      ctx.fillStyle = netColor;
      ctx.beginPath();
      const triS = circR * 0.5;
      ctx.moveTo(marcX, marcY + dirY * triS);
      ctx.lineTo(marcX - triS, marcY - dirY * triS * 0.3);
      ctx.lineTo(marcX + triS, marcY - dirY * triS * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Curva del codo 90° (orig. usuario): empalme tangente entre CADA ramal conectado y el
      // tubo vertical, con vértice en la intersección real de las dos líneas y el lado del
      // grupo (donde el tubo sigue). La flecha círculo+triángulo de arriba se dibuja aparte.
      for (const e of esquinas) {
        for (const prep of e.preps) {
          dibujaCodoIso({
            ctx,
            vertex: prep.vertex,
            ramalDir: prep.dir,
            lado: e.lado,
            R: CODO_RADIO * zoom,
            color: netColor,
            sel: isSel,
          });
        }
      }

      // Hit-test sobre lo DIBUJADO: la vertical pintada es vBase→vCima (recortada en la
      // tangencia del codo) — el segmento del hit-test con pBase/pCima completos dejaba una
      // zona clicable donde no hay tubería (el pico recto que el recorte elimina).
      segments.push({
        sx1: vBase.sx,
        sy1: vBase.sy,
        sx2: vCima.sx,
        sy2: vCima.sy,
        z: (baseZ_pix + cimaZ_pix) / 2,
        id: selKey,
        label: b.code || b.id,
        isBaj: true,
        netId,
      });

      if (targetPt && targetPlanNivel !== null && !targetBajante) {
        const rIso = getIsoCoords(targetPt[0], targetPt[1], targetPlanNivel);
        const rZ_pix = getZPix(targetZ - profB * 1000, targetPlanNivel);
        const rProj = project(rIso.x, rIso.y, rZ_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy);
        let connectionPoint = targetZ === lo ? pBase : pCima;
        // Codo entre pisos: el conector arranca en la TANGENCIA del arco, no en el vértice —
        // así la curva y la recta quedan empalmadas. El ramal alineado no lleva conector
        // (dConn <= 2): preparaCodos recortó el propio ramal en su tangencia.
        for (const p of preps) {
          if (p.leg !== 'conector') continue;
          connectionPoint = {
            sx: p.vertex.sx + p.dir.x * CODO_RADIO * zoom,
            sy: p.vertex.sy + p.dir.y * CODO_RADIO * zoom,
          };
        }
        const dConn = Math.hypot(rProj.sx - connectionPoint.sx, rProj.sy - connectionPoint.sy);
        if (dConn > 1) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(connectionPoint.sx, connectionPoint.sy);
          ctx.lineTo(rProj.sx, rProj.sy);
          // Sólido (orig. usuario: en iso no van marcadores punteados) — es tubería real
          // hacia el ramal de descarga, color de la red.
          ctx.strokeStyle = netColor;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        }
      }

      if (isSel) {
        const mid = { sx: (pBase.sx + pCima.sx) / 2, sy: (pBase.sy + pCima.sy) / 2 };
        const dInches = b.dNominal ? Math.round(Number(b.dNominal) / 25.4) : 0;
        const lbl1 = dInches > 0 ? `${b.code || b.id}:${dInches}"` : `${b.code || b.id}`;
        const dirText = b.direccion === 'sube' ? 'Sube' : b.direccion === 'baja' ? 'Baja' : '';
        ctx.fillStyle = '#FFEB3B';
        ctx.font = 'bold 11px Geist,monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(lbl1, mid.sx, mid.sy - 8);
        if (dirText) {
          ctx.font = '10px Geist,monospace';
          ctx.fillText(dirText, mid.sx, mid.sy - 8 + 13);
        }
      }
    }
  }
}
