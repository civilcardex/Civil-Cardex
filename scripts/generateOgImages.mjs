#!/usr/bin/env node
// Genera las 10 imágenes Open Graph de las rutas públicas: public/og-<clave>.jpg (1200x630, JPG q85).
// Identidad común: fondo azul marino #071426 con degradado sutil, texto a la izquierda (42%),
// ilustración geométrica a la derecha (58%) y un acento de color por tema.
// Uso: node scripts/generateOgImages.mjs  (regenera todas; usa el Chromium de @playwright/test)
//      node scripts/generateOgImages.mjs --only=hunter  (regenera solo una clave)
// La validez de las imágenes la comprueba scripts/checkOgImages.mjs.
import { chromium } from '@playwright/test';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public');
const WIDTH = 1200;
const HEIGHT = 630;
const JPEG_QUALITY = 85;

const esc = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const rgba = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

// Retícula de puntos del fondo, común a las 10 piezas (determinista, sin fechas).
const DOT_GRID = (() => {
  let dots = '';
  for (let y = 46; y <= 434; y += 48)
    for (let x = 92; x <= 596; x += 48) dots += `<circle cx="${x}" cy="${y}" r="1.2"/>`;
  return dots;
})();

const BACKDROP = `
  <circle cx="330" cy="240" r="210" fill="var(--accent)" opacity=".05"/>
  <circle cx="330" cy="240" r="148" fill="var(--accent)" opacity=".05"/>
  <g fill="#3B5B7E" opacity=".38">${DOT_GRID}</g>`;

/** Envuelve el dibujo de una ilustración con el fondo común. */
const art = (inner) =>
  `<svg viewBox="0 0 640 480" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${BACKDROP}${inner}</svg>`;

/** Marcas cortas alrededor de un círculo (carátulas de manómetro). */
const ticks = (cx, cy, r, count = 12, len = 6) =>
  Array.from({ length: count }, (_, i) => {
    const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
    const x1 = cx + Math.cos(angle) * (r - len);
    const y1 = cy + Math.sin(angle) * (r - len);
    const x2 = cx + Math.cos(angle) * r;
    const y2 = cy + Math.sin(angle) * r;
    return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
  }).join('');

const CRANE_MAST = Array.from({ length: 6 }, (_, i) => {
  const y = 142 + i * 44;
  return `M214 ${y} L240 ${y + 44} M240 ${y} L214 ${y + 44}`;
}).join(' ');

const OG_IMAGES = [
  {
    key: 'home',
    title: 'CivilCardex',
    subtitle: 'Ingeniería civil en una sola plataforma.',
    accent: '#2563EB',
    illustration: art(`
      <ellipse cx="330" cy="414" rx="180" ry="24" fill="#020A14" opacity=".55"/>
      <polygon points="190,150 300,98 480,188 370,240" fill="#0D2742" stroke="#2B557F" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="190,150 370,240 370,410 190,320" fill="#0B2038" stroke="#2B557F" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="370,240 480,188 480,358 370,410" fill="#08182B" stroke="#2B557F" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M190 207 L370 297 M190 263 L370 354" stroke="#2B557F" stroke-width="2"/>
      <path d="M250 180 V 350 M310 210 V 380" stroke="#1E3A5F" stroke-width="2"/>
      <g stroke="#2B557F" stroke-width="1.5" fill="none">
        <path d="M370 264 L480 212 M370 308 L480 256 M370 352 L480 300 M370 396 L480 344"/>
        <path d="M407 252 V 422 M444 235 V 405"/>
      </g>
      <g fill="var(--accent)" opacity=".5">
        <polygon points="410,262 441,248 441,284 410,298"/>
        <polygon points="447,244 478,230 478,266 447,280"/>
        <polygon points="410,306 441,292 441,328 410,342"/>
      </g>
      <polygon points="282,292 322,312 322,384 282,364" fill="var(--accent)" opacity=".22" stroke="var(--accent)" stroke-width="2"/>
      <path d="M330 245 V 385" stroke="var(--accent)" stroke-width="3.5"/>
      <path d="M330 300 H 355" stroke="var(--accent)" stroke-width="3.5"/>
      <circle cx="330" cy="270" r="4" fill="var(--accent)"/>
      <circle cx="330" cy="345" r="4" fill="var(--accent)"/>
      <g stroke="var(--accent)" stroke-width="2">
        <rect x="270" y="58" width="56" height="34" rx="4" fill="#0B2038"/>
        <ellipse cx="298" cy="58" rx="28" ry="9" fill="#0D2742"/>
        <ellipse cx="298" cy="92" rx="28" ry="9" fill="#0B2038"/>
        <path d="M270 58 V 92 M326 58 V 92"/>
      </g>
      <path d="M298 101 V 150" stroke="var(--accent)" stroke-width="2" opacity=".6"/>`),
  },
  {
    key: 'civilflow',
    title: 'Civil Flow',
    subtitle: 'Diseño y cálculo de redes hidrosanitarias.',
    accent: '#06B6D4',
    illustration: art(`
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M110 262 H 518 M212 262 V 148 H 342 M424 262 V 374 H 318" stroke="#0C223B" stroke-width="20"/>
        <path d="M110 262 H 518 M212 262 V 148 H 342 M424 262 V 374 H 318" stroke="var(--accent)" stroke-width="5" opacity=".9"/>
      </g>
      <g fill="#071426" stroke="var(--accent)" stroke-width="3">
        <circle cx="212" cy="262" r="10"/>
        <circle cx="424" cy="262" r="10"/>
        <circle cx="342" cy="148" r="10"/>
        <circle cx="318" cy="374" r="10"/>
      </g>
      <g fill="var(--accent)">
        <circle cx="212" cy="262" r="3.5"/>
        <circle cx="424" cy="262" r="3.5"/>
        <circle cx="342" cy="148" r="3.5"/>
        <circle cx="318" cy="374" r="3.5"/>
      </g>
      <g transform="translate(320 262)">
        <path d="M-16 -13 L -16 13 L 0 0 Z" fill="#0C223B" stroke="var(--accent)" stroke-width="2"/>
        <path d="M16 -13 L 16 13 L 0 0 Z" fill="#0C223B" stroke="var(--accent)" stroke-width="2"/>
        <path d="M0 -13 V -24" stroke="var(--accent)" stroke-width="2"/>
        <circle cx="0" cy="-28" r="5" fill="none" stroke="var(--accent)" stroke-width="2"/>
      </g>
      <g>
        <circle cx="140" cy="262" r="24" fill="#0C223B" stroke="var(--accent)" stroke-width="3"/>
        <circle cx="140" cy="262" r="7" fill="var(--accent)"/>
        <path d="M140 238 V 250 M140 274 V 286 M116 262 H 128 M152 262 H 164" stroke="var(--accent)" stroke-width="2"/>
      </g>
      <g>
        <circle cx="342" cy="112" r="18" fill="#0C223B" stroke="var(--accent)" stroke-width="2"/>
        <path d="M342 112 L 350 100" stroke="var(--accent)" stroke-width="2"/>
      </g>
      <path d="M342 130 V 148" stroke="var(--accent)" stroke-width="2"/>
      <path d="M518 214 V 310" stroke="#0C223B" stroke-width="14"/>
      <path d="M518 214 V 310" stroke="var(--accent)" stroke-width="4"/>
      <path d="M518 222 H 560 M518 262 H 560 M518 302 H 560" stroke="#0C223B" stroke-width="12"/>
      <path d="M518 222 H 560 M518 262 H 560 M518 302 H 560" stroke="var(--accent)" stroke-width="3"/>
      <g fill="var(--accent)" opacity=".85">
        <path d="M280 262 l14 -7 v14 z"/>
        <path d="M470 262 l14 -7 v14 z"/>
        <path d="M212 200 l-7 -14 h14 z"/>
        <path d="M424 330 l-7 14 h14 z"/>
      </g>`),
  },
  {
    key: 'civilmanager',
    title: 'Civil Manager',
    subtitle: 'Presupuestos y gestión de proyectos de construcción.',
    accent: '#10B981',
    illustration: art(`
      <defs>
        <pattern id="win" width="24" height="22" patternUnits="userSpaceOnUse">
          <rect x="4" y="4" width="12" height="9" fill="var(--accent)" opacity=".38"/>
        </pattern>
      </defs>
      <path d="M100 406 H 540" stroke="#2B557F" stroke-width="2"/>
      <g stroke="#2B557F" stroke-width="2">
        <rect x="360" y="286" width="82" height="120" fill="#0C223B"/>
        <rect x="452" y="246" width="82" height="160" fill="#0B2038"/>
        <rect x="406" y="206" width="46" height="80" fill="#0D2742"/>
      </g>
      <g>
        <rect x="360" y="286" width="82" height="120" fill="url(#win)"/>
        <rect x="452" y="246" width="82" height="160" fill="url(#win)"/>
        <rect x="406" y="206" width="46" height="80" fill="url(#win)"/>
      </g>
      <g stroke="var(--accent)" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round">
        <path d="M214 406 V 142 M240 406 V 142"/>
        <path d="${CRANE_MAST}"/>
        <path d="M140 142 H 430"/>
        <path d="M214 142 L227 102 L240 142"/>
        <path d="M227 102 L 420 142 M227 102 L 150 142"/>
        <path d="M160 142 L 180 122 L 200 142 L 220 122 L 240 142 L 260 122 L 280 142 L 300 122 L 320 142 L 340 122 L 360 142 L 380 122 L 400 142"/>
      </g>
      <rect x="132" y="132" width="28" height="26" rx="2" fill="var(--accent)" opacity=".35" stroke="var(--accent)" stroke-width="2"/>
      <rect x="356" y="134" width="22" height="12" rx="2" fill="var(--accent)"/>
      <path d="M367 146 V 300" stroke="var(--accent)" stroke-width="2"/>
      <rect x="355" y="300" width="24" height="16" rx="3" fill="#0C223B" stroke="var(--accent)" stroke-width="2"/>
      <path d="M367 316 q 0 14 -10 14" stroke="var(--accent)" stroke-width="2" fill="none"/>
      <path d="M355 316 L340 334 M379 316 L394 334" stroke="var(--accent)" stroke-width="1.5" opacity=".7"/>
      <rect x="330" y="334" width="74" height="34" rx="4" fill="var(--accent)" opacity=".25" stroke="var(--accent)" stroke-width="2"/>`),
  },
  {
    key: 'pricing',
    title: 'Planes y precios',
    subtitle: 'Elige las herramientas que necesita tu equipo.',
    accent: '#8B5CF6',
    illustration: art(`
      <ellipse cx="330" cy="438" rx="190" ry="18" fill="#020A14" opacity=".5"/>
      <g transform="rotate(-8 228 290)">
        <rect x="140" y="170" width="176" height="240" rx="18" fill="#0A1B31" stroke="#2B557F" stroke-width="2"/>
        <rect x="164" y="198" width="70" height="10" rx="5" fill="#94A3B8" opacity=".5"/>
        <rect x="164" y="224" width="104" height="18" rx="6" fill="#CBD5E1" opacity=".3"/>
        <g fill="#94A3B8" opacity=".4">
          <rect x="164" y="270" width="112" height="8" rx="4"/>
          <rect x="164" y="292" width="96" height="8" rx="4"/>
          <rect x="164" y="314" width="104" height="8" rx="4"/>
        </g>
        <rect x="164" y="358" width="128" height="26" rx="8" fill="#2B557F"/>
      </g>
      <g transform="rotate(7 442 298)">
        <rect x="372" y="184" width="176" height="226" rx="18" fill="#0A1B31" stroke="#2B557F" stroke-width="2"/>
        <rect x="396" y="212" width="70" height="10" rx="5" fill="#94A3B8" opacity=".5"/>
        <rect x="396" y="238" width="104" height="18" rx="6" fill="#CBD5E1" opacity=".3"/>
        <g fill="#94A3B8" opacity=".4">
          <rect x="396" y="284" width="112" height="8" rx="4"/>
          <rect x="396" y="306" width="96" height="8" rx="4"/>
          <rect x="396" y="328" width="104" height="8" rx="4"/>
        </g>
      </g>
      <g>
        <rect x="244" y="138" width="204" height="284" rx="20" fill="#0D2742" stroke="var(--accent)" stroke-width="3"/>
        <rect x="244" y="138" width="204" height="70" rx="20" fill="var(--accent)" opacity=".16"/>
        <circle cx="346" cy="138" r="25" fill="var(--accent)"/>
        <path d="M335 138 l8 8 l15 -17" stroke="#071426" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="270" y="184" width="80" height="10" rx="5" fill="var(--accent)" opacity=".8"/>
        <rect x="270" y="208" width="120" height="22" rx="6" fill="#E2E8F0" opacity=".85"/>
        <g>
          <circle cx="276" cy="262" r="5" fill="var(--accent)"/>
          <rect x="290" y="258" width="110" height="8" rx="4" fill="#94A3B8" opacity=".5"/>
          <circle cx="276" cy="288" r="5" fill="var(--accent)"/>
          <rect x="290" y="284" width="96" height="8" rx="4" fill="#94A3B8" opacity=".5"/>
          <circle cx="276" cy="314" r="5" fill="var(--accent)"/>
          <rect x="290" y="310" width="104" height="8" rx="4" fill="#94A3B8" opacity=".5"/>
        </g>
        <rect x="270" y="352" width="152" height="34" rx="10" fill="var(--accent)" opacity=".9"/>
      </g>`),
  },
  {
    key: 'docs',
    title: 'Documentación',
    subtitle: 'Guías y referencias técnicas de CivilCardex.',
    accent: '#60A5FA',
    illustration: art(`
      <g transform="rotate(9 380 280)">
        <rect x="262" y="118" width="220" height="286" rx="14" fill="#08182B" stroke="#2B557F" stroke-width="2"/>
      </g>
      <g transform="rotate(4 340 280)">
        <rect x="226" y="128" width="220" height="290" rx="14" fill="#0A1B31" stroke="#2B557F" stroke-width="2"/>
      </g>
      <g>
        <rect x="190" y="140" width="224" height="300" rx="14" fill="#0C223B" stroke="#2B557F" stroke-width="2"/>
        <path d="M190 154 a14 14 0 0 1 14 -14 h196 a14 14 0 0 1 14 14 v38 h-224 z" fill="var(--accent)" opacity=".16"/>
        <rect x="214" y="160" width="86" height="10" rx="5" fill="var(--accent)"/>
        <g fill="#94A3B8" opacity=".45">
          <rect x="214" y="204" width="170" height="8" rx="4"/>
          <rect x="214" y="224" width="150" height="8" rx="4"/>
          <rect x="214" y="244" width="164" height="8" rx="4"/>
          <rect x="214" y="264" width="120" height="8" rx="4"/>
        </g>
        <g stroke="#2B557F" stroke-width="1.5" fill="none">
          <rect x="214" y="300" width="176" height="66" rx="6"/>
          <path d="M214 322 H 390 M214 344 H 390 M270 300 V 366 M330 300 V 366"/>
        </g>
        <path d="M374 140 v66 l-12 -10 l-12 10 v-66" fill="var(--accent)" opacity=".8"/>
      </g>
      <g transform="translate(398 398)">
        <circle cx="0" cy="0" r="30" fill="#071426" stroke="var(--accent)" stroke-width="4"/>
        <path d="M-20 0 a20 20 0 0 1 12 -18" stroke="var(--accent)" stroke-width="2" opacity=".6" fill="none"/>
        <path d="M22 22 L 44 44" stroke="var(--accent)" stroke-width="6" stroke-linecap="round"/>
      </g>`),
  },
  {
    key: 'learn',
    title: 'Centro de aprendizaje',
    subtitle: 'Aprende ingeniería aplicada con CivilCardex.',
    accent: '#6366F1',
    illustration: art(`
      <ellipse cx="320" cy="352" rx="200" ry="18" fill="#020A14" opacity=".5"/>
      <rect x="196" y="132" width="250" height="172" rx="12" fill="#0D2742" stroke="#2B557F" stroke-width="2.5"/>
      <rect x="210" y="146" width="222" height="144" rx="6" fill="#071426" stroke="#1E3A5F" stroke-width="1.5"/>
      <path d="M166 304 H 476 L 502 342 H 140 Z" fill="#0C223B" stroke="#2B557F" stroke-width="2.5" stroke-linejoin="round"/>
      <rect x="286" y="316" width="70" height="8" rx="4" fill="#1E3A5F"/>
      <path d="M224 260 C 250 250 260 210 286 200 S 330 170 350 168" stroke="var(--accent)" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M224 274 H 404" stroke="#1E3A5F" stroke-width="1.5"/>
      <path d="M224 190 H 280 M224 204 H 258" stroke="#94A3B8" stroke-width="4" opacity=".35" stroke-linecap="round"/>
      <g fill="var(--accent)" opacity=".5">
        <rect x="356" y="240" width="10" height="34" rx="3"/>
        <rect x="372" y="220" width="10" height="54" rx="3"/>
        <rect x="388" y="232" width="10" height="42" rx="3"/>
      </g>
      <g transform="translate(452 148)" stroke="var(--accent)" stroke-width="2.5" fill="#0D2742">
        <polygon points="0,-16 46,0 0,16 -46,0" fill="var(--accent)" opacity=".22"/>
        <path d="M-24 8 V 26 Q 0 40 24 26 V 8" fill="none"/>
        <path d="M46 0 V 24"/>
        <circle cx="46" cy="30" r="5" fill="var(--accent)"/>
      </g>
      <g transform="translate(500 300)" stroke="var(--accent)" stroke-width="2.5" fill="#0C223B">
        <path d="M-46 -16 H -6 Q 0 -10 6 -16 H 46 V 30 H 6 Q 0 36 -6 30 H -46 Z"/>
        <path d="M0 -14 V 32" fill="none"/>
      </g>
      <g transform="translate(150 200)" stroke="var(--accent)" stroke-width="2.5" fill="none">
        <circle cx="0" cy="0" r="20" fill="var(--accent)" opacity=".18"/>
        <path d="M-6 26 H 6 M-4 32 H 4"/>
        <path d="M-20 -10 L -30 -18 M20 -10 L 30 -18 M0 -20 V -32"/>
      </g>`),
  },
  {
    key: 'hunter',
    title: 'Método Hunter',
    subtitle: 'Cálculo de caudales probables de consumo.',
    accent: '#0EA5E9',
    illustration: art(`
      <g stroke="#2B557F" stroke-width="2" fill="none">
        <path d="M140 118 V 402 H 522"/>
        <path d="M134 128 L140 112 L146 128"/>
        <path d="M512 396 L528 402 L512 408"/>
      </g>
      <g stroke="#1E3A5F" stroke-width="1" stroke-dasharray="3 7" opacity=".9">
        <path d="M200 150 V 400 M260 150 V 400 M320 150 V 400 M380 150 V 400 M440 150 V 400 M500 150 V 400"/>
        <path d="M140 340 H 520 M140 280 H 520 M140 220 H 520 M140 160 H 520"/>
      </g>
      <path d="M150 370 C 240 352 290 320 340 282 S 450 196 500 152 L 500 400 L 150 400 Z" fill="var(--accent)" opacity=".13"/>
      <path d="M150 370 C 240 352 290 320 340 282 S 450 196 500 152" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round"/>
      <g fill="#071426" stroke="var(--accent)" stroke-width="4">
        <circle cx="150" cy="370" r="7"/>
        <circle cx="340" cy="282" r="7"/>
        <circle cx="500" cy="152" r="7"/>
      </g>
      <g stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="5 6" opacity=".65">
        <path d="M340 282 V 400 M500 152 V 400 M340 282 H 140"/>
      </g>
      <path d="M540 96 q 22 30 0 46 q -22 -16 0 -46" fill="var(--accent)" opacity=".8"/>
      <path d="M540 108 q 8 12 0 20 q -8 -8 0 -20" fill="#071426" opacity=".45"/>`),
  },
  {
    key: 'manning',
    title: 'Ecuación de Manning',
    subtitle: 'Flujo por gravedad en canales y tuberías.',
    accent: '#14B8A6',
    illustration: art(`
      <circle cx="320" cy="244" r="132" fill="#0A1B31" stroke="#2B557F" stroke-width="3"/>
      <path d="M195 287 A 132 132 0 0 0 445 287 Z" fill="var(--accent)" opacity=".22"/>
      <path d="M195 287 H 445" stroke="var(--accent)" stroke-width="4"/>
      <path d="M240 287 q 12 -7 24 0 t 24 0 t 24 0 t 24 0 t 24 0" fill="none" stroke="var(--accent)" stroke-width="1.5" opacity=".7"/>
      <path d="M188 244 H 452" stroke="#2B557F" stroke-width="1.5" stroke-dasharray="6 6"/>
      <circle cx="320" cy="244" r="3" fill="#2B557F"/>
      <path d="M466 244 V 287" stroke="var(--accent)" stroke-width="2"/>
      <path d="M460 244 H 472 M460 287 H 472" stroke="var(--accent)" stroke-width="2"/>
      <g stroke="var(--accent)" stroke-width="2.5" fill="var(--accent)" stroke-linecap="round">
        <path d="M240 312 H 340"/>
        <path d="M340 306 l10 6 l-10 6"/>
        <path d="M255 345 H 325"/>
        <path d="M325 339 l10 6 l-10 6"/>
        <path d="M285 368 H 310"/>
        <path d="M310 362 l10 6 l-10 6"/>
      </g>
      <g transform="translate(486 394)" fill="none" stroke-linecap="round">
        <path d="M0 30 H 84" stroke="#2B557F" stroke-width="2"/>
        <path d="M0 30 L 84 8" stroke="var(--accent)" stroke-width="2"/>
        <path d="M64 30 A 64 64 0 0 0 58 17" stroke="var(--accent)" stroke-width="1.5"/>
      </g>`),
  },
  {
    key: 'renouard',
    title: 'Fórmula de Renouard',
    subtitle: 'Cálculo de pérdidas de presión en redes de gas.',
    accent: '#FACC15',
    illustration: art(`
      <g fill="none" stroke-linecap="round">
        <path d="M286 92 V 150 M286 320 V 392 H 470" stroke="#0C223B" stroke-width="18"/>
        <path d="M286 92 V 150 M286 320 V 392 H 470" stroke="var(--accent)" stroke-width="4.5"/>
      </g>
      <rect x="270" y="88" width="32" height="10" rx="3" fill="#2B557F"/>
      <rect x="270" y="316" width="32" height="10" rx="3" fill="#2B557F"/>
      <rect x="196" y="150" width="180" height="170" rx="18" fill="#0C223B" stroke="#2B557F" stroke-width="2.5"/>
      <rect x="214" y="166" width="144" height="70" rx="10" fill="#071426" stroke="#1E3A5F" stroke-width="1.5"/>
      <g fill="#071426" stroke="var(--accent)" stroke-width="2">
        <circle cx="246" cy="201" r="22"/>
        <circle cx="286" cy="201" r="22"/>
        <circle cx="326" cy="201" r="22"/>
      </g>
      <g stroke="var(--accent)" stroke-width="2" stroke-linecap="round">
        <path d="M246 201 L 256 190"/>
        <path d="M286 201 L 274 194"/>
        <path d="M326 201 L 334 186"/>
      </g>
      <g fill="var(--accent)">
        <circle cx="246" cy="201" r="2.5"/>
        <circle cx="286" cy="201" r="2.5"/>
        <circle cx="326" cy="201" r="2.5"/>
      </g>
      <g fill="#94A3B8" opacity=".35">
        <rect x="220" y="258" width="132" height="8" rx="4"/>
        <rect x="220" y="276" width="96" height="8" rx="4"/>
      </g>
      <circle cx="286" cy="300" r="9" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
      <path d="M286 291 V 285" stroke="var(--accent)" stroke-width="2.5"/>
      <g>
        <circle cx="450" cy="220" r="44" fill="#0C223B" stroke="#2B557F" stroke-width="2.5"/>
        <circle cx="450" cy="220" r="36" fill="none" stroke="#1E3A5F" stroke-width="1.5"/>
        <g stroke="#2B557F" stroke-width="2">${ticks(450, 220, 34, 12, 7)}</g>
        <path d="M450 220 L 472 196" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>
        <circle cx="450" cy="220" r="4" fill="var(--accent)"/>
      </g>
      <g transform="translate(500 392)">
        <path d="M-30 4 H 30" stroke="#2B557F" stroke-width="6" stroke-linecap="round"/>
        <path d="M0 -2 C -18 -20 -12 -40 0 -54 C 6 -40 18 -32 12 -16 C 8 -8 4 -2 0 -2 Z" fill="var(--accent)" opacity=".85"/>
        <path d="M0 -8 C -7 -18 -4 -28 2 -38 C 5 -28 10 -22 7 -14 C 5 -9 3 -8 0 -8 Z" fill="#071426" opacity=".55"/>
      </g>`),
  },
  {
    key: 'rci',
    title: 'Red contra incendio',
    subtitle: 'Diseño hidráulico de sistemas de protección contra incendios.',
    accent: '#EF4444',
    illustration: art(`
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M200 64 V 392 H 284 M480 320 V 392 H 356" stroke="#0C223B" stroke-width="16"/>
        <path d="M200 64 V 392 H 284 M480 320 V 392 H 356" stroke="var(--accent)" stroke-width="4.5"/>
      </g>
      <path d="M186 168 H 214 V 182 H 186 Z" fill="var(--accent)"/>
      <path d="M176 186 H 224 L 216 198 H 184 Z" fill="var(--accent)"/>
      <g stroke="var(--accent)" stroke-width="2" stroke-dasharray="4 7" opacity=".75" fill="none">
        <path d="M184 198 L 130 300 M192 198 L 170 315 M200 198 V 322 M208 198 L 230 315 M216 198 L 270 300"/>
      </g>
      <g fill="var(--accent)" opacity=".8">
        <circle cx="130" cy="306" r="4"/>
        <circle cx="170" cy="321" r="3.5"/>
        <circle cx="200" cy="328" r="4"/>
        <circle cx="230" cy="321" r="3.5"/>
        <circle cx="270" cy="306" r="4"/>
      </g>
      <g>
        <rect x="420" y="150" width="120" height="160" fill="#0C223B" stroke="#2B557F" stroke-width="2.5"/>
        <ellipse cx="480" cy="150" rx="60" ry="14" fill="#0D2742" stroke="#2B557F" stroke-width="2.5"/>
        <ellipse cx="480" cy="310" rx="60" ry="14" fill="#0C223B" stroke="#2B557F" stroke-width="2.5"/>
        <path d="M420 220 V 310 A 60 14 0 0 0 540 310 V 220 A 60 14 0 0 1 420 220 Z" fill="var(--accent)" opacity=".18"/>
        <path d="M420 220 H 540" stroke="var(--accent)" stroke-width="2" stroke-dasharray="6 5"/>
      </g>
      <g>
        <circle cx="320" cy="392" r="36" fill="#0C223B" stroke="var(--accent)" stroke-width="3"/>
        <circle cx="320" cy="392" r="10" fill="var(--accent)"/>
        <path d="M320 360 V 380 M320 404 V 424 M288 392 H 308 M332 392 H 352" stroke="var(--accent)" stroke-width="2.5"/>
        <rect x="276" y="428" width="88" height="10" rx="3" fill="#2B557F"/>
      </g>
      <g>
        <circle cx="200" cy="240" r="18" fill="#0C223B" stroke="var(--accent)" stroke-width="2"/>
        <path d="M200 240 L 208 228" stroke="var(--accent)" stroke-width="2"/>
        <circle cx="200" cy="300" r="11" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
        <path d="M189 300 H 211 M200 289 V 311" stroke="var(--accent)" stroke-width="2"/>
        <path d="M200 311 V 392" stroke="var(--accent)" stroke-width="2" opacity=".6"/>
      </g>`),
  },
];

function buildHtml({ title, subtitle, accent, illustration }) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
  body { font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif; background: #071426; color: #fff; -webkit-font-smoothing: antialiased; }
  .og { position: relative; display: flex; align-items: center; width: ${WIDTH}px; height: ${HEIGHT}px; padding: 80px; overflow: hidden;
    background: radial-gradient(820px 560px at 84% 48%, var(--glow) 0%, transparent 62%), linear-gradient(135deg, #071426 0%, #0A1C33 52%, #071426 100%); }
  .copy { position: relative; z-index: 2; display: flex; flex-direction: column; justify-content: center; width: 42%; height: 100%; padding-bottom: 24px; }
  .mark { width: 54px; height: 6px; border-radius: 999px; background: var(--accent); margin-bottom: 30px; }
  h1 { max-width: 430px; font-size: 56px; line-height: 1.04; letter-spacing: -1.6px; font-weight: 700; color: #fff; }
  p { max-width: 410px; margin-top: 22px; font-size: 24px; line-height: 1.42; font-weight: 400; color: #CBD5E1; }
  .art { position: relative; z-index: 1; display: flex; align-items: center; justify-content: center; width: 58%; height: 470px; }
  .art svg { width: 100%; height: 100%; }
  footer { position: absolute; left: 80px; bottom: 48px; display: flex; align-items: center; gap: 10px; font-size: 17px; letter-spacing: .3px; color: #94A3B8; }
  footer span { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
</style>
</head>
<body>
  <main class="og" style="--accent: ${accent}; --glow: ${rgba(accent, 0.17)}">
    <section class="copy">
      <div class="mark"></div>
      <h1>${esc(title)}</h1>
      <p>${esc(subtitle)}</p>
    </section>
    <div class="art">${illustration}</div>
    <footer><span></span>civilcardex.com</footer>
  </main>
</body>
</html>`;
}

async function main() {
  const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice('--only='.length);
  const items = only ? OG_IMAGES.filter((item) => item.key === only) : OG_IMAGES;
  if (items.length === 0)
    throw new Error(
      `--only=${only}: clave desconocida (válidas: ${OG_IMAGES.map((item) => item.key).join(', ')})`,
    );
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 1,
    });
    for (const item of items) {
      await page.setContent(buildHtml(item), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const destino = join(OUT_DIR, `og-${item.key}.jpg`);
      await page.screenshot({ path: destino, type: 'jpeg', quality: JPEG_QUALITY });
      const kb = statSync(destino).size / 1024;
      const aviso = kb > 400 ? '  ¡SUPERA el máximo de 400 KB!' : kb > 250 ? '  (aviso: ideal <250 KB)' : '';
      console.log(`og-${item.key}.jpg  ${kb.toFixed(1)} KB${aviso}`);
    }
  } finally {
    await browser.close();
  }
  console.log(`\n${items.length} imágenes Open Graph en public/ ✓`);
}

main().catch((error) => {
  console.error('[og] falló:', error);
  process.exitCode = 1;
});
