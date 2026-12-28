import type { MaterialId, StaffRole, TrainConfig } from '../sim/types';

// Cohesive "Brass & Cartography" palette tokens
const BRASS = '#E69F00';
const BRASS_LIGHT = '#F7C948';
const BRASS_DARK = '#C98A1C';
const BRASS_DEEP = '#8F5E0E';
const PARCHMENT = '#F6E9CE';
const PARCHMENT_BRIGHT = '#FFF8EA';
const PARCHMENT_SHADE = '#D8C49C';
const ESPRESSO = '#2B1D0E';
const ESPRESSO_DEEP = '#1D1308';
const SLATE_DARK = '#1E2D36';
const SLATE_MID = '#354956';
const SLATE_LIGHT = '#6E8594';
const GLASS_DARK = '#254252';
const GLASS_SHINE = '#9AD3E6';
const MAGLEV_GLOW = '#4CE0FF';
const MAGLEV_CORE = '#B8F5FF';

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeSize(size: number | undefined, fallback: number): number {
  if (typeof size !== 'number' || !Number.isFinite(size)) {
    return fallback;
  }
  return Math.max(8, Math.round(size));
}

function cleanColor(value: string | undefined, fallback: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return escapeAttr(trimmed.length > 0 ? trimmed : fallback);
}

function railTrackBase(y = 49): string {
  const sleepers: string[] = [];
  for (let x = 6; x <= 114; x += 6) {
    sleepers.push(
      `<line x1="${x}" y1="${(y + 1.1).toFixed(1)}" x2="${x + 2.6}" y2="${(y + 1.1).toFixed(1)}" stroke="#5B4229" stroke-width="1.6" stroke-linecap="square" opacity="0.7" />`,
    );
  }
  return [
    sleepers.join(''),
    `<line x1="3" y1="${y}" x2="117" y2="${y}" stroke="${ESPRESSO}" stroke-width="2.4" stroke-linecap="round" />`,
    `<line x1="4" y1="${(y - 0.65).toFixed(2)}" x2="116" y2="${(y - 0.65).toFixed(2)}" stroke="#C6D0D8" stroke-width="0.95" stroke-linecap="round" opacity="0.88" />`,
  ].join('');
}

function catenaryWire(y = 4.4): string {
  const droppers: string[] = [];
  for (let x = 14; x <= 106; x += 23) {
    droppers.push(`<line x1="${x}" y1="${(y - 2.2).toFixed(1)}" x2="${x}" y2="${y}" stroke="${SLATE_LIGHT}" stroke-width="0.5" opacity="0.45" />`);
  }
  return [
    `<line x1="3" y1="${(y - 2.2).toFixed(1)}" x2="117" y2="${(y - 2.2).toFixed(1)}" stroke="${SLATE_LIGHT}" stroke-width="0.6" opacity="0.38" />`,
    droppers.join(''),
    `<line x1="3" y1="${y}" x2="117" y2="${y}" stroke="${SLATE_MID}" stroke-width="0.95" opacity="0.68" />`,
  ].join('');
}

function modernBogie(cx: number, cy = 44.8, wheelR = 3.6, spread = 5.4, frameColor = SLATE_DARK): string {
  const lx = cx - spread;
  const rx = cx + spread;
  const frameY = cy - wheelR * 0.68;
  return [
    `<circle cx="${lx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${wheelR}" fill="${ESPRESSO}" />`,
    `<circle cx="${lx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(wheelR * 0.64).toFixed(2)}" fill="#8A9BA8" />`,
    `<circle cx="${lx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(wheelR * 0.28).toFixed(2)}" fill="${SLATE_DARK}" />`,
    `<circle cx="${rx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${wheelR}" fill="${ESPRESSO}" />`,
    `<circle cx="${rx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(wheelR * 0.64).toFixed(2)}" fill="#8A9BA8" />`,
    `<circle cx="${rx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(wheelR * 0.28).toFixed(2)}" fill="${SLATE_DARK}" />`,
    `<rect x="${(lx - wheelR * 0.6).toFixed(1)}" y="${frameY.toFixed(1)}" width="${(spread * 2 + wheelR * 1.2).toFixed(1)}" height="${(wheelR * 0.88).toFixed(1)}" rx="1.2" fill="${frameColor}" stroke="${ESPRESSO_DEEP}" stroke-width="0.7" />`,
    `<rect x="${(cx - 2.2).toFixed(1)}" y="${(frameY + 0.7).toFixed(1)}" width="4.4" height="2" rx="0.5" fill="${SLATE_LIGHT}" opacity="0.65" />`,
  ].join('');
}

function shroudedWheelPair(cx: number, cy = 45.4, wheelR = 3.1, spread = 4.5): string {
  const lx = cx - spread;
  const rx = cx + spread;
  return [
    `<circle cx="${lx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${wheelR}" fill="${ESPRESSO}" />`,
    `<circle cx="${lx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(wheelR * 0.56).toFixed(2)}" fill="#9BAAB5" />`,
    `<circle cx="${rx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${wheelR}" fill="${ESPRESSO}" />`,
    `<circle cx="${rx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(wheelR * 0.56).toFixed(2)}" fill="#9BAAB5" />`,
    `<rect x="${(lx - 1.4).toFixed(1)}" y="${(cy - 1.8).toFixed(1)}" width="${(spread * 2 + 2.8).toFixed(1)}" height="2.4" rx="0.8" fill="${SLATE_DARK}" />`,
  ].join('');
}

function singleArmPantograph(
  baseX: number,
  baseY: number,
  topY: number,
  dir: 1 | -1,
  active = true,
  spark = false,
): string {
  const ins = `<rect x="${(baseX - 3.5).toFixed(1)}" y="${(baseY - 1.8).toFixed(1)}" width="7" height="1.8" rx="0.5" fill="${PARCHMENT_SHADE}" stroke="${ESPRESSO}" stroke-width="0.55" />`;
  if (!active) {
    const foldEnd = baseX + dir * 9.5;
    return [
      ins,
      `<path d="M${(baseX - dir * 1.5).toFixed(1)} ${(baseY - 1.8).toFixed(1)} L${foldEnd.toFixed(1)} ${(baseY - 3.6).toFixed(1)} L${(baseX + dir * 1.2).toFixed(1)} ${(baseY - 4.4).toFixed(1)}" fill="none" stroke="${SLATE_MID}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />`,
      `<line x1="${(baseX - 4.2).toFixed(1)}" y1="${(baseY - 4.5).toFixed(1)}" x2="${(baseX + 4.2).toFixed(1)}" y2="${(baseY - 4.5).toFixed(1)}" stroke="${ESPRESSO}" stroke-width="1.35" stroke-linecap="round" />`,
    ].join('');
  }
  const midY = (baseY + topY) * 0.52;
  const kneeX = baseX - dir * 7.4;
  return [
    ins,
    `<path d="M${baseX.toFixed(1)} ${(baseY - 1.6).toFixed(1)} L${kneeX.toFixed(1)} ${midY.toFixed(1)} L${(baseX + dir * 0.5).toFixed(1)} ${(topY + 0.4).toFixed(1)}" fill="none" stroke="${ESPRESSO}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />`,
    `<path d="M${baseX.toFixed(1)} ${(baseY - 1.6).toFixed(1)} L${kneeX.toFixed(1)} ${midY.toFixed(1)} L${(baseX + dir * 0.5).toFixed(1)} ${(topY + 0.4).toFixed(1)}" fill="none" stroke="${BRASS_LIGHT}" stroke-width="0.7" stroke-linecap="round" stroke-linejoin="round" />`,
    `<line x1="${(baseX - 4.6).toFixed(1)}" y1="${(topY + 0.3).toFixed(1)}" x2="${(baseX + 5.4).toFixed(1)}" y2="${(topY + 0.3).toFixed(1)}" stroke="${ESPRESSO}" stroke-width="1.55" stroke-linecap="round" />`,
    spark
      ? `<circle cx="${(baseX + dir * 0.5).toFixed(1)}" cy="${topY.toFixed(1)}" r="2.2" fill="${MAGLEV_GLOW}" opacity="0.38" /><circle cx="${(baseX + dir * 0.5).toFixed(1)}" cy="${topY.toFixed(1)}" r="1.05" fill="${MAGLEV_CORE}" />`
      : '',
  ].join('');
}

function uicBuffer(x: number, y: number, side: 'left' | 'right'): string {
  const dir = side === 'right' ? 1 : -1;
  return [
    `<rect x="${(side === 'right' ? x : x - 2.6).toFixed(1)}" y="${(y - 1.1).toFixed(1)}" width="2.6" height="2.2" fill="${ESPRESSO}" />`,
    `<rect x="${(side === 'right' ? x + 2.4 : x - 3.4).toFixed(1)}" y="${(y - 2.4).toFixed(1)}" width="1.1" height="4.8" rx="0.4" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.5" />`,
    `<line x1="${(x + dir * 0.5).toFixed(1)}" y1="${(y - 0.5).toFixed(1)}" x2="${(x + dir * 2.2).toFixed(1)}" y2="${(y - 0.5).toFixed(1)}" stroke="${SLATE_LIGHT}" stroke-width="0.45" />`,
  ].join('');
}

function scharfenbergCoupler(x: number, y: number, dir: 1 | -1): string {
  const sx = dir === 1 ? x : x - 3.6;
  return `<rect x="${sx.toFixed(1)}" y="${(y - 1.6).toFixed(1)}" width="3.6" height="3.2" rx="0.9" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.6" />`;
}

/**
 * Handcrafted Modern France side-profile SVG illustrations for all 14 rolling-stock silhouettes.
 * Default aspect ratio matches viewBox 120×56. Extra livery params remain optional.
 */
export function getTrainSvg(
  silhouette: TrainConfig['silhouette'],
  accentColor: string,
  size = 120,
  secondaryColor?: string,
  stripeColor?: string,
): string {
  const width = safeSize(size, 120);
  const height = Math.max(8, Math.round((width * 56) / 120));
  const accent = cleanColor(accentColor, BRASS);
  let body: string;

  switch (silhouette) {
    case 'railbus': {
      // Alstom X 73500 "A-TER" — unmistakable rounded single-car "whale" profile
      const sec = cleanColor(secondaryColor, '#D8DFE5');
      const stripe = cleanColor(stripeColor, '#C8102E');
      body = [
        railTrackBase(),
        // Twin diesel-hydraulic bogies exposed below rounded skirts
        modernBogie(28, 44.6, 3.6, 5.4),
        modernBogie(92, 44.6, 3.6, 5.4),
        // Underbody engine/fuel pack
        `<rect x="43" y="39.5" width="34" height="5.4" rx="1.6" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        // Subtle exhaust pods
        `<rect x="49" y="15.4" width="22" height="3.8" rx="1.6" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<line x1="52.5" y1="16.8" x2="67.5" y2="16.8" stroke="${SLATE_LIGHT}" stroke-width="0.7" stroke-dasharray="2 1.5" />`,
        // Automatic couplers protruding from curved whale cheeks
        scharfenbergCoupler(6.6, 37.8, -1),
        scharfenbergCoupler(113.4, 37.8, 1),
        // Symmetrical bulbous rounded "whale" body
        `<path d="M18 18.5 H102 C108 18.5 113.6 25.5 113.6 33 C113.6 37.6 109.2 40.6 103.5 40.6 H16.5 C10.8 40.6 6.4 37.6 6.4 33 C6.4 25.5 12 18.5 18 18.5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Curved lower TER livery band wrapping around noses
        `<path d="M6.8 33.4 H113.2 C112.4 37.5 108.5 40.2 103.2 40.2 H16.8 C11.5 40.2 7.6 37.5 6.8 33.4 Z" fill="${accent}" />`,
        `<rect x="7.8" y="31.5" width="104.4" height="2" fill="${stripe}" />`,
        // Sleek roof crown sheen
        `<path d="M19 19.6 H101 C104.2 19.6 106.8 21.5 108 23.2 H12 C13.2 21.5 15.8 19.6 19 19.6 Z" fill="${SLATE_LIGHT}" opacity="0.28" />`,
        // Dark window band with rounded panoramic saloon windows
        `<rect x="24" y="23.2" width="72" height="7.6" rx="2.2" fill="${SLATE_DARK}" opacity="0.92" />`,
        // Curved smoked panoramic front & rear cab windshields
        `<path d="M18 22.8 H22.8 V30.4 H8.6 C9.6 26.2 13.5 22.8 18 22.8 Z" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        `<path d="M102 22.8 H97.2 V30.4 H111.4 C110.4 26.2 106.5 22.8 102 22.8 Z" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        `<line x1="103" y1="23.8" x2="108.2" y2="29.4" stroke="${GLASS_SHINE}" stroke-width="1.2" stroke-linecap="round" opacity="0.65" />`,
        `<line x1="17" y1="23.8" x2="11.8" y2="29.4" stroke="${GLASS_SHINE}" stroke-width="1" stroke-linecap="round" opacity="0.5" />`,
        // Wide low-floor sliding double doors + central saloon windows
        `<rect x="30" y="23.4" width="10" height="15.4" rx="1.2" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<rect x="31.5" y="24.5" width="3" height="6.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="35.5" y="24.5" width="3" height="6.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="35" y1="23.6" x2="35" y2="38.5" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<rect x="80" y="23.4" width="10" height="15.4" rx="1.2" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<rect x="81.5" y="24.5" width="3" height="6.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="85.5" y="24.5" width="3" height="6.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="85" y1="23.6" x2="85" y2="38.5" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<rect x="43" y="24.2" width="10.2" height="5.6" rx="1" fill="${GLASS_DARK}" />`,
        `<rect x="54.9" y="24.2" width="10.2" height="5.6" rx="1" fill="${GLASS_DARK}" />`,
        `<rect x="66.8" y="24.2" width="10.2" height="5.6" rx="1" fill="${GLASS_DARK}" />`,
        `<line x1="45" y1="25.2" x2="49" y2="29" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.4" />`,
        `<line x1="69" y1="25.2" x2="73" y2="29" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.4" />`,
        // TER door highlight dots + twin inset headlamps & tail lights
        `<circle cx="35" cy="34.6" r="0.9" fill="${BRASS_LIGHT}" />`,
        `<circle cx="85" cy="34.6" r="0.9" fill="${BRASS_LIGHT}" />`,
        `<circle cx="110.2" cy="35.2" r="1.4" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.5" />`,
        `<circle cx="9.8" cy="35.2" r="1.2" fill="#E63946" stroke="${ESPRESSO}" stroke-width="0.5" />`,
      ].join('');
      break;
    }

    case 'ter_emu': {
      // Bombardier Z 50000 "Francilien" — sleek commuter EMU with wide panoramic windows & bright band
      const sec = cleanColor(secondaryColor, '#E7ECF0');
      const stripe = cleanColor(stripeColor, '#F28C00');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(26, 17.8, 4.4, 1, true, true),
        modernBogie(18, 45.2, 3.2, 4.6),
        modernBogie(40, 45.2, 3.2, 4.6), // articulated Jacobs bogie
        modernBogie(96, 45.2, 3.2, 4.6),
        // Articulated bellows joint
        `<rect x="37" y="19" width="6" height="22" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="39" y1="19.5" x2="39" y2="40.5" stroke="${SLATE_MID}" stroke-width="0.8" />`,
        `<line x1="41" y1="19.5" x2="41" y2="40.5" stroke="${SLATE_MID}" stroke-width="0.8" />`,
        // Trailing car section
        `<path d="M5 19 Q5 17.8 7 17.8 H37.5 V41.2 H5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Leading wide-face Francilien car
        `<path d="M42.5 17.8 H106.5 C111 17.8 113.5 22.8 113.8 29.8 L113.5 39.2 Q113.2 41.2 110.5 41.2 H42.5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Roof AC fairing crown
        `<rect x="8" y="16.4" width="26" height="2" rx="0.8" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<rect x="49" y="16" width="52" height="2.2" rx="1" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Signature bright horizontal livery skirt & commuter band
        `<rect x="5.5" y="34.2" width="31.5" height="6.4" fill="${accent}" />`,
        `<rect x="43" y="34.2" width="69.5" height="6.4" fill="${accent}" />`,
        `<rect x="5.5" y="32" width="31.5" height="2.4" fill="${stripe}" />`,
        `<rect x="43" y="32" width="68.5" height="2.4" fill="${stripe}" />`,
        // Signature giant dark-framed commuter saloon windows
        `<rect x="7" y="21.4" width="12.2" height="9.4" rx="1" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="21.2" y="21.4" width="13.5" height="9.4" rx="1" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="64" y="21.4" width="19" height="9.4" rx="1" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<line x1="73.5" y1="21.6" x2="73.5" y2="30.6" stroke="${SLATE_LIGHT}" stroke-width="0.7" />`,
        `<line x1="66.5" y1="22.8" x2="70.5" y2="29.4" stroke="${GLASS_SHINE}" stroke-width="1" opacity="0.5" />`,
        // Wide Francilien contrast double doors
        `<rect x="48.5" y="20.6" width="12.5" height="19.8" rx="1" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<rect x="50" y="22.2" width="4" height="8.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="55.5" y="22.2" width="4" height="8.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="54.8" y1="20.8" x2="54.8" y2="40.2" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="86" y="20.6" width="12.5" height="19.8" rx="1" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<rect x="87.5" y="22.2" width="4" height="8.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="93" y="22.2" width="4" height="8.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="92.2" y1="20.8" x2="92.2" y2="40.2" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        // Iconic dark wraparound flat cab face + LED destination header
        `<path d="M101.2 19.2 H109.5 C111.5 20.6 112.8 25 113 30.8 H101.2 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<rect x="108.5" y="20.2" width="2.4" height="2" rx="0.4" fill="${BRASS_LIGHT}" opacity="0.9" />`,
        `<path d="M102.2 22.8 H110.2 L111.6 29 H102.2 Z" fill="${GLASS_DARK}" />`,
        `<line x1="104" y1="23.5" x2="108" y2="28.4" stroke="${GLASS_SHINE}" stroke-width="1.1" opacity="0.6" />`,
        // Sleek horizontal LED headlights & coupler
        `<rect x="107.8" y="34.8" width="5.2" height="1.8" rx="0.6" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
        scharfenbergCoupler(113.2, 39.2, 1),
      ].join('');
      break;
    }

    case 'agc': {
      // Bombardier AGC (Z 27500 / B 81500 / B 82500 BiBi) — angled cab & BiBi roof traction hump
      const sec = cleanColor(secondaryColor, '#CED6DD');
      const stripe = cleanColor(stripeColor, '#E6A100');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(21, 18.2, 4.4, 1, true, false),
        modernBogie(18, 45.1, 3.3, 4.8),
        modernBogie(38.5, 45.1, 3.3, 4.8), // shared Jacobs bogie
        modernBogie(95, 45.1, 3.3, 4.8),
        // Dark corrugated articulation bellows
        `<rect x="35.8" y="19.5" width="5.4" height="21" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        // Rear car body
        `<path d="M5 19.6 Q5 18.2 7 18.2 H36.2 V41 H5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Leading AGC body with distinctive steep wedge-angled nose
        `<path d="M40.8 18.2 H94.5 C99 18.2 103.5 22 109.8 30.8 L113.8 36.2 C114.6 37.8 113.8 40.8 110.2 41 H40.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // BiBi roof traction / exhaust fairing hump
        `<path d="M49 18.2 L52 15.2 H70 L73 18.2 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<line x1="54" y1="16.7" x2="68" y2="16.7" stroke="${SLATE_LIGHT}" stroke-width="0.7" stroke-dasharray="2 1.5" />`,
        // Sweeping regional accent stripe & curved nose flash
        `<path d="M5.5 34.4 H35.6 V39.6 H5.5 Z" fill="${accent}" />`,
        `<path d="M41.2 34.4 H96 Q103 34.4 112.5 36.8 L111.5 40.4 H41.2 Z" fill="${accent}" />`,
        `<path d="M5.5 33 H35.6" fill="none" stroke="${stripe}" stroke-width="1.6" />`,
        `<path d="M41.2 33 H94 Q100 33 108 35.6" fill="none" stroke="${stripe}" stroke-width="1.6" />`,
        // Continuous recessed dark window band
        `<rect x="8" y="22.8" width="24.5" height="6.8" rx="1.2" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<line x1="20" y1="23" x2="20" y2="29.4" stroke="${SLATE_DARK}" stroke-width="1.1" />`,
        `<rect x="46" y="22.8" width="24" height="6.8" rx="1.2" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<line x1="58" y1="23" x2="58" y2="29.4" stroke="${SLATE_DARK}" stroke-width="1.1" />`,
        `<line x1="49" y1="24" x2="53" y2="28.4" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.48" />`,
        // Sliding low-floor door
        `<rect x="74" y="22" width="10.2" height="17.8" rx="1" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<rect x="75.8" y="23.4" width="6.6" height="6.2" rx="0.7" fill="${GLASS_DARK}" />`,
        `<line x1="79.1" y1="22.2" x2="79.1" y2="39.6" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Signature black wedge-brow cab windshield & side glass
        `<path d="M88.5 21.8 H97.5 C101.2 22.8 104.8 26.8 107.6 31.2 H88.5 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<path d="M95.8 22.6 C99.2 23.2 103 27 105.6 30.4 H95.8 Z" fill="${GLASS_DARK}" />`,
        `<line x1="98.2" y1="23.6" x2="102.6" y2="29.2" stroke="${GLASS_SHINE}" stroke-width="1.1" opacity="0.65" />`,
        `<rect x="89.8" y="22.8" width="4.5" height="5.8" rx="0.6" fill="${GLASS_DARK}" />`,
        // Scharfenberg nose coupler + crisp dual headlights
        scharfenbergCoupler(112.8, 38.6, 1),
        `<circle cx="109.6" cy="34.2" r="1.4" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.5" />`,
      ].join('');
      break;
    }

    case 'regiolis': {
      // Alstom Coradia Régiolis — metallic silver, low-floor cab, blue/violet band, roof equipment fairings
      const sec = cleanColor(secondaryColor, '#DFE5EA');
      const stripe = cleanColor(stripeColor, '#6C2E92');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(29, 18.2, 4.4, 1, true, true),
        modernBogie(17, 45.2, 3.2, 4.5),
        modernBogie(42, 45.2, 3.2, 4.5), // Jacobs articulated bogie
        modernBogie(95, 45.2, 3.2, 4.5),
        // Raised smooth aerodynamic roof fairings
        `<path d="M7 18.6 L11 15.6 H38 L40.5 18.6 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<path d="M46 18.6 L49.5 15.6 H84 L87.5 18.6 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        // Seamless dark bellows
        `<rect x="39.5" y="19" width="5" height="22" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Rear carbody
        `<path d="M5 19.6 Q5 18.2 7 18.2 H40 V41.2 H5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Leading low-floor sleek Régiolis cab car
        `<path d="M44 18.2 H94.5 C103.5 18.2 110.2 24 114.6 32.8 C115.6 35 115.2 38.6 112.4 40.8 Q111 41.4 108 41.4 H44 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Blue/violet regional band wrapping along waist
        `<path d="M5.5 31.8 H39.5 V34.6 H5.5 Z" fill="${accent}" />`,
        `<path d="M5.5 34.6 H39.5 V36.5 H5.5 Z" fill="${stripe}" />`,
        `<path d="M44.5 31.8 H94 Q103 31.8 113.8 35.8 L113.2 37.8 Q102 34.8 93 34.8 H44.5 Z" fill="${accent}" />`,
        `<path d="M44.5 34.8 H93.5 Q102 34.8 112.8 38.6 L111.8 40 H44.5 Z" fill="${stripe}" />`,
        // Lower dark skirt cutout line
        `<line x1="6" y1="39.4" x2="39" y2="39.4" stroke="${SLATE_DARK}" stroke-width="1.6" />`,
        `<line x1="45" y1="39.4" x2="88" y2="39.4" stroke="${SLATE_DARK}" stroke-width="1.6" />`,
        // Continuous tinted flush window strips
        `<rect x="7.5" y="22.8" width="28.5" height="6.8" rx="1.4" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<line x1="17" y1="23" x2="17" y2="29.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="26.5" y1="23" x2="26.5" y2="29.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<rect x="46.5" y="22.8" width="12.5" height="6.8" rx="1.2" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="72" y="22.8" width="18" height="6.8" rx="1.2" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<line x1="81" y1="23" x2="81" y2="29.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="74.5" y1="24" x2="78.2" y2="28.4" stroke="${GLASS_SHINE}" stroke-width="0.95" opacity="0.52" />`,
        // Wide low-floor boarding door
        `<rect x="60.8" y="22" width="9.4" height="18.6" rx="0.9" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="62.2" y="23.4" width="6.6" height="6.6" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="65.5" y1="22.2" x2="65.5" y2="40.4" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Signature sleek black almond cab mask sweeping back past side window
        `<path d="M93.5 21.8 H101.5 C106.5 23.6 109.8 27.6 112.4 32.4 L106.5 31.4 C100 30.2 94.8 29.8 93.5 27.6 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<path d="M98.5 22.8 C104 24.4 107.6 27.5 110.2 31.2 L101 29.6 Z" fill="${GLASS_DARK}" />`,
        `<line x1="101.5" y1="24.2" x2="106.5" y2="29.2" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.68" />`,
        // Crisp modern white LED slash headlights
        `<path d="M106.2 33.4 L112.2 35.4 L111 36.6 L105.4 34.8 Z" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'regio2n': {
      // Bombardier Regio 2N / Omneo — UNMISTAKABLE alternating double-deck + single-deck profile!
      const sec = cleanColor(secondaryColor, '#D5DCE2');
      const stripe = cleanColor(stripeColor, '#C8102E');
      body = [
        catenaryWire(3.6),
        railTrackBase(),
        // Pantograph sits unmistakably on the LOW single-deck intermediate car!
        singleArmPantograph(54, 19.6, 3.6, 1, true, true),
        modernBogie(17, 45.2, 3.1, 4.4),
        modernBogie(42.5, 45.2, 3.1, 4.4),
        modernBogie(65.5, 45.2, 3.1, 4.4),
        modernBogie(99, 45.2, 3.1, 4.4),
        // Articulation bellows between tall / short / tall cars
        `<rect x="40" y="20" width="4.8" height="21" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<rect x="63.2" y="20" width="4.8" height="21" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Rear TALL double-deck car (x=5..40.5, roof at y=11.6!)
        `<path d="M5 13.8 C5 12 7 11.4 10 11.4 H37.5 C39.8 11.4 40.5 12.6 40.5 14.5 V41.6 H5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Center SHORT single-deck access car (x=44.2..63.8, roof at y=19.8!)
        `<path d="M44.2 21 Q44.2 19.6 46 19.6 H62 Q63.8 19.6 63.8 21 V41.6 H44.2 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Front TALL double-deck Omneo cab car (x=67.5..114.5, roof at y=11.6!)
        `<path d="M67.5 14.5 C67.5 12.6 68.5 11.4 71 11.4 H96.5 C103.5 11.4 108.5 15.8 111.5 23.2 L114.4 33.4 C115 36.8 114.4 40.6 111.2 41.6 H67.5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Bold roof crown dark rim highlights
        `<path d="M6.5 13.4 H39" stroke="${SLATE_MID}" stroke-width="1.4" stroke-linecap="round" />`,
        `<path d="M69 13.4 H96.5" stroke="${SLATE_MID}" stroke-width="1.4" stroke-linecap="round" />`,
        // Signature mid-deck beltline stripe tying tall & short cars together
        `<rect x="5.5" y="24.2" width="34.5" height="3.2" fill="${accent}" />`,
        `<rect x="5.5" y="27.4" width="34.5" height="1.2" fill="${stripe}" />`,
        `<rect x="68" y="24.2" width="43.5" height="3.2" fill="${accent}" />`,
        `<rect x="68" y="27.4" width="44.2" height="1.2" fill="${stripe}" />`,
        // Lower accent skirts
        `<rect x="5.5" y="37.2" width="34.5" height="3.8" fill="${accent}" />`,
        `<rect x="44.8" y="37.2" width="18.4" height="3.8" fill="${accent}" />`,
        `<rect x="68" y="37.2" width="45" height="3.8" fill="${accent}" />`,
        // REAR CAR — TWO unmistakable window decks
        `<rect x="8" y="15.8" width="29" height="5.8" rx="1.2" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="17.5" y1="16" x2="17.5" y2="21.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="27" y1="16" x2="27" y2="21.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<rect x="8" y="30" width="29" height="5.6" rx="1.2" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="17.5" y1="30.2" x2="17.5" y2="35.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="27" y1="30.2" x2="27" y2="35.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        // CENTER LOW CAR — wide double-leaf boarding doors at platform level!
        `<rect x="47.5" y="23.2" width="13" height="17.8" rx="1" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<rect x="49.2" y="24.8" width="4" height="6.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="54.8" y="24.8" width="4" height="6.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="54" y1="23.4" x2="54" y2="40.8" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        // FRONT CAR — TWO unmistakable window decks + Omneo forehead window
        `<rect x="70.5" y="15.8" width="24" height="5.8" rx="1.2" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="78.5" y1="16" x2="78.5" y2="21.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="86.5" y1="16" x2="86.5" y2="21.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<rect x="70.5" y="30" width="24" height="5.6" rx="1.2" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="78.5" y1="30.2" x2="78.5" y2="35.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="86.5" y1="30.2" x2="86.5" y2="35.4" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="73" y1="16.8" x2="76" y2="20.6" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.55" />`,
        `<line x1="81" y1="31" x2="84" y2="34.5" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.45" />`,
        // Omneo black sloped front cab mask + upper deck brow window
        `<path d="M97 16 H103.5 C106.5 18 109.2 23 111.5 31.8 H97 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<path d="M98.5 17.4 H103 C104.8 18.8 106.2 20.6 107.2 22.8 H98.5 Z" fill="${GLASS_DARK}" />`,
        `<path d="M98.5 24.4 H108.2 L110.2 30.8 H98.5 Z" fill="${GLASS_DARK}" />`,
        `<line x1="101.5" y1="25.2" x2="105.5" y2="29.8" stroke="${GLASS_SHINE}" stroke-width="1.1" opacity="0.65" />`,
        `<rect x="109.6" y="34" width="4" height="2.2" rx="0.6" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
        scharfenbergCoupler(114.2, 39.2, 1),
      ].join('');
      break;
    }

    case 'coradia_liner': {
      // Alstom Coradia Liner — sleek long-distance Intercités EMU with 1st/2nd class livery distinction
      const sec = cleanColor(secondaryColor, '#E4E8ED');
      const stripe = cleanColor(stripeColor, '#B51A3B');
      body = [
        catenaryWire(4.6),
        railTrackBase(),
        singleArmPantograph(25, 18.2, 4.6, 1, true, true),
        shroudedWheelPair(18, 45.2, 3.1, 4.4),
        shroudedWheelPair(41, 45.2, 3.1, 4.4),
        shroudedWheelPair(94, 45.2, 3.1, 4.4),
        // Long sleek aerodynamic roof fairings
        `<path d="M7 18.6 L10 15.8 H36 L38.5 18.6 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<path d="M46 18.6 L49 15.8 H82 L85 18.6 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        // Flush articulated joint
        `<rect x="38.5" y="19" width="4.6" height="22.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Rear 2nd-class car section
        `<path d="M5 19.6 Q5 18.2 7 18.2 H39 V41.8 H5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Elongated aerodynamic front 1st-class driving car
        `<path d="M42.8 18.2 H89 C99.5 18.2 108.6 24.5 115.6 34.4 C116.8 36.2 115.8 39.8 112.4 41.4 Q110.2 42 107 42 H42.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Distinct 2nd-class cool teal/blue header over rear car vs 1st-class warm gold/brass over front!
        `<rect x="6" y="19.6" width="32" height="2" rx="0.5" fill="${accent}" />`,
        `<rect x="62" y="19.6" width="27" height="2.2" rx="0.6" fill="${BRASS}" />`,
        // Sleek flush lower aero skirt
        `<path d="M5.5 37.8 H38.5 V41.4 H5.5 Z" fill="${SLATE_DARK}" />`,
        `<path d="M43.2 37.8 H113.2 Q111.5 41.4 107 41.6 H43.2 Z" fill="${SLATE_DARK}" />`,
        // Intercités crimson speed swoosh stripe
        `<path d="M5.5 32.8 H38.5 V35.6 H5.5 Z" fill="${accent}" />`,
        `<path d="M5.5 35.6 H38.5 V37 H5.5 Z" fill="${stripe}" />`,
        `<path d="M43.2 32.8 H93 Q102.5 32.8 114.6 36.4 L113.8 38.2 Q102 35.8 92 35.8 H43.2 Z" fill="${stripe}" />`,
        `<path d="M43.2 31.6 H90 Q98 31.6 105 33.4" fill="none" stroke="${accent}" stroke-width="1.3" />`,
        // Continuous panoramic black-tinted windows
        `<rect x="7.5" y="23.2" width="28.5" height="6.8" rx="1.4" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<line x1="17" y1="23.4" x2="17" y2="29.8" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="26.5" y1="23.4" x2="26.5" y2="29.8" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<rect x="61.5" y="23.2" width="25" height="6.8" rx="1.4" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<line x1="74" y1="23.4" x2="74" y2="29.8" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="64.5" y1="24.2" x2="68.5" y2="28.8" stroke="${GLASS_SHINE}" stroke-width="0.95" opacity="0.52" />`,
        // Subtle 1st-class gold mark
        `<text x="64.5" y="21.4" font-family="Georgia, serif" font-size="3.1" font-weight="700" fill="${ESPRESSO}">1</text>`,
        // Flush sliding door
        `<rect x="48" y="22.4" width="9.8" height="15.2" rx="0.9" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="49.8" y="23.8" width="6.2" height="6.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="52.9" y1="22.6" x2="52.9" y2="37.4" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Sleek swept black cab canopy mask
        `<path d="M89.5 21.6 H97.2 C103.8 24 108.5 28 112.4 33 L103 31.4 C96 30.2 91.5 29.8 89.5 28 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<path d="M95.5 22.8 C101.8 24.8 106.5 28 109.8 31.8 L99 30 Z" fill="${GLASS_DARK}" />`,
        `<line x1="99" y1="24.2" x2="104.5" y2="29.4" stroke="${GLASS_SHINE}" stroke-width="1.2" stroke-linecap="round" opacity="0.68" />`,
        // Razor LED headlight blade
        `<path d="M106.4 33.8 L113.2 35.8 L111.8 37 L105.6 35.1 Z" fill="${MAGLEV_CORE}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'loco_classic': {
      // SNCF BB 26000 "Sybic" boxy angular electric loco pulling classic Corail coach!
      const coach = cleanColor(secondaryColor, '#D9DFE4');
      const stripe = cleanColor(stripeColor, '#C8102E');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        // Dual opposing single-arm Faiveley pantographs on BB 26000 roof
        singleArmPantograph(68, 17.6, 4.4, -1, false, false),
        singleArmPantograph(98, 17.6, 4.4, 1, true, true),
        // Coach bogies + heavy Sybic B-B locomotive bogies
        modernBogie(15, 45, 3.2, 4.5),
        modernBogie(39, 45, 3.2, 4.5),
        modernBogie(67, 44.6, 3.8, 5.5),
        modernBogie(100, 44.6, 3.8, 5.5),
        // Coupler + UIC buffers between Corail coach and BB 26000
        `<rect x="49" y="36.2" width="5.8" height="2" fill="${ESPRESSO}" />`,
        uicBuffer(49.5, 35.6, 'right'),
        uicBuffer(54.2, 35.6, 'left'),
        uicBuffer(113, 35.6, 'right'),
        // Underbody loco transformer box
        `<rect x="76.5" y="38.5" width="14" height="5.8" rx="1.1" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        // --- LEFT: Classic Corail Coach (x=4..49.5) ---
        `<rect x="4" y="19.8" width="45.5" height="21" rx="1.4" fill="${coach}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<path d="M4.5 21.4 H49 V19.8 H5.5 Z" fill="${SLATE_MID}" />`,
        // Dark Corail window ribbon & crisp passenger panes
        `<rect x="6" y="24.2" width="33.5" height="6.8" rx="0.8" fill="${SLATE_DARK}" />`,
        `<rect x="7.5" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="16" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="24.5" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="33" y="25.2" width="5" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        // Iconic Corail colored boarding door!
        `<rect x="41.2" y="22.8" width="6.2" height="17" rx="0.7" fill="${accent}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="42.4" y="24.6" width="3.8" height="5.6" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="34.8" width="36.2" height="2" fill="${stripe}" />`,
        `<line x1="4.5" y1="39.2" x2="49" y2="39.2" stroke="${SLATE_DARK}" stroke-width="1.4" />`,
        // --- RIGHT: SNCF BB 26000 Sybic Boxy Angular Electric Loco (x=54..113) ---
        `<path d="M59.5 18 H107.5 L112.8 25.4 L113.2 38.8 Q113.2 40.4 110.8 40.4 H56.2 Q54 40.4 54 38.8 L54.4 25.4 Z" fill="${coach}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Roof raised resistor bank + equipment cowling
        `<rect x="72" y="15.8" width="23" height="2.4" rx="0.6" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        // Bold Sybic two-tone livery band
        `<rect x="54.6" y="28.8" width="58" height="8.6" fill="${accent}" />`,
        `<line x1="54.6" y1="28.5" x2="112.6" y2="28.5" stroke="${stripe}" stroke-width="1.6" />`,
        `<line x1="54.6" y1="37.6" x2="112.6" y2="37.6" stroke="${SLATE_DARK}" stroke-width="1.4" />`,
        // Signature horizontal ribbed side ventilation louvers
        `<rect x="69.5" y="21.4" width="28" height="5.8" rx="0.6" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="71" y1="23.2" x2="96" y2="23.2" stroke="${SLATE_LIGHT}" stroke-width="0.8" />`,
        `<line x1="71" y1="25.2" x2="96" y2="25.2" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        // Steep wraparound angular cab windows (both ends)
        `<path d="M58 21 H64.2 V26.8 H55.6 Z" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<path d="M103 21 H109.2 L111.6 26.8 H103 Z" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<line x1="105" y1="21.8" x2="108.5" y2="26.2" stroke="${GLASS_SHINE}" stroke-width="1.1" opacity="0.65" />`,
        `<rect x="65" y="21.4" width="3" height="5.2" rx="0.4" fill="${GLASS_DARK}" />`,
        `<rect x="99" y="21.4" width="3" height="5.2" rx="0.4" fill="${GLASS_DARK}" />`,
        // Classic Sybic front nose grille & bright round headlamp
        `<polygon points="83.5,30.2 87,33.1 83.5,36 80,33.1" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.7" opacity="0.85" />`,
        `<circle cx="110.2" cy="33.1" r="1.7" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<circle cx="56.8" cy="33.1" r="1.3" fill="#E63946" stroke="${ESPRESSO}" stroke-width="0.5" />`,
      ].join('');
      break;
    }

    case 'vectron': {
      // Siemens Vectron MS — iconic flat-raked cab + dual pantographs + dark anthracite roof + coach!
      const coach = cleanColor(secondaryColor, '#CFD7DF');
      const stripe = cleanColor(stripeColor, '#E69F00');
      body = [
        catenaryWire(4.2),
        railTrackBase(),
        // Dual high-speed single-arm pantographs (rear folded, front raised!)
        singleArmPantograph(64.5, 16.4, 4.2, -1, false, false),
        singleArmPantograph(98.5, 16.4, 4.2, 1, true, true),
        // Coach bogies + muscular Vectron bogies
        modernBogie(15, 45, 3.2, 4.5),
        modernBogie(39, 45, 3.2, 4.5),
        modernBogie(66, 44.6, 3.8, 5.5),
        modernBogie(100, 44.6, 3.8, 5.5),
        // Coupler + European buffers
        `<rect x="49" y="36.2" width="5" height="2" fill="${ESPRESSO}" />`,
        uicBuffer(49.5, 35.6, 'right'),
        uicBuffer(53.8, 35.6, 'left'),
        uicBuffer(113.2, 35.6, 'right'),
        // Snowplow / crash skirt under front nose
        `<path d="M106 40.4 H113.5 L114.6 44.8 H105 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="76" y="38.6" width="14.5" height="5.6" rx="1" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        // --- LEFT: Modern InterCity/Nightjet Coach (x=4..49.5) ---
        `<rect x="4" y="19.8" width="45.5" height="20.8" rx="1.2" fill="${coach}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="19.8" width="44.5" height="2.4" fill="${SLATE_DARK}" />`,
        `<rect x="5" y="33.4" width="44" height="3.2" fill="${accent}" />`,
        `<rect x="5" y="36.6" width="44" height="1.5" fill="${stripe}" />`,
        `<rect x="6.5" y="24.2" width="32.5" height="6.6" rx="0.9" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="17" y1="24.4" x2="17" y2="30.6" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<line x1="27.5" y1="24.4" x2="27.5" y2="30.6" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        `<rect x="40.8" y="22.8" width="6.2" height="17" rx="0.6" fill="${coach}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="42.1" y="24.6" width="3.6" height="5.5" rx="0.4" fill="${GLASS_DARK}" />`,
        // --- RIGHT: Siemens Vectron MS Locomotive (x=53.5..113.5) ---
        `<path d="M57.2 16.8 H109.2 L113.2 26.8 L113.2 38.6 Q113.2 40.4 110.8 40.4 H55.6 Q53.5 40.4 53.5 38.6 L53.5 26.8 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Signature dark anthracite full roof cap
        `<path d="M57.2 16.8 H109.2 L110.4 19.8 H56 Z" fill="#21262D" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        // Roof cooling banks between dual pantographs
        `<rect x="70.5" y="15.2" width="21.5" height="1.8" rx="0.5" fill="#323942" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        // Iconic sharp geometric Vectron diagonal nose flank stripe!
        `<polygon points="53.8,33.5 112.8,33.5 112.8,36.6 53.8,36.6" fill="${stripe}" />`,
        `<polygon points="103,19.8 109.2,19.8 112.8,28.8 112.8,33.2 106.5,33.2" fill="${coach}" opacity="0.22" />`,
        // Sharp vertical side cooling louver slats along center machine room
        `<rect x="70" y="22.8" width="26.5" height="6.8" rx="0.6" fill="#262F38" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<path d="M73 23.2 V29.2 M76 23.2 V29.2 M79 23.2 V29.2 M82 23.2 V29.2 M85 23.2 V29.2 M88 23.2 V29.2 M91 23.2 V29.2 M94 23.2 V29.2" stroke="${SLATE_LIGHT}" stroke-width="0.75" opacity="0.65" />`,
        // Iconic deep dark-framed flat-raked cab windshields + crisp rectangular side cab windows
        `<path d="M56 20.6 H60.2 V26.8 H53.8 Z" fill="#18222B" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<path d="M106.4 20.6 H110.6 L112.8 26.8 H106.4 Z" fill="#18222B" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<line x1="108" y1="21.4" x2="110.6" y2="26.2" stroke="${GLASS_SHINE}" stroke-width="1.05" opacity="0.65" />`,
        `<rect x="61.5" y="21.4" width="5.2" height="5.4" rx="0.6" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="99.8" y="21.4" width="5.2" height="5.4" rx="0.6" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        // Triple Vectron LED headlamp layout
        `<circle cx="110.8" cy="30.8" r="1.4" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
        `<circle cx="111.5" cy="21.8" r="0.85" fill="${PARCHMENT_BRIGHT}" />`,
        `<circle cx="55.6" cy="30.8" r="1.2" fill="#E63946" stroke="${ESPRESSO}" stroke-width="0.4" />`,
      ].join('');
      break;
    }

    case 'oxygene': {
      // CAF Oxygène (Confort200 Intercités) — low-floor sleek curved nose + dark sweeping side visor
      const sec = cleanColor(secondaryColor, '#EEF2F5');
      const stripe = cleanColor(stripeColor, '#C8102E');
      body = [
        catenaryWire(5),
        railTrackBase(),
        singleArmPantograph(26, 18.8, 5, 1, true, true),
        shroudedWheelPair(18, 45.2, 3.1, 4.4),
        shroudedWheelPair(41, 45.2, 3.1, 4.4),
        shroudedWheelPair(95, 45.2, 3.1, 4.4),
        // Flush low-drag roof fairing
        `<rect x="10" y="17" width="24" height="2" rx="0.9" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<rect x="48" y="17" width="38" height="2" rx="0.9" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Seamless dark bellows
        `<rect x="38.8" y="19.6" width="4.4" height="21.6" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Trailing car section
        `<path d="M5 20.2 Q5 18.6 7.5 18.6 H39.2 V41.8 H5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Sleek swept duck-curve front driving car
        `<path d="M43 18.6 H89.5 C102 18.6 110.2 24.4 116 34.8 C117 36.8 116 40.4 112.4 41.6 Q110 42 106.5 42 H43 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Navy lower skirt & crisp Intercités crimson speed swoosh
        `<path d="M5.5 36.6 H38.6 V41.4 H5.5 Z" fill="${accent}" />`,
        `<path d="M43.4 36.6 H113.8 Q112 41.2 106.5 41.5 H43.4 Z" fill="${accent}" />`,
        `<path d="M5.5 34.8 H38.6 V36.6 H5.5 Z" fill="${stripe}" />`,
        `<path d="M43.4 34.8 H94 Q103.5 34.8 114.6 37.8 L113.8 39.2 Q103 36.6 93 36.6 H43.4 Z" fill="${stripe}" />`,
        // Tall frameless low-floor panoramic windows
        `<rect x="7.5" y="22.8" width="28.2" height="9.2" rx="1.6" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="9" y="23.8" width="11.8" height="7.2" rx="0.9" fill="${GLASS_DARK}" />`,
        `<rect x="22.4" y="23.8" width="11.8" height="7.2" rx="0.9" fill="${GLASS_DARK}" />`,
        `<rect x="46.2" y="22.8" width="12.2" height="9.2" rx="1.4" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="47.5" y="23.8" width="9.6" height="7.2" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="71.5" y="22.8" width="18.2" height="9.2" rx="1.4" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="72.8" y="23.8" width="15.6" height="7.2" rx="0.8" fill="${GLASS_DARK}" />`,
        `<line x1="80.6" y1="24" x2="80.6" y2="30.8" stroke="${SLATE_DARK}" stroke-width="1" />`,
        `<line x1="74.5" y1="24.8" x2="78.5" y2="29.8" stroke="${GLASS_SHINE}" stroke-width="1.05" opacity="0.52" />`,
        // Wide low-floor boarding door
        `<rect x="60.2" y="22.2" width="9.4" height="19" rx="1" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="61.6" y="23.8" width="6.6" height="7.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<line x1="64.9" y1="22.4" x2="64.9" y2="41" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Iconic bold obsidian swept side visor & deeply raked windscreen
        `<path d="M92.5 22 H99.5 C106 24.4 110.2 28.4 113.2 33.4 L104.2 32 C97.2 31 93.4 30.8 92.5 28.4 Z" fill="#182028" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<path d="M97 23 C103 25 107.6 28.2 110.8 32 L100.8 30.4 Z" fill="${GLASS_DARK}" />`,
        `<line x1="100.2" y1="24.4" x2="105.6" y2="29.6" stroke="${MAGLEV_CORE}" stroke-width="1.15" stroke-linecap="round" opacity="0.72" />`,
        // Angular blade LED headlights
        `<path d="M107.6 34 L113.8 35.8 L112.8 36.9 L106.8 35.2 Z" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.4" />`,
      ].join('');
      break;
    }

    case 'tgv_classic': {
      // Alstom TGV Atlantique / Réseau — iconic pointed flat-sloped power car + articulated single-deck coach
      const sec = cleanColor(secondaryColor, '#CFD6DC');
      const stripe = cleanColor(stripeColor, '#E03A3E');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(60, 17.8, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4), // articulated power/coach seam bogie
        shroudedWheelPair(64, 45.2, 3.1, 4.4),
        shroudedWheelPair(94, 45.2, 3.1, 4.4),
        // Raised aerodynamic rear pantograph fairing on power car
        `<path d="M51 18.8 L54.5 16 H67 L70.5 18.8 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        // Articulated bellows joint
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // --- LEFT: Classic Single-Deck Articulated TGV Coach (x=4..45) ---
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="2.4" fill="${SLATE_MID}" />`,
        // Iconic bold Atlantique/Réseau dark window stripe
        `<rect x="4.5" y="23.6" width="40" height="7.4" fill="${accent}" />`,
        `<rect x="6.5" y="24.8" width="8.5" height="5" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="17" y="24.8" width="8.5" height="5" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="27.5" y="24.8" width="8.5" height="5" rx="0.8" fill="${GLASS_DARK}" />`,
        `<line x1="9" y1="25.6" x2="12" y2="29" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.48" />`,
        `<line x1="29.5" y1="25.6" x2="32.5" y2="29" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.48" />`,
        `<rect x="38" y="23.2" width="5.2" height="17" rx="0.6" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="39.2" y="24.8" width="2.8" height="4.8" rx="0.4" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="34.2" width="40" height="2" fill="${stripe}" />`,
        `<line x1="4.5" y1="39.4" x2="44.5" y2="39.4" stroke="${SLATE_DARK}" stroke-width="1.8" />`,
        // --- RIGHT: Iconic Pointed Steeply-Sloped TGV Power Car (x=49..116) ---
        `<path d="M49 18.8 H89.5 L114.6 34.4 C116.4 35.6 116.5 38.6 114.2 40.6 C112.4 41.8 109.2 42 105.5 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Classic bold TGV sloped livery wedge & crisp accent stripe
        `<path d="M49.5 31.2 H94 L114.8 36.8 L113.8 39.6 H49.5 Z" fill="${accent}" />`,
        `<path d="M49.5 29.6 H90.8 L112.5 35.4" fill="none" stroke="${stripe}" stroke-width="1.5" />`,
        // Shrouded lower aero skirt
        `<path d="M49.5 39.2 H112 Q109 41.6 105.5 41.6 H49.5 Z" fill="${SLATE_DARK}" />`,
        // Iconic diagonal parallel TGV cooling louvers!
        `<path d="M62 22.8 H81 L78 27.6 H59 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<path d="M65 22.8 L62 27.6 M68.5 22.8 L65.5 27.6 M72 22.8 L69 27.6 M75.5 22.8 L72.5 27.6" stroke="${SLATE_DARK}" stroke-width="0.9" />`,
        // Recessed iconic sharply-angled TGV windshield & high side window
        `<path d="M89.2 20.6 L101.6 28.4 H90.4 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="92.2" y1="22.8" x2="97.8" y2="27.2" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.7" />`,
        `<rect x="83.6" y="21.4" width="4.4" height="5.4" rx="0.6" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        // Signature recessed dual nose headlamps & nose seam
        `<circle cx="109.2" cy="34.2" r="1.45" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
        `<line x1="108.5" y1="38.2" x2="115" y2="38.2" stroke="${ESPRESSO}" stroke-width="0.9" />`,
      ].join('');
      break;
    }

    case 'tgv_duplex': {
      // Alstom TGV Duplex — iconic sloped power car + unmistakable TWO-STORY double-deck coach!
      const sec = cleanColor(secondaryColor, '#D8DFE5');
      const stripe = cleanColor(stripeColor, '#E69F00');
      body = [
        catenaryWire(3.6),
        railTrackBase(),
        singleArmPantograph(61, 16.4, 3.6, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(48.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(65, 45.2, 3.1, 4.4),
        shroudedWheelPair(95, 45.2, 3.1, 4.4),
        // Articulated bellows joint
        `<rect x="46.2" y="18.2" width="5" height="23.2" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // --- LEFT: Unmistakable TALL TWO-STORY TGV Duplex Coach (x=4..46.8, roof y=13.2!) ---
        `<path d="M4 15.6 C4 13.8 6 13.2 8.5 13.2 H44 C46 13.2 46.8 14.4 46.8 16.2 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<path d="M5 14.9 H45.2" stroke="${SLATE_MID}" stroke-width="1.8" stroke-linecap="round" />`,
        // UPPER DECK panoramic window band
        `<rect x="6" y="17.2" width="37.5" height="6.2" rx="1.4" fill="#1C2733" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="7.8" y="18.1" width="9.8" height="4.4" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="19.6" y="18.1" width="9.8" height="4.4" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="31.4" y="18.1" width="10.2" height="4.4" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="10" y1="18.8" x2="13" y2="21.8" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.52" />`,
        `<line x1="33.5" y1="18.8" x2="36.5" y2="21.8" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.52" />`,
        // Mid-deck bold livery beltline stripe separating upper & lower floors!
        `<rect x="4.5" y="25" width="41.8" height="3.2" fill="${accent}" />`,
        `<rect x="4.5" y="28.2" width="41.8" height="1.15" fill="${stripe}" />`,
        // LOWER DECK panoramic window band
        `<rect x="6" y="30.6" width="37.5" height="5.6" rx="1.2" fill="#1C2733" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="7.8" y="31.4" width="9.8" height="4" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="19.6" y="31.4" width="9.8" height="4" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="31.4" y="31.4" width="10.2" height="4" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="38.6" width="41.8" height="3" fill="${SLATE_DARK}" />`,
        // --- RIGHT: Iconic Rounded-Slope TGV Duplex Power Car (x=50.5..116) ---
        `<path d="M50.5 17.6 H89.5 C98.5 17.6 107.2 24.4 114.6 33.4 C116.8 36 116.2 39.6 113.2 41.2 C111 42 108 42 105 42 H50.5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Smooth roof transition fairing rising slightly toward Duplex coach
        `<path d="M50.5 17.6 L55.5 14.8 H69 L72.5 17.6 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        // Sweeping Duplex curved teardrop nose livery band
        `<path d="M51 25 H81 C92 25 103 31 114.8 36.2 L113.6 39.2 C102 35.4 90 32.2 78 32.2 H51 Z" fill="${accent}" />`,
        `<path d="M51 28.2 H79 C91 28.2 102.5 32.4 113.8 37.4" fill="none" stroke="${stripe}" stroke-width="1.3" />`,
        `<path d="M51 39 H112 Q109 41.6 105 41.6 H51 Z" fill="${SLATE_DARK}" />`,
        // Diagonal side intake grille louver strip
        `<path d="M62 20.6 H82 L79.5 24 H59.5 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<path d="M65 20.6 L62.5 24 M69 20.6 L66.5 24 M73 20.6 L70.5 24 M77 20.6 L74.5 24" stroke="${SLATE_DARK}" stroke-width="0.85" />`,
        // Sleek wraparound Duplex curved cockpit canopy
        `<path d="M90 19.6 C96 20 100.8 23.6 104 28.2 H91.2 Z" fill="#18232E" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="94" y1="21.2" x2="99.8" y2="26.8" stroke="${GLASS_SHINE}" stroke-width="1.2" stroke-linecap="round" opacity="0.72" />`,
        `<rect x="84.5" y="20.4" width="4.2" height="5.2" rx="0.6" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Vertical-ish twin Duplex nose headlamps
        `<path d="M107.6 32.2 L112.4 35 L110.8 36.2 L106.5 33.6 Z" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'tgv_m': {
      // Alstom TGV M (Avelia Horizon) — ultra-sleek compact snout + modern double-deck car!
      const sec = cleanColor(secondaryColor, '#EFF2F5');
      const stripe = cleanColor(stripeColor, '#D51E3F');
      body = [
        catenaryWire(3.6),
        railTrackBase(),
        singleArmPantograph(64, 15.8, 3.6, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(51, 45.2, 3.1, 4.4),
        shroudedWheelPair(66, 45.2, 3.1, 4.4),
        shroudedWheelPair(98, 45.2, 3.1, 4.4),
        // Flush seamless dark articulation joint
        `<rect x="49.2" y="16.4" width="4.2" height="25.2" fill="#181F26" />`,
        // --- LEFT: Next-Gen TGV M Flush Double-Deck Coach (x=4..49.6, roof y=12.8!) ---
        `<path d="M4 15.2 C4 13.4 6 12.8 8.8 12.8 H49.6 V42.2 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<path d="M5 14.5 H48.8" stroke="${SLATE_MID}" stroke-width="1.4" />`,
        // Ultra-clean flush continuous BLACK panoramic upper & lower window masks
        `<rect x="5" y="16.4" width="43.5" height="6.2" rx="1.2" fill="#161D24" />`,
        `<rect x="7" y="17.2" width="11" height="4.5" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="20" y="17.2" width="11" height="4.5" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="33" y="17.2" width="12.5" height="4.5" rx="0.5" fill="${GLASS_DARK}" />`,
        `<line x1="9" y1="18" x2="12" y2="21" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.58" />`,
        `<line x1="35" y1="18" x2="38" y2="21" stroke="${GLASS_SHINE}" stroke-width="0.9" opacity="0.58" />`,
        // Razor-thin Carmillon horizontal accent band between decks
        `<rect x="4.6" y="24.8" width="44.4" height="2.4" fill="${accent}" />`,
        `<rect x="4.6" y="27.2" width="44.4" height="1.1" fill="${stripe}" />`,
        `<rect x="5" y="29.4" width="43.5" height="5.8" rx="1.2" fill="#161D24" />`,
        `<rect x="7" y="30.2" width="11" height="4.1" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="20" y="30.2" width="11" height="4.1" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="33" y="30.2" width="12.5" height="4.1" rx="0.5" fill="${GLASS_DARK}" />`,
        // Full aero lower skirt
        `<rect x="4.5" y="38.8" width="44.5" height="3.2" fill="#1E252E" />`,
        // --- RIGHT: TGV M Ultra-Sleek Compact Sculpted Snout Power Car (x=53..116.5) ---
        `<path d="M53 15.8 H87.5 C98 15.8 106.2 21.8 112.2 29.8 C115.6 34.4 117.2 37.2 115.8 39.8 C114.2 42 110.2 42.2 105.5 42.2 H53 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Recessed seamless roof fairing pocket for acoustic pantograph
        `<path d="M54 15.8 L57 13.8 H71 L74 15.8 Z" fill="#2A323B" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Bold sweeping diagonal Avelia Horizon Carmillon speed slash!
        `<path d="M53.5 23.8 H74 L91 34.8 H115.5 L114.8 38.4 H86 L67 27.6 H53.5 Z" fill="${accent}" />`,
        `<path d="M53.5 27.6 H67.2 L86 38.4 H114" fill="none" stroke="${stripe}" stroke-width="1.25" />`,
        // Sculpted full dark aero underbody skirt & front chin splitter
        `<path d="M53.5 39 H114.6 Q112 41.8 105.5 41.9 H53.5 Z" fill="#1A2028" />`,
        // Minimal modern horizontal micro-louver vents
        `<path d="M64 19.6 H82 M64 21.2 H80 M64 22.8 H78" stroke="${SLATE_MID}" stroke-width="0.9" stroke-linecap="round" />`,
        // Iconic oversized jet-black wraparound fighter-canopy visor cowl!
        `<path d="M84.2 18.2 H94.8 C101.8 20.6 107 25.2 110.6 30.8 L93.2 28.4 C87.8 27.6 84.8 26.8 84.2 23.5 Z" fill="#141920" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<path d="M90.5 19.2 C97.2 21.2 102.8 24.8 106.8 29.2 L94.8 27.4 Z" fill="${GLASS_DARK}" />`,
        `<line x1="94.5" y1="20.6" x2="102.2" y2="27.2" stroke="${MAGLEV_CORE}" stroke-width="1.25" stroke-linecap="round" opacity="0.72" />`,
        // Sharp compact LED blade headlights
        `<path d="M107.8 32.6 L114 35.2 L112.4 36.2 L106.8 33.8 Z" fill="${MAGLEV_CORE}" stroke="${ESPRESSO}" stroke-width="0.4" />`,
      ].join('');
      break;
    }

    case 'tgv_m_plus': {
      // Fictional TGV M+ flagship (390 km/h) — silver, white, obsidian black & gold double-deck Avelia Horizon
      const sec = cleanColor(secondaryColor, '#F8FAFC');
      const stripe = cleanColor(stripeColor, '#D4AF37');
      body = [
        catenaryWire(3.6),
        railTrackBase(),
        singleArmPantograph(64, 15.8, 3.6, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(51, 45.2, 3.1, 4.4),
        shroudedWheelPair(66, 45.2, 3.1, 4.4),
        shroudedWheelPair(98, 45.2, 3.1, 4.4),
        `<rect x="49.2" y="16.4" width="4.2" height="25.2" fill="#090D14" />`,
        // Left double-deck coach: white upper body, metallic silver roof/mid panels, black panoramic glazing, gold trim
        `<path d="M4 15.2 C4 13.4 6 12.8 8.8 12.8 H49.6 V42.2 H4 Z" fill="${sec}" stroke="#0F172A" stroke-width="1.2" />`,
        `<path d="M4.6 13.4 H49 V16 H4.6 Z" fill="#CBD5E1" />`,
        `<rect x="5" y="16.4" width="43.5" height="6.2" rx="1.2" fill="#0F172A" />`,
        `<rect x="7" y="17.2" width="11" height="4.5" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="20" y="17.2" width="11" height="4.5" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="33" y="17.2" width="12.5" height="4.5" rx="0.5" fill="${GLASS_DARK}" />`,
        // Silver-black-gold waist livery
        `<rect x="4.6" y="24.0" width="44.4" height="1.8" fill="#94A3B8" />`,
        `<rect x="4.6" y="25.8" width="44.4" height="1.6" fill="${accent}" />`,
        `<rect x="4.6" y="27.4" width="44.4" height="1.4" fill="${stripe}" />`,
        `<rect x="5" y="29.4" width="43.5" height="5.8" rx="1.2" fill="#0F172A" />`,
        `<rect x="7" y="30.2" width="11" height="4.1" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="20" y="30.2" width="11" height="4.1" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="33" y="30.2" width="12.5" height="4.1" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="38.2" width="44.5" height="3.8" fill="${accent}" />`,
        `<rect x="4.5" y="37.2" width="44.5" height="1.0" fill="${stripe}" />`,
        // Right sculpted TGV M+ power car: white/silver upper, black fighter slash & gold racing bands
        `<path d="M53 15.8 H87.5 C98 15.8 106.2 21.8 112.2 29.8 C115.6 34.4 117.2 37.2 115.8 39.8 C114.2 42 110.2 42.2 105.5 42.2 H53 Z" fill="${sec}" stroke="#0F172A" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M54 15.8 L57 13.8 H71 L74 15.8 Z" fill="#94A3B8" stroke="#0F172A" stroke-width="0.65" />`,
        `<path d="M53.5 16.2 H86 L92 20.4 H53.5 Z" fill="#CBD5E1" opacity="0.85" />`,
        // Bold black diagonal aero slash framed in gleaming gold
        `<path d="M53.5 23.2 H75 L92 34.6 H115.5 L114.8 38.6 H85.5 L66.5 27.6 H53.5 Z" fill="${accent}" />`,
        `<path d="M53.5 22.8 H75.4 L92.6 34.2 H115.2" fill="none" stroke="${stripe}" stroke-width="1.35" />`,
        `<path d="M53.5 27.8 H66.4 L85.5 38.6 H114.4" fill="none" stroke="${stripe}" stroke-width="1.35" />`,
        // Black aero lower skirt & subtle M+ gold badge
        `<path d="M53.5 39 H114.6 Q112 41.8 105.5 41.9 H53.5 Z" fill="#0B0F17" />`,
        `<text x="64" y="21.8" font-family="system-ui, sans-serif" font-size="4.8" font-weight="800" fill="${accent}" letter-spacing="0.3">M+</text>`,
        `<path d="M84.2 18.2 H94.8 C101.8 20.6 107 25.2 110.6 30.8 L93.2 28.4 C87.8 27.6 84.8 26.8 84.2 23.5 Z" fill="#090D14" stroke="${stripe}" stroke-width="0.7" />`,
        `<path d="M90.5 19.2 C97.2 21.2 102.8 24.8 106.8 29.2 L94.8 27.4 Z" fill="${GLASS_DARK}" />`,
        `<line x1="94.5" y1="20.6" x2="102.2" y2="27.2" stroke="#FDE68A" stroke-width="1.2" stroke-linecap="round" opacity="0.86" />`,
        `<path d="M107.8 32.6 L114 35.2 L112.4 36.2 L106.8 33.8 Z" fill="#FEF08A" stroke="#0F172A" stroke-width="0.4" />`,
      ].join('');
      break;
    }

    case 'velaro_e320': {
      // Siemens Velaro e320 / Eurostar — streamlined dolphin nose + bold yellow-navy stripe!
      const sec = cleanColor(secondaryColor, '#E6ECF2');
      const stripe = cleanColor(stripeColor, '#FFD100');
      body = [
        catenaryWire(4.6),
        railTrackBase(),
        singleArmPantograph(24, 18.6, 4.6, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(40, 45.2, 3.1, 4.4),
        shroudedWheelPair(94, 45.2, 3.1, 4.4),
        // Shrouded streamlined roof ridge fairing
        `<rect x="11" y="16.8" width="23" height="2" rx="1" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<path d="M46 18.8 L49 17 H79 L82 18.8 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Seamless dark bellows
        `<rect x="37.4" y="19.6" width="4.4" height="21.8" fill="#131E29" />`,
        // Rear passenger car (distributed traction!)
        `<path d="M4 20.4 Q4 18.8 7 18.8 H37.8 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Iconic Siemens Velaro e320 long swept dolphin-nose lead car
        `<path d="M41.6 18.8 H82.5 C95.5 18.8 106.4 25.4 115.6 34.4 C117.4 36.2 117 39.2 114.2 41 C111.8 42 108 42 103.5 42 H41.6 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Bold iconic Eurostar navy lower/nose cowl sweep
        `<path d="M4.5 32.8 H37.2 V41.6 H4.5 Z" fill="${accent}" />`,
        `<path d="M42.2 32.8 H89 C98 32.8 106.5 35 115.4 37.8 L113.8 40.8 C110.5 41.6 106 41.6 102 41.6 H42.2 Z" fill="${accent}" />`,
        // Bold unmistakable Eurostar YELLOW racing stripe!
        `<path d="M4.5 30.8 H37.2 V33.6 H4.5 Z" fill="${stripe}" />`,
        `<path d="M42.2 30.8 H87 C97.5 30.8 107.2 33.4 115.8 36.8 L115 38.4 C106 35.4 96.5 33.6 86.5 33.6 H42.2 Z" fill="${stripe}" />`,
        // Navy continuous roof crown accent
        `<path d="M4.5 18.8 H37.2 V20.8 H4.5 Z" fill="${accent}" />`,
        `<path d="M42.2 18.8 H83 C88 18.8 93 20.2 98 22.4 L82.5 21 H42.2 Z" fill="${accent}" />`,
        // Continuous black panoramic window ribbon
        `<rect x="6.5" y="22.8" width="28.2" height="6.4" rx="1.4" fill="#152230" />`,
        `<rect x="8.2" y="23.6" width="11.2" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="21.4" y="23.6" width="11.4" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="44.5" y="22.8" width="38" height="6.4" rx="1.4" fill="#152230" />`,
        `<rect x="52" y="23.6" width="13.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="67.5" y="23.6" width="13" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="54.5" y1="24.4" x2="58.5" y2="27.8" stroke="${GLASS_SHINE}" stroke-width="0.95" opacity="0.52" />`,
        // Flush sliding passenger door integrated inside ribbon
        `<rect x="45.2" y="22.4" width="5.2" height="16.2" rx="0.7" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="46.4" y="23.8" width="2.8" height="5" rx="0.4" fill="${GLASS_DARK}" />`,
        // Swept high-set Velaro dolphin cockpit glass canopy!
        `<path d="M84.6 20.6 C91.8 20.8 97.6 23.6 102.6 28.4 L87.8 27.6 C84.8 27.2 84.2 25.4 84.6 20.6 Z" fill="#13202E" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<line x1="89.5" y1="21.8" x2="96.8" y2="26.6" stroke="${GLASS_SHINE}" stroke-width="1.2" stroke-linecap="round" opacity="0.74" />`,
        // Sleek dolphin cheek LED headlights
        `<path d="M104 29.8 L111.6 33.2 L109.4 34.1 L102.6 30.8 Z" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'frecciarossa': {
      // Hitachi / Bombardier Frecciarossa 1000 — scarlet crimson swept-arrow bullet nose!
      const sec = cleanColor(secondaryColor, '#23272D');
      const stripe = cleanColor(stripeColor, '#E9EDF0');
      body = [
        catenaryWire(4.6),
        railTrackBase(),
        singleArmPantograph(23, 18.4, 4.6, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(39.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94, 45.2, 3.1, 4.4),
        // Sleek recessed roof fairing
        `<rect x="10" y="16.8" width="22" height="1.8" rx="0.8" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Flush jet-black seamless joint
        `<rect x="37.4" y="19" width="3.8" height="22.4" fill="#14171B" />`,
        // Rear scarlet crimson car
        `<path d="M4 20 Q4 18.4 7 18.4 H37.6 V42 H4 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Iconic razor-arrow taut scarlet lead car!
        `<path d="M41 18.4 H83.5 C95.5 18.4 105.6 24.4 115.8 34.2 C117.5 35.8 117 39.2 113.8 41 C111 42 107.2 42 102.5 42 H41 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Crisp pearl-silver roof highlight sheen
        `<path d="M6 19.6 H36.5 M42 19.6 H83" stroke="${stripe}" stroke-width="0.95" opacity="0.65" />`,
        // Obsidian lower aerodynamic skirt & aggressive chin splitter
        `<path d="M4.5 37.8 H37.2 V41.6 H4.5 Z" fill="#1A1E24" />`,
        `<path d="M41.5 37.8 H114.8 Q111.5 41.6 102.5 41.6 H41.5 Z" fill="#1A1E24" />`,
        // Signature pearl-silver swept arrow pinstripe slicing nose to tail!
        `<path d="M4.5 33.4 H37.2" fill="none" stroke="${stripe}" stroke-width="1.5" />`,
        `<path d="M41.5 33.4 H89 C99.5 33.4 108 35.4 114.8 37.4" fill="none" stroke="${stripe}" stroke-width="1.5" />`,
        // Jet-black swept panoramic window mask (rear & lead cars)
        `<rect x="6" y="22.4" width="29" height="6.8" rx="1.2" fill="#161A20" />`,
        `<rect x="7.8" y="23.4" width="11.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="21.4" y="23.4" width="11.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<path d="M43.5 22.4 H83.5 L81.8 29.2 H43.5 Z" fill="#161A20" />`,
        `<rect x="51" y="23.4" width="13.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="66.5" y="23.4" width="13.2" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="54" y1="24.2" x2="58.5" y2="27.6" stroke="${GLASS_SHINE}" stroke-width="1" opacity="0.58" />`,
        // Silver-accented flush door edge
        `<rect x="44.2" y="22.2" width="5" height="15.8" rx="0.6" fill="${accent}" stroke="${stripe}" stroke-width="0.65" />`,
        `<rect x="45.3" y="23.8" width="2.8" height="4.8" rx="0.4" fill="${GLASS_DARK}" />`,
        // Fighter-jet angular black cockpit visor & silver arrow eyebrow!
        `<path d="M84.4 20.6 H91.8 C98.2 22.4 103.5 26 108 30.8 L88.4 28.8 C85 28.2 84 26.8 84.4 20.6 Z" fill="#12161B" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<path d="M89.2 21.6 C95.2 23 100.2 26 104 29.4 L90.8 27.8 Z" fill="${GLASS_DARK}" />`,
        `<path d="M84 20.4 H92 C98.8 22.2 104.5 25.8 109.5 31" fill="none" stroke="${stripe}" stroke-width="0.95" stroke-linecap="round" />`,
        `<line x1="92.8" y1="22.8" x2="99.6" y2="27.6" stroke="${GLASS_SHINE}" stroke-width="1.2" stroke-linecap="round" opacity="0.78" />`,
        // Aggressive swept sharp LED blade headlights
        `<path d="M105.6 31.6 L113.4 34.4 L111.2 35.4 L104.2 32.8 Z" fill="${MAGLEV_CORE}" stroke="${ESPRESSO}" stroke-width="0.4" />`,
      ].join('');
      break;
    }
    case 'steam_141r': {
      // SNCF 141 R (2-8-2 Mikado) — classic black boiler + tender + green vintage coach (no catenary!)
      const coach = cleanColor(secondaryColor, '#3B5249');
      const stripe = cleanColor(stripeColor, '#C8923A');
      body = [
        railTrackBase(),
        // Soft steam plume drifting from chimney
        `<circle cx="99.5" cy="12.5" r="3.2" fill="#E8E4DA" opacity="0.72" />`,
        `<circle cx="94" cy="9.2" r="4.1" fill="#F2EFE8" opacity="0.58" />`,
        `<circle cx="86.5" cy="7" r="4.8" fill="#F6F3EC" opacity="0.38" />`,
        // Coach bogies + tender wheels + 2-8-2 Mikado wheel arrangement
        modernBogie(16, 45.2, 3.0, 4.2),
        modernBogie(33, 45.2, 3.0, 4.2),
        // Tender frame wheels
        `<circle cx="48.5" cy="45.2" r="2.7" fill="${ESPRESSO}" /><circle cx="48.5" cy="45.2" r="1.4" fill="#8A9BA8" />`,
        `<circle cx="55.5" cy="45.2" r="2.7" fill="${ESPRESSO}" /><circle cx="55.5" cy="45.2" r="1.4" fill="#8A9BA8" />`,
        // Loco trailing pony, 4 coupled driving wheels, leading pony
        `<circle cx="67.5" cy="45.6" r="2.6" fill="${ESPRESSO}" /><circle cx="67.5" cy="45.6" r="1.3" fill="#8A9BA8" />`,
        `<circle cx="75.5" cy="44.2" r="4.1" fill="${ESPRESSO}" /><circle cx="75.5" cy="44.2" r="2.4" fill="#9BAAB5" />`,
        `<circle cx="83.5" cy="44.2" r="4.1" fill="${ESPRESSO}" /><circle cx="83.5" cy="44.2" r="2.4" fill="#9BAAB5" />`,
        `<circle cx="91.5" cy="44.2" r="4.1" fill="${ESPRESSO}" /><circle cx="91.5" cy="44.2" r="2.4" fill="#9BAAB5" />`,
        `<circle cx="99.5" cy="44.2" r="4.1" fill="${ESPRESSO}" /><circle cx="99.5" cy="44.2" r="2.4" fill="#9BAAB5" />`,
        `<circle cx="107.2" cy="45.6" r="2.6" fill="${ESPRESSO}" /><circle cx="107.2" cy="45.6" r="1.3" fill="#8A9BA8" />`,
        // Connecting rods
        `<rect x="74.5" y="43.5" width="26.5" height="2" rx="0.8" fill="#B8C2CC" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // --- LEFT: Vintage green passenger coach (x=4..39) ---
        `<rect x="4" y="21.2" width="35.5" height="19.8" rx="1.2" fill="${coach}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<path d="M4 21.8 Q21.5 18 39.5 21.8 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="4.5" y="34.2" width="34.5" height="1.6" fill="${stripe}" />`,
        `<rect x="6.5" y="25.2" width="6.5" height="5.6" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="14.5" y="25.2" width="6.5" height="5.6" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="22.5" y="25.2" width="6.5" height="5.6" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="30.5" y="25.2" width="6.5" height="5.6" rx="0.6" fill="${GLASS_DARK}" />`,
        // Coupler to tender
        `<rect x="39.5" y="37" width="4.5" height="1.8" fill="${ESPRESSO}" />`,
        // --- CENTER: Black coal tender (x=43.5..60.5) ---
        `<path d="M44 26 H60 V40.5 H44 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<path d="M46 26 L48 22.8 H56.5 L58.5 26 Z" fill="#141517" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="44.8" y1="35" x2="59.2" y2="35" stroke="${stripe}" stroke-width="1.3" />`,
        // --- RIGHT: SNCF 141 R Mikado Steam Loco (x=62.5..112.5) ---
        `<rect x="62.5" y="20.5" width="11.5" height="19.8" rx="0.8" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="61.5" y="19.5" width="13.5" height="2" rx="0.6" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<rect x="65" y="23.2" width="6.2" height="5.2" rx="0.6" fill="${GLASS_DARK}" />`,
        // Long cylindrical boiler & raised smokebox
        `<rect x="74" y="23" width="32" height="14.5" rx="2" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="97.5" y="22.8" width="8.5" height="14.8" rx="1.4" fill="#1A1D20" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        // Brass steam dome & sand dome & smokestack
        `<rect x="82.5" y="19.4" width="5.6" height="4" rx="2" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="90.5" y="19.6" width="5" height="3.8" rx="1.8" fill="${accent}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="100" y="16.4" width="3.8" height="6.8" rx="0.6" fill="#181A1D" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="99.2" y="15.8" width="5.4" height="1.5" rx="0.5" fill="${stripe}" />`,
        // Running board, brass stripe, red buffer beam & pilot cowcatcher
        `<rect x="73.5" y="36.2" width="37.5" height="2.4" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="74.5" y1="35.6" x2="105.5" y2="35.6" stroke="${stripe}" stroke-width="1.1" />`,
        `<polygon points="107.2,38.6 113,44.5 106.5,44.5" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="105.8" y="35.8" width="3.2" height="5" rx="0.5" fill="#C41E3A" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<circle cx="106.5" cy="24.2" r="1.5" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.5" />`,
      ].join('');
      break;
    }

    case 'steam_231': {
      // SNCF 231 E Chapelon Pacific (4-6-2) — espresso brown boiler, gold stripe, large smoke deflectors!
      const coach = cleanColor(secondaryColor, '#1E3A5F');
      const stripe = cleanColor(stripeColor, '#D4AF37');
      body = [
        railTrackBase(),
        // Elegant trailing white steam plume
        `<circle cx="100.5" cy="12" r="2.8" fill="#F0EDE6" opacity="0.72" />`,
        `<circle cx="94" cy="8.5" r="3.8" fill="#F5F2EB" opacity="0.55" />`,
        `<circle cx="85.5" cy="6.2" r="4.6" fill="#F9F7F2" opacity="0.34" />`,
        // Coach bogies + tender bogie wheels
        modernBogie(18, 45.2, 3.0, 4.4),
        `<circle cx="47.5" cy="45.2" r="2.7" fill="${ESPRESSO}" /><circle cx="47.5" cy="45.2" r="1.4" fill="#8A9BA8" />`,
        `<circle cx="55.5" cy="45.2" r="2.7" fill="${ESPRESSO}" /><circle cx="55.5" cy="45.2" r="1.4" fill="#8A9BA8" />`,
        // 4-6-2 Pacific wheel layout (3 HUGE tall drivers!)
        `<circle cx="67" cy="45.6" r="2.6" fill="${ESPRESSO}" /><circle cx="67" cy="45.6" r="1.3" fill="#8A9BA8" />`,
        `<circle cx="76.5" cy="43.5" r="4.8" fill="${ESPRESSO}" /><circle cx="76.5" cy="43.5" r="3.0" fill="${stripe}" opacity="0.85" />`,
        `<circle cx="86.5" cy="43.5" r="4.8" fill="${ESPRESSO}" /><circle cx="86.5" cy="43.5" r="3.0" fill="${stripe}" opacity="0.85" />`,
        `<circle cx="96.5" cy="43.5" r="4.8" fill="${ESPRESSO}" /><circle cx="96.5" cy="43.5" r="3.0" fill="${stripe}" opacity="0.85" />`,
        `<circle cx="105.2" cy="45.8" r="2.4" fill="${ESPRESSO}" /><circle cx="105.2" cy="45.8" r="1.1" fill="#8A9BA8" />`,
        `<circle cx="110.2" cy="45.8" r="2.4" fill="${ESPRESSO}" /><circle cx="110.2" cy="45.8" r="1.1" fill="#8A9BA8" />`,
        // Sleek drive rod
        `<rect x="75.5" y="42.8" width="22.5" height="2" rx="0.8" fill="#D8DEE6" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // --- LEFT: Navy & gold express coach (x=4..38.5) ---
        `<rect x="4" y="21" width="34.5" height="20" rx="1.2" fill="${coach}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<path d="M4 21.6 Q21 17.8 38.5 21.6 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="4.5" y="33.4" width="33.5" height="1.8" fill="${stripe}" />`,
        `<rect x="4.5" y="23.6" width="33.5" height="1.1" fill="${PARCHMENT_BRIGHT}" opacity="0.7" />`,
        `<rect x="6.5" y="25.8" width="7" height="5.4" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="15.5" y="25.8" width="7" height="5.4" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="24.5" y="25.8" width="7" height="5.4" rx="0.6" fill="${GLASS_DARK}" />`,
        // Coupler
        `<rect x="38.5" y="37" width="4.5" height="1.8" fill="${ESPRESSO}" />`,
        // --- CENTER: Express coal tender (x=43..59.5) ---
        `<path d="M43 24.5 H59.5 V40.5 H43 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<path d="M45 24.5 L47 21.8 H56 L58 24.5 Z" fill="#181515" />`,
        `<rect x="43.5" y="33.8" width="15.5" height="1.7" fill="${stripe}" />`,
        // --- RIGHT: Chapelon 231 E Pacific Loco (x=61.5..112.5) ---
        `<rect x="61.5" y="20" width="11.5" height="20.2" rx="0.8" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="60.5" y="18.8" width="13.5" height="2" rx="0.6" fill="#231613" />`,
        `<rect x="64" y="22.8" width="6.2" height="5" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="73" y="22.6" width="33.5" height="14.2" rx="2.2" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="81.5" y="18.8" width="8.5" height="4.2" rx="2" fill="${accent}" stroke="${stripe}" stroke-width="0.7" />`,
        `<rect x="98.5" y="16.4" width="4.2" height="6.8" rx="0.6" fill="#211614" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        // Gold boiler bands
        `<line x1="78" y1="22.8" x2="78" y2="36.6" stroke="${stripe}" stroke-width="1.1" />`,
        `<line x1="92" y1="22.8" x2="92" y2="36.6" stroke="${stripe}" stroke-width="1.1" />`,
        // Iconic oversized Chapelon smoke-deflector wing plate!
        `<path d="M97.2 19.6 H107.6 V34.8 H96.5 Z" fill="#2C1B17" stroke="${stripe}" stroke-width="0.9" />`,
        `<line x1="98.5" y1="24" x2="106.4" y2="24" stroke="${stripe}" stroke-width="0.75" opacity="0.6" />`,
        `<rect x="72.5" y="35.6" width="38.5" height="2.4" fill="${SLATE_DARK}" />`,
        `<rect x="106.5" y="35.4" width="3.5" height="4.8" rx="0.5" fill="#C41E3A" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<circle cx="107.6" cy="26.5" r="1.4" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'diesel_bb67400': {
      // SNCF BB 67400 — boxy blue diesel-electric loco with white stripe + Corail coach (no catenary!)
      const coach = cleanColor(secondaryColor, '#CBD5E1');
      const stripe = cleanColor(stripeColor, '#F1F5F9');
      body = [
        railTrackBase(),
        modernBogie(15, 45, 3.2, 4.5),
        modernBogie(39, 45, 3.2, 4.5),
        modernBogie(67, 44.6, 3.8, 5.5),
        modernBogie(100, 44.6, 3.8, 5.5),
        `<rect x="49" y="36.2" width="5.8" height="2" fill="${ESPRESSO}" />`,
        uicBuffer(49.5, 35.6, 'right'),
        uicBuffer(54.2, 35.6, 'left'),
        uicBuffer(113, 35.6, 'right'),
        // Underbody diesel fuel tank
        `<rect x="75.5" y="38.6" width="16" height="5.8" rx="1.2" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        // --- LEFT: Classic Corail Coach (x=4..49.5) ---
        `<rect x="4" y="19.8" width="45.5" height="21" rx="1.4" fill="${coach}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<path d="M4.5 21.6 H49 V19.8 H5.5 Z" fill="${SLATE_MID}" />`,
        `<rect x="6" y="24.2" width="33.5" height="6.8" rx="0.8" fill="${SLATE_DARK}" />`,
        `<rect x="7.5" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="16" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="24.5" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="41.2" y="22.8" width="6.2" height="17" rx="0.7" fill="${accent}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="42.4" y="24.6" width="3.8" height="5.6" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="34.8" width="36.2" height="1.8" fill="${accent}" />`,
        // --- RIGHT: SNCF BB 67400 Diesel-Electric Loco (x=54..113) ---
        `<path d="M58.5 18.6 H108.5 L112.8 25.4 L113.2 38.6 Q113.2 40.4 110.8 40.4 H56.2 Q54 40.4 54 38.6 L54.4 25.4 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Roof radiator fan humps & exhaust port
        `<rect x="68" y="16.2" width="12" height="2.6" rx="0.6" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="85" y="16.2" width="12" height="2.6" rx="0.6" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        // Iconic bold white BB 67400 chevron-ended waist band!
        `<rect x="54.6" y="30.6" width="58" height="3.2" fill="${stripe}" />`,
        `<rect x="54.6" y="36.6" width="58" height="2" fill="${SLATE_DARK}" />`,
        // Ribbed engine cooling side grille
        `<rect x="70.5" y="22.4" width="26" height="6" rx="0.6" fill="#133C51" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<line x1="72" y1="24.4" x2="95" y2="24.4" stroke="#8EB8CC" stroke-width="0.8" />`,
        `<line x1="72" y1="26.4" x2="95" y2="26.4" stroke="#8EB8CC" stroke-width="0.8" />`,
        // Twin wraparound BB 67400 cab windshields
        `<path d="M57.6 21.4 H63.6 V27 H55.6 Z" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<path d="M103.6 21.4 H109.6 L111.6 27 H103.6 Z" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<line x1="105.6" y1="22.2" x2="108.6" y2="26.4" stroke="${GLASS_SHINE}" stroke-width="1.1" opacity="0.65" />`,
        `<circle cx="110.2" cy="34.8" r="1.5" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.5" />`,
        `<circle cx="56.8" cy="34.8" r="1.2" fill="#E63946" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'dmu_x72500': {
      // Alstom X 72500 "X-TER" — 3-car sleek silver diesel-hydraulic DMU with cobalt noses & vermilion stripe (no catenary!)
      const sec = cleanColor(secondaryColor, '#CBD5E1');
      const stripe = cleanColor(stripeColor, '#D62828');
      body = [
        railTrackBase(),
        modernBogie(18, 45.2, 3.2, 4.6),
        modernBogie(40, 45.2, 3.2, 4.6),
        modernBogie(95, 45.2, 3.2, 4.6),
        // Rooftop diesel radiator / exhaust fairing pods
        `<rect x="12" y="16.4" width="22" height="2.4" rx="1" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="49" y="16.4" width="30" height="2.4" rx="1" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<rect x="37" y="19.6" width="5.2" height="21" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Rear car
        `<path d="M5 19.8 Q5 18.6 7.5 18.6 H37.5 V41.2 H5 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Rounded aerodynamic X-TER lead car
        `<path d="M41.8 18.6 H93.5 C103 18.6 110.2 24.4 114.8 33.4 C115.6 35.6 114.8 39.2 111.8 41.2 H41.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Cobalt-blue nose hood & vermilion waist stripe
        `<path d="M95.2 19 C104 20 110.4 25.4 114.5 33.6 C115.2 35.6 114.5 39 111.6 40.8 H94.8 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        `<rect x="5.5" y="33.4" width="31.5" height="2.6" fill="${accent}" />`,
        `<rect x="5.5" y="36" width="31.5" height="1.5" fill="${stripe}" />`,
        `<rect x="42.2" y="33.4" width="52.6" height="2.6" fill="${accent}" />`,
        `<rect x="42.2" y="36" width="69.5" height="1.6" fill="${stripe}" />`,
        // Tinted passenger window strip
        `<rect x="8" y="23" width="26.5" height="7" rx="1.4" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<line x1="21" y1="23.2" x2="21" y2="29.8" stroke="${SLATE_DARK}" stroke-width="1" />`,
        `<rect x="46" y="23" width="28" height="7" rx="1.4" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<line x1="60" y1="23.2" x2="60" y2="29.8" stroke="${SLATE_DARK}" stroke-width="1" />`,
        // Door
        `<rect x="77.5" y="22.4" width="9.2" height="18.2" rx="0.9" fill="${sec}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="79.2" y="23.8" width="5.8" height="6.2" rx="0.5" fill="${GLASS_DARK}" />`,
        // Wraparound X-TER dark windshield on blue nose
        `<path d="M97 22.2 H103 C106.8 23.6 109.8 27 112 31.2 H97 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<path d="M98.5 23.2 H102.5 C105.6 24.4 108.2 27.2 110 30.2 H98.5 Z" fill="${GLASS_DARK}" />`,
        `<line x1="101" y1="24" x2="105.2" y2="29.2" stroke="${GLASS_SHINE}" stroke-width="1.15" opacity="0.68" />`,
        `<circle cx="110.2" cy="34.2" r="1.4" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'electric_bb9200': {
      // SNCF BB 9200 "Jacquemin" — classic forest green electric loco + twin pantographs + brass stripe!
      const coach = cleanColor(secondaryColor, '#CBD5E1');
      const stripe = cleanColor(stripeColor, '#E6B84C');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        // Twin opposing Jacquemin roof pantographs
        singleArmPantograph(68, 17.8, 4.4, -1, false, false),
        singleArmPantograph(98, 17.8, 4.4, 1, true, true),
        modernBogie(15, 45, 3.2, 4.5),
        modernBogie(39, 45, 3.2, 4.5),
        modernBogie(67, 44.6, 3.8, 5.5),
        modernBogie(100, 44.6, 3.8, 5.5),
        `<rect x="49" y="36.2" width="5.8" height="2" fill="${ESPRESSO}" />`,
        uicBuffer(49.5, 35.6, 'right'),
        uicBuffer(54.2, 35.6, 'left'),
        uicBuffer(113, 35.6, 'right'),
        // --- LEFT: Classic Express Coach (x=4..49.5) ---
        `<rect x="4" y="19.8" width="45.5" height="21" rx="1.4" fill="${coach}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<path d="M4.5 21.6 H49 V19.8 H5.5 Z" fill="${accent}" />`,
        `<rect x="6" y="24.2" width="33.5" height="6.8" rx="0.8" fill="${SLATE_DARK}" />`,
        `<rect x="7.5" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="16" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="24.5" y="25.2" width="7" height="4.8" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="41.2" y="22.8" width="6.2" height="17" rx="0.7" fill="${accent}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        `<rect x="42.4" y="24.6" width="3.8" height="5.6" rx="0.5" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="34.8" width="36.2" height="1.8" fill="${stripe}" />`,
        // --- RIGHT: BB 9200 Jacquemin Green Electric Loco (x=54..113) ---
        `<path d="M58.8 18.2 H108.2 L112.8 25.2 L113.2 38.6 Q113.2 40.4 110.8 40.4 H56.2 Q54 40.4 54 38.6 L54.4 25.2 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<rect x="71" y="16.2" width="24" height="2.2" rx="0.5" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        // Classic Paul Arzens / Jacquemin brass moustache trim stripe
        `<rect x="54.6" y="31.2" width="58" height="2.2" fill="${stripe}" />`,
        `<rect x="54.6" y="36.8" width="58" height="2" fill="#122B1E" />`,
        // Classic side porthole / louver row
        `<rect x="72" y="23.2" width="6" height="4.6" rx="2.2" fill="${GLASS_DARK}" stroke="${stripe}" stroke-width="0.65" />`,
        `<rect x="80.5" y="23.2" width="6" height="4.6" rx="2.2" fill="${GLASS_DARK}" stroke="${stripe}" stroke-width="0.65" />`,
        `<rect x="89" y="23.2" width="6" height="4.6" rx="2.2" fill="${GLASS_DARK}" stroke="${stripe}" stroke-width="0.65" />`,
        // Curved panoramic Jacquemin cab windows
        `<path d="M57.8 21 H64.2 V26.8 H55.6 Z" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<path d="M103 21 H109.4 L111.6 26.8 H103 Z" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.85" />`,
        `<line x1="105" y1="21.8" x2="108.5" y2="26.2" stroke="${GLASS_SHINE}" stroke-width="1.1" opacity="0.65" />`,
        `<circle cx="110" cy="34.8" r="1.5" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.5" />`,
        `<circle cx="57" cy="34.8" r="1.2" fill="#E63946" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'tgv_sud_est': {
      // Original 1981 TGV Sud-Est — unmistakable bright orange livery with slate-blue window band!
      const sec = cleanColor(secondaryColor, '#DFE4EA');
      const stripe = cleanColor(stripeColor, '#2B2D42');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(60, 17.8, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64, 45.2, 3.1, 4.4),
        shroudedWheelPair(94, 45.2, 3.1, 4.4),
        `<path d="M51 18.8 L54.5 16 H67 L70.5 18.8 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // --- LEFT: 1981 Single-Deck Orange/White Coach ---
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="2.4" fill="${SLATE_DARK}" />`,
        `<rect x="4.5" y="23.2" width="40" height="8" fill="${stripe}" />`,
        `<rect x="6.5" y="24.6" width="8.5" height="5.2" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17" y="24.6" width="8.5" height="5.2" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="27.5" y="24.6" width="8.5" height="5.2" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="31.2" width="40" height="2.2" fill="${sec}" />`,
        `<line x1="4.5" y1="39.4" x2="44.5" y2="39.4" stroke="${stripe}" stroke-width="2" />`,
        // --- RIGHT: Iconic Orange TGV Sud-Est Power Car ---
        `<path d="M49 18.8 H89.5 L114.6 34.4 C116.4 35.6 116.5 38.6 114.2 40.6 C112.4 41.8 109.2 42 105.5 42 H49 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 31.2 H94 L114.8 36.8 L113.8 39.2 H49.5 Z" fill="${stripe}" />`,
        `<path d="M49.5 30 H90.8 L112.5 35.4" fill="none" stroke="${sec}" stroke-width="1.4" />`,
        `<path d="M62 22.8 H81 L78 27.6 H59 Z" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<path d="M65 22.8 L62 27.6 M68.5 22.8 L65.5 27.6 M72 22.8 L69 27.6 M75.5 22.8 L72.5 27.6" stroke="${sec}" stroke-width="0.85" />`,
        `<path d="M89.2 20.6 L101.6 28.4 H90.4 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="92.2" y1="22.8" x2="97.8" y2="27.2" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.72" />`,
        `<rect x="83.6" y="21.4" width="4.4" height="5.4" rx="0.6" fill="${GLASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<circle cx="109.2" cy="34.2" r="1.45" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'amtrak_acela': {
      // Amtrak original Acela Express — brushed stainless steel, navy cab mask, red shoulders, cyan window band
      const sec = cleanColor(secondaryColor, '#DCE4EC');
      const stripe = cleanColor(stripeColor, '#D62828');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(61, 17.6, 4.4, 1, true, false),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(65, 45.2, 3.1, 4.4),
        shroudedWheelPair(95, 45.2, 3.1, 4.4),
        `<path d="M51 18.6 L55 15.8 H69 L72 18.6 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="44.2" y="19.6" width="5" height="21.6" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Left stainless coach
        `<path d="M4 20.6 Q4 18.6 6.8 18.6 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.6" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="23.4" width="40" height="6.8" fill="#18364A" />`,
        `<rect x="6.5" y="24.6" width="9.5" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="18" y="24.6" width="9.5" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="29.5" y="24.6" width="9.5" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="31.2" width="40" height="1.9" fill="${accent}" />`,
        `<rect x="4.5" y="33.1" width="40" height="1.2" fill="${stripe}" />`,
        `<rect x="4.5" y="39.5" width="40" height="2.1" fill="#465A69" />`,
        // Right Acela tapered power car
        `<path d="M49 18.6 H87.5 C98 18.8 109.5 27.6 115 35.4 C116.5 37.6 115.6 41.2 112.2 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49 18.6 H87.5 L98 25.5 H49 Z" fill="${accent}" opacity="0.88" />`,
        `<path d="M49.5 31.2 H102 L113.4 37.6 L112.5 39.4 H49.5 Z" fill="${stripe}" />`,
        `<path d="M49.5 33.4 H96 L109.8 39.4 H49.5 Z" fill="${accent}" />`,
        `<path d="M56 21.8 H74 L72 27.2 H54 Z" fill="#1E2B38" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<path d="M87.6 20.5 L103 29.8 L90.8 30.2 Z" fill="#15222E" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="91.2" y1="22.8" x2="98.6" y2="27.8" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="110.2" cy="35.8" r="1.4" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'tgv_001': {
      // 1972 TGV 001 Gas Turbine Prototype — NO catenary, NO pantograph! Twin turbine exhaust roof cowls + bold orange wedge nose
      const sec = cleanColor(secondaryColor, '#E7E9ED');
      const stripe = cleanColor(stripeColor, '#2A3342');
      body = [
        railTrackBase(),
        // Warm turbine exhaust heat haze (no overhead wire!)
        `<path d="M60 15.2 Q64 11.4 58 9.2 M67 14.8 Q71 11 65 8.4 M74 15.2 Q79 11.8 73 9.4" fill="none" stroke="#D9A35B" stroke-width="1.15" stroke-linecap="round" opacity="0.48" />`,
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64, 45.2, 3.1, 4.4),
        shroudedWheelPair(94, 45.2, 3.1, 4.4),
        // Twin gas turbine exhaust cowls (signature TGV 001 roof)
        `<rect x="55" y="15.8" width="11" height="3.2" rx="1.2" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="68" y="15.8" width="11" height="3.2" rx="1.2" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<line x1="57" y1="16.8" x2="64" y2="16.8" stroke="#E06D22" stroke-width="1" />`,
        `<line x1="70" y1="16.8" x2="77" y2="16.8" stroke="#E06D22" stroke-width="1" />`,
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Left coach — orange roof/lower with crisp white/slate experimental band
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="21.8" width="40" height="8.6" fill="${sec}" />`,
        `<rect x="4.5" y="23.4" width="40" height="5.8" fill="${stripe}" />`,
        `<rect x="6.5" y="24.4" width="8.5" height="3.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="17" y="24.4" width="8.5" height="3.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="27.5" y="24.4" width="8.5" height="3.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<line x1="4.5" y1="39.2" x2="44.5" y2="39.2" stroke="${stripe}" stroke-width="2.1" />`,
        // Right iconic blunt-wedge gas-turbine power car
        `<path d="M49 18.8 H87 L115.2 33.4 C116.8 34.4 116.8 38.4 114.6 40.8 C113 41.8 109.5 42 105.5 42 H49 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 29.8 H94 L114.5 36.2 L113.6 38.4 H49.5 Z" fill="${sec}" />`,
        `<path d="M49.5 32.4 H93 L114.2 37.8 L113.4 39.8 H49.5 Z" fill="${stripe}" />`,
        // Large side turbine intake louvers
        `<rect x="56" y="22.4" width="23" height="5.6" rx="0.8" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="60" y1="22.4" x2="58" y2="28" stroke="${sec}" stroke-width="0.85" />`,
        `<line x1="64" y1="22.4" x2="62" y2="28" stroke="${sec}" stroke-width="0.85" />`,
        `<line x1="68" y1="22.4" x2="66" y2="28" stroke="${sec}" stroke-width="0.85" />`,
        `<line x1="72" y1="22.4" x2="70" y2="28" stroke="${sec}" stroke-width="0.85" />`,
        `<line x1="76" y1="22.4" x2="74" y2="28" stroke="${sec}" stroke-width="0.85" />`,
        `<path d="M87.5 20.6 L101 27.6 H89 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="90.5" y1="22.4" x2="96.5" y2="26.4" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="109.8" cy="34.2" r="1.5" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'thalys_pba':
    case 'thalys_pbka': {
      // Thalys PBA & PBKA — unmistakable deep burgundy/crimson upper body over silver lower flank
      const isPbka = silhouette === 'thalys_pbka';
      const sec = cleanColor(secondaryColor, '#CBD2D9');
      const stripe = cleanColor(stripeColor, '#4A1220');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(60, 17.6, 4.4, 1, true, true),
        isPbka ? singleArmPantograph(74, 17.6, 4.4, -1, false, false) : '',
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64, 45.2, 3.1, 4.4),
        shroudedWheelPair(94, 45.2, 3.1, 4.4),
        `<path d="M51 18.8 L54.5 16 H68 L71 18.8 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Left coach — burgundy upper with silver skirt
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="12.6" fill="${accent}" />`,
        `<rect x="4.5" y="23.2" width="40" height="6.8" fill="${stripe}" />`,
        `<rect x="6.5" y="24.2" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="24.2" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="24.2" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<line x1="4.5" y1="31.5" x2="44.5" y2="31.5" stroke="#E5E9EE" stroke-width="1.3" />`,
        `<line x1="4.5" y1="39.5" x2="44.5" y2="39.5" stroke="${accent}" stroke-width="2" />`,
        // Right power car (PBA angular vs PBKA swooping curved Duplex-style nose)
        isPbka
          ? `<path d="M49 18.8 H88.5 C99 18.8 110.2 28.4 115.6 35.8 C117 37.8 116 41.2 112.4 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`
          : `<path d="M49 18.8 H89.2 L114.6 34.4 C116.4 35.6 116.5 38.6 114.2 40.6 C112.4 41.8 109.2 42 105.5 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        isPbka
          ? `<path d="M49 18.8 H88.5 C97 18.8 106 25.8 112 32.8 H49 Z" fill="${accent}" />`
          : `<path d="M49 18.8 H89.2 L106 30.8 H49 Z" fill="${accent}" />`,
        `<path d="M49.5 31.2 H102 L113.8 36.8 L113 38.6 H49.5 Z" fill="${stripe}" />`,
        `<line x1="49.5" y1="30.6" x2="108" y2="34.2" stroke="#E5E9EE" stroke-width="1.25" />`,
        isPbka
          ? `<rect x="57" y="21.8" width="24" height="5" rx="1" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.65" />`
          : `<path d="M62 22.8 H81 L78 27.2 H59 Z" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<path d="M89.2 20.6 L102 28.8 H90.6 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="92.2" y1="22.8" x2="98" y2="27.2" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="109.8" cy="34.8" r="1.45" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'tgv_pos': {
      // TGV POS — metallic silver/blue-slate Duplex-era power car + single-deck silver coach, roof louvers
      const sec = cleanColor(secondaryColor, '#DCE3EA');
      const stripe = cleanColor(stripeColor, '#1D4ED8');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(61, 17.6, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64, 45.2, 3.1, 4.4),
        shroudedWheelPair(94, 45.2, 3.1, 4.4),
        `<path d="M51 18.8 L54.5 15.8 H69 L72 18.8 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="2.6" fill="${accent}" />`,
        `<rect x="4.5" y="23.4" width="40" height="7" fill="${SLATE_DARK}" />`,
        `<rect x="6.5" y="24.6" width="9" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="24.6" width="9" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="24.6" width="9" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="34.2" width="40" height="2.2" fill="${stripe}" />`,
        `<rect x="4.5" y="39.2" width="40" height="2.4" fill="${accent}" />`,
        `<path d="M49 18.8 H88.5 C99 19 110.2 28.2 115.6 35.8 C117 37.8 116 41.2 112.4 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 34 H107 L113.5 38.6 H49.5 Z" fill="${stripe}" />`,
        `<path d="M49.5 39 H114 L112.6 41.6 H49.5 Z" fill="${accent}" />`,
        // Distinct POS quad-system transformer louver array
        `<rect x="55" y="21.6" width="26" height="6.2" rx="1" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<line x1="59" y1="21.6" x2="59" y2="27.8" stroke="${sec}" stroke-width="0.8" />`,
        `<line x1="63" y1="21.6" x2="63" y2="27.8" stroke="${sec}" stroke-width="0.8" />`,
        `<line x1="67" y1="21.6" x2="67" y2="27.8" stroke="${sec}" stroke-width="0.8" />`,
        `<line x1="71" y1="21.6" x2="71" y2="27.8" stroke="${sec}" stroke-width="0.8" />`,
        `<line x1="75" y1="21.6" x2="75" y2="27.8" stroke="${sec}" stroke-width="0.8" />`,
        `<path d="M88.8 20.6 L102 29.2 H90.4 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="91.8" y1="22.8" x2="97.8" y2="27.4" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="109.8" cy="34.8" r="1.45" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'tgv_dasye':
    case 'al_boraq':
    case 'tgv_2n2': {
      // Double-deck Duplex family: Dasye (silver/blue-magenta), Al Boraq (white/crimson+green), 2N2 Océane (pearl/carmine)
      const isBoraq = silhouette === 'al_boraq';
      const is2n2 = silhouette === 'tgv_2n2';
      const sec = cleanColor(secondaryColor, isBoraq ? '#F7F8FA' : '#DCE3EA');
      const stripe = cleanColor(stripeColor, isBoraq ? '#15803D' : is2n2 ? '#BE123C' : '#9333EA');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(61, 17.4, 4.4, 1, true, true),
        shroudedWheelPair(15.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.2, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(95, 45.2, 3.1, 4.4),
        `<path d="M51 18.6 L54.5 15.8 H69 L72 18.6 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="44.2" y="18.2" width="5.2" height="23" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Left double-deck coach (taller roof at y=16)
        `<path d="M4 18 Q4 15.6 7 15.6 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="15.6" width="40" height="2.4" fill="${accent}" />`,
        // Upper deck windows
        `<rect x="6.5" y="19.6" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="19.6" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="19.6" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        // Mid-deck livery band
        `<rect x="4.5" y="26.4" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="28.8" width="40" height="1.4" fill="${stripe}" />`,
        // Lower deck windows
        `<rect x="6.5" y="32" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="32" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="32" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="39.2" width="40" height="2.4" fill="${isBoraq ? accent : SLATE_DARK}" />`,
        // Right streamlined Duplex power car
        `<path d="M49 18 H88 C99 18.2 110.5 28 115.8 35.6 C117.1 37.8 116 41.2 112.4 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 26.8 H99 L111.5 34.4 H49.5 Z" fill="${accent}" />`,
        `<path d="M49.5 29.4 H103 L113.2 36.2 H49.5 Z" fill="${stripe}" />`,
        `<rect x="57" y="20.6" width="22" height="4.8" rx="0.8" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        `<path d="M88.5 19.8 L102 28.8 H90.2 Z" fill="#14202C" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="91.5" y1="22.2" x2="97.8" y2="27" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="110.2" cy="34.8" r="1.45" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
        isBoraq ? `<path d="M78 30 L85 35 L78 40 L82 40 L89 35 L82 30 Z" fill="${stripe}" />` : '',
      ].join('');
      break;
    }

    case 'eurostar_e300': {
      // Eurostar e300 (Class 373) — iconic bright canary-yellow nose cone + navy/white body + dark roof vents
      const sec = cleanColor(secondaryColor, '#F4F6F9');
      const stripe = cleanColor(stripeColor, '#1D3557');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(61, 17.6, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<path d="M51 18.8 L54.5 16 H68 L71 18.8 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Left coach — crisp white with navy window stripe and yellow cantrail
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="2.4" fill="${stripe}" />`,
        `<rect x="4.5" y="23.2" width="40" height="7.4" fill="${stripe}" />`,
        `<rect x="6.5" y="24.4" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="24.4" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="24.4" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="31.2" width="40" height="2.2" fill="${accent}" />`,
        `<rect x="4.5" y="39.2" width="40" height="2.4" fill="${SLATE_DARK}" />`,
        // Right e300 power car — sharp canary yellow nose wrap!
        `<path d="M49 18.8 H89 L114.6 34.4 C116.4 35.6 116.5 38.6 114.2 40.6 C112.4 41.8 109.2 42 105.5 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 18.8 H89 L99 25 H49.5 Z" fill="${stripe}" />`,
        // Iconic canary-yellow Eurostar nose front
        `<path d="M87 18.8 H89 L114.6 34.4 C116.4 35.6 116.5 38.6 114.2 40.6 C112.4 41.8 109.2 42 105.5 42 H81 L83 31 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="0.9" stroke-linejoin="round" />`,
        `<rect x="55" y="22.4" width="22" height="5.2" rx="0.6" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<path d="M49.5 31.2 H84 L82.8 34 H49.5 Z" fill="${accent}" />`,
        `<path d="M49.5 38.6 H82 V41.6 H49.5 Z" fill="${SLATE_DARK}" />`,
        `<path d="M88.8 20.8 L101.8 28.8 H90.2 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="91.8" y1="22.8" x2="97.8" y2="27.2" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="109.8" cy="34.6" r="1.5" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'ktx_i': {
      // Korea KTX-I — metallic silver body with sweeping cobalt/navy blue & sky-blue curved shoulder stripes
      const sec = cleanColor(secondaryColor, '#E2E8F0');
      const stripe = cleanColor(stripeColor, '#38BDF8');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(61, 17.6, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<path d="M51 18.8 L54.5 16 H68 L71 18.8 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Left coach — silver with bold navy upper/mid band & sky-blue swoosh
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="23.2" width="40" height="7" fill="${accent}" />`,
        `<rect x="6.5" y="24.4" width="9" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="24.4" width="9" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="24.4" width="9" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="30.2" width="40" height="2" fill="${stripe}" />`,
        `<rect x="4.5" y="39.2" width="40" height="2.4" fill="${accent}" />`,
        // Right long streamlined KTX-I power car
        `<path d="M49 18.8 H87.5 C98 18.8 110.2 27.8 115.8 35.6 C117.1 37.8 116 41.2 112.4 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 18.8 H87.5 C96 18.8 104 24.4 109.2 29.8 H49.5 Z" fill="${accent}" opacity="0.9" />`,
        `<path d="M49.5 30.2 H102.5 L113 35.8 L112.2 37.8 H49.5 Z" fill="${stripe}" />`,
        `<path d="M49.5 38.4 H114.2 L112.6 41.6 H49.5 Z" fill="${accent}" />`,
        `<rect x="57" y="22.4" width="22" height="5" rx="0.8" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<path d="M88.5 20.6 L102 29.2 H90.2 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="91.5" y1="22.6" x2="97.8" y2="27.2" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="110" cy="34.6" r="1.45" fill="${MAGLEV_CORE}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'tgv_v150': {
      // TGV V150 574.8 km/h World Record Set — dramatic black/chrome obsidian body, dazzling GOLD lightning band & 31 kV spark pantograph
      const sec = cleanColor(secondaryColor, '#CBD5E1');
      const stripe = cleanColor(stripeColor, '#F59E0B');
      body = [
        // 31 kV golden-charged catenary glow
        `<line x1="3" y1="4.4" x2="117" y2="4.4" stroke="#FBBF24" stroke-width="1.5" opacity="0.55" />`,
        catenaryWire(4.4),
        railTrackBase(),
        // Active sparkling high-speed pantograph
        singleArmPantograph(61, 17.4, 4.4, 1, true, true),
        `<circle cx="61.5" cy="4.4" r="3.6" fill="#FDE047" opacity="0.45" />`,
        `<circle cx="61.5" cy="4.4" r="1.6" fill="#FFFFFF" />`,
        shroudedWheelPair(15.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.2, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(95, 45.2, 3.1, 4.4),
        `<path d="M51 18.6 L54.5 15.6 H69 L72 18.6 Z" fill="${SLATE_DARK}" stroke="${stripe}" stroke-width="0.7" />`,
        `<rect x="44.2" y="18.2" width="5.2" height="23" fill="#0B0F17" stroke="${stripe}" stroke-width="0.5" />`,
        // Left record Duplex coach — brushed chrome/black with gleaming gold belt & speed lines
        `<path d="M4 18 Q4 15.6 7 15.6 H45 V42 H4 Z" fill="${accent}" stroke="${stripe}" stroke-width="1.15" />`,
        `<rect x="4.5" y="15.6" width="40" height="2.4" fill="${sec}" opacity="0.45" />`,
        `<rect x="6.5" y="19.6" width="9" height="4.8" rx="0.7" fill="#0F172A" stroke="${sec}" stroke-width="0.45" />`,
        `<rect x="17.5" y="19.6" width="9" height="4.8" rx="0.7" fill="#0F172A" stroke="${sec}" stroke-width="0.45" />`,
        `<rect x="28.5" y="19.6" width="9" height="4.8" rx="0.7" fill="#0F172A" stroke="${sec}" stroke-width="0.45" />`,
        `<rect x="4.5" y="26.4" width="40" height="2.6" fill="${stripe}" />`,
        `<rect x="4.5" y="29" width="40" height="1.1" fill="${sec}" />`,
        `<rect x="6.5" y="32" width="9" height="4.4" rx="0.7" fill="#0F172A" stroke="${sec}" stroke-width="0.45" />`,
        `<rect x="17.5" y="32" width="9" height="4.4" rx="0.7" fill="#0F172A" stroke="${sec}" stroke-width="0.45" />`,
        `<rect x="28.5" y="32" width="9" height="4.4" rx="0.7" fill="#0F172A" stroke="${sec}" stroke-width="0.45" />`,
        `<rect x="4.5" y="39.4" width="40" height="1.8" fill="${stripe}" />`,
        // Right V150 record power car
        `<path d="M49 18 H88.5 C99.5 18.2 110.8 27.8 116 35.6 C117.2 37.8 116 41.2 112.4 42 H49 Z" fill="${accent}" stroke="${stripe}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Sweeping chrome + gold lightning streak
        `<path d="M49.5 26.8 H99 L114.2 35.8 L112.8 38.2 H49.5 Z" fill="${stripe}" />`,
        `<path d="M49.5 25.4 H96.5 L112.6 34.4" fill="none" stroke="${sec}" stroke-width="1.4" />`,
        `<path d="M49.5 39.2 H114 L112.4 41.4 H49.5 Z" fill="${stripe}" opacity="0.88" />`,
        // "V150" accent plate
        `<rect x="54" y="20.4" width="23" height="4.8" rx="0.8" fill="#0F172A" stroke="${stripe}" stroke-width="0.7" />`,
        `<line x1="57" y1="22.8" x2="74" y2="22.8" stroke="${sec}" stroke-width="1.2" stroke-dasharray="3 2" />`,
        `<path d="M88.8 19.8 L102.4 28.8 H90.4 Z" fill="#0B1521" stroke="${stripe}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="92" y1="22.2" x2="98.4" y2="27" stroke="${MAGLEV_CORE}" stroke-width="1.2" stroke-linecap="round" opacity="0.85" />`,
        `<circle cx="110.4" cy="34.8" r="1.75" fill="#FDE047" stroke="#FFFFFF" stroke-width="0.6" />`,
      ].join('');
      break;
    }

    case 'renfe_101':
    case 'renfe_100': {
      // Renfe Class 101 (Euromed navy/magenta) & Class 100 (AVE S-100 violet/slate) — TGV Atlantique-derived 10-car sets
      const is100 = silhouette === 'renfe_100';
      const sec = cleanColor(secondaryColor, '#F8FAFC');
      const stripe = cleanColor(stripeColor, is100 ? '#1E293B' : '#9D174D');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(61, 17.6, 4.4, 1, true, is100),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<path d="M51 18.8 L54.5 16 H68 L71 18.8 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="0.75" />`,
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="23.2" width="40" height="6.8" fill="${SLATE_DARK}" />`,
        `<rect x="6.5" y="24.4" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="24.4" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="24.4" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="31.2" width="40" height="2.5" fill="${accent}" />`,
        `<rect x="4.5" y="33.7" width="40" height="1.5" fill="${stripe}" />`,
        `<rect x="4.5" y="39.2" width="40" height="2.4" fill="${is100 ? stripe : accent}" />`,
        // Right Atlantique-profile power car
        `<path d="M49 18.8 H88.5 C99 19 110.2 28.2 115.6 35.8 C117 37.8 116 41.2 112.4 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 31 H102 L113.8 36.6 L113 38.6 H49.5 Z" fill="${accent}" />`,
        `<path d="M49.5 33.8 H108 L113.4 38 H49.5 Z" fill="${stripe}" />`,
        `<rect x="57" y="22.4" width="21" height="5" rx="0.8" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<path d="M88.8 20.6 L102 29.2 H90.4 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="91.8" y1="22.8" x2="97.8" y2="27.4" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="109.8" cy="34.8" r="1.45" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'agv_575': {
      // Alstom AGV 575 (.italo ETR 575) — dark amaranth-red body with gleaming gold trim and .italo lettering
      const roof = cleanColor(secondaryColor, '#520812');
      const stripe = cleanColor(stripeColor, '#F5C542');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(32, 17.6, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<rect x="44.2" y="19.4" width="5.2" height="21.6" fill="#2A050A" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Left articulated coach — dark red with deep maroon roof & gold twin trim
        `<path d="M4 20.6 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="2.4" fill="${roof}" />`,
        `<rect x="4.5" y="23" width="40" height="6.8" fill="#1C1014" />`,
        `<rect x="6.5" y="24.2" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="24.2" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="24.2" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="30.6" width="40" height="1.2" fill="${stripe}" />`,
        `<text x="12.5" y="39.2" font-family="system-ui, sans-serif" font-size="7.2" font-weight="800" font-style="italic" fill="${stripe}" letter-spacing="0.2">.italo</text>`,
        `<rect x="4.5" y="40.3" width="40" height="1.1" fill="${stripe}" opacity="0.88" />`,
        // Right sculpted AGV cab car — dark red with gold lettering & sweeping gold flank accent
        `<path d="M49 18.8 H85 C97.5 18.8 110 27.6 116 36 C117.2 37.8 116 41.2 112.4 42 H49 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 19.2 H84.5 L88 21.4 H49.5 Z" fill="${roof}" />`,
        `<rect x="52" y="23" width="22" height="6.8" fill="#1C1014" />`,
        `<rect x="54.5" y="24.2" width="8" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="64.5" y="24.2" width="8" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<path d="M49.5 30.6 H100.5 L113.8 36.2 L113.2 37.4 L100 32.0 H49.5 Z" fill="${stripe}" opacity="0.96" />`,
        `<path d="M49.5 32.6 H99 L112.4 38.2" fill="none" stroke="${stripe}" stroke-width="0.9" opacity="0.82" />`,
        `<text x="53.5" y="39.2" font-family="system-ui, sans-serif" font-size="6.4" font-weight="800" font-style="italic" fill="${stripe}" letter-spacing="0.2">.italo</text>`,
        `<path d="M49.5 40.3 H111.6" fill="none" stroke="${stripe}" stroke-width="1.0" opacity="0.88" />`,
        `<path d="M84.5 20.6 L102 29.6 L87.5 29.8 Z" fill="#15222E" stroke="${stripe}" stroke-width="0.65" stroke-linejoin="round" />`,
        `<line x1="88.5" y1="22.8" x2="97.2" y2="27.8" stroke="#FDE68A" stroke-width="1.15" stroke-linecap="round" opacity="0.82" />`,
        `<circle cx="110.2" cy="35" r="1.45" fill="#FEF08A" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'talgo_350': {
      // Talgo 350 ("Pato" — Spanish for duck!) — iconic protruding flat duck-bill nose + low articulated trailers
      const sec = cleanColor(secondaryColor, '#F8FAFC');
      const stripe = cleanColor(stripeColor, '#94A3B8');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(61, 17.6, 4.4, 1, true, true),
        shroudedWheelPair(23, 45.4, 2.8, 0),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(92.5, 45.2, 3.1, 4.4),
        // Left LOW-slung Talgo VII trailer (noticeably lower roof than the power car!)
        `<path d="M4 24.4 Q4 22.8 6.8 22.8 H45 V42.4 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="4.5" y="26.4" width="40" height="6.2" fill="${SLATE_DARK}" />`,
        `<rect x="6.5" y="27.4" width="9" height="4.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="27.4" width="9" height="4.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="27.4" width="9" height="4.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="34.2" width="40" height="2.6" fill="${accent}" />`,
        `<rect x="4.5" y="39.4" width="40" height="2.4" fill="${stripe}" />`,
        `<rect x="44.2" y="22.8" width="5" height="19.2" fill="${ESPRESSO_DEEP}" />`,
        // Right iconic "Pato" duck-bill power car
        `<path d="M49 18.4 H84 C93 18.6 97.5 29.2 104 32.8 L116.6 36.8 C118.4 37.6 118.2 40.8 115 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 34 H107 L116.8 38 L115.6 39.8 H49.5 Z" fill="${accent}" />`,
        `<path d="M49.5 39.6 H115.2 L113.8 41.8 H49.5 Z" fill="${stripe}" />`,
        `<rect x="55" y="22" width="22" height="5.2" rx="0.8" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        // Duck-bill windshield pod
        `<path d="M84.2 20.4 C90 22 95 27.6 98.2 31 H86.5 Z" fill="#172430" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="87.2" y1="22.6" x2="93.8" y2="28.6" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.72" />`,
        `<circle cx="111.2" cy="36.2" r="1.4" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'velaro_e':
    case 'velaro_novo': {
      // Siemens Velaro E (AVE S-103 purple/red) & Velaro Novo (sleek eco silver/cyan/emerald 360 km/h)
      const isNovo = silhouette === 'velaro_novo';
      const sec = cleanColor(secondaryColor, '#FFFFFF');
      const stripe = cleanColor(stripeColor, isNovo ? '#10B981' : '#DC2626');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(33, isNovo ? 18.2 : 17.6, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<rect x="44.2" y="19.6" width="5.2" height="21.4" fill="${ESPRESSO_DEEP}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Left sleek aero coach
        `<path d="M4 ${isNovo ? 21.2 : 20.6} Q4 ${isNovo ? 19.2 : 18.6} 6.8 ${isNovo ? 19.2 : 18.6} H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="${isNovo ? 23.8 : 23.2}" width="40" height="6.4" fill="${SLATE_DARK}" />`,
        `<rect x="6.5" y="${isNovo ? 24.8 : 24.2}" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="${isNovo ? 24.8 : 24.2}" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="${isNovo ? 24.8 : 24.2}" width="9" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="31.2" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="33.6" width="40" height="1.4" fill="${stripe}" />`,
        // Right rounded Velaro nose (Velaro Novo longer + lower profile)
        `<path d="M49 ${isNovo ? 19.2 : 18.6} H${isNovo ? 80 : 84} C${isNovo ? 95 : 97} ${isNovo ? 19.4 : 18.8} 109.8 27.6 116 35.8 C117.4 37.8 116.2 41.2 112.4 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        isNovo
          ? `<rect x="52" y="18.2" width="22" height="2.2" rx="1" fill="${accent}" stroke="${ESPRESSO}" stroke-width="0.45" />`
          : '',
        `<rect x="52" y="${isNovo ? 23.8 : 23.2}" width="21" height="6.4" fill="${SLATE_DARK}" />`,
        `<rect x="54" y="${isNovo ? 24.8 : 24.2}" width="7.5" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="63.5" y="${isNovo ? 24.8 : 24.2}" width="7.5" height="4.4" rx="0.7" fill="${GLASS_DARK}" />`,
        `<path d="M49.5 31.2 H102 L113.8 36.4 H49.5 Z" fill="${accent}" />`,
        `<path d="M49.5 33.6 H105.5 L114.6 38 H49.5 Z" fill="${stripe}" />`,
        `<path d="M${isNovo ? 80.5 : 84} 20.6 C92 21.8 98.5 26.8 103.5 30.8 H${isNovo ? 84.5 : 87.5} Z" fill="#132230" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="${isNovo ? 85 : 88}" y1="22.8" x2="97.5" y2="28.6" stroke="${isNovo ? '#A7F3D0' : GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.82" />`,
        `<circle cx="110.2" cy="35.2" r="1.45" fill="${isNovo ? '#A7F3D0' : PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'talgo_avril': {
      // Talgo Avril (Renfe Class 106) — wide-body extra-roomy white trailers + sleek modern visor nose
      const sec = cleanColor(secondaryColor, '#F8FAFC');
      const stripe = cleanColor(stripeColor, '#0284C7');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(61, 17.6, 4.4, 1, true, true),
        shroudedWheelPair(23, 45.4, 2.8, 0),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<rect x="44.2" y="19.6" width="5" height="22.2" fill="${ESPRESSO_DEEP}" />`,
        // Wide low-floor Avril coach
        `<path d="M4 21 Q4 19.2 6.8 19.2 H45 V42.4 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="19.2" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="23.6" width="40" height="6.8" fill="#0F172A" />`,
        `<rect x="6.5" y="24.6" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="24.6" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="24.6" width="9" height="4.8" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="34" width="40" height="2.6" fill="${accent}" />`,
        `<rect x="4.5" y="36.6" width="40" height="1.6" fill="${stripe}" />`,
        // Right sharp modern Avril power car
        `<path d="M49 19.2 H86 C98 19.4 109.2 26.8 115.8 35.6 C117.2 37.6 116 41.2 112.4 42 H49 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 19.2 H86 L97 24.8 H49.5 Z" fill="${accent}" opacity="0.92" />`,
        `<path d="M49.5 34 H106 L113.8 37.8 H49.5 Z" fill="${accent}" />`,
        `<path d="M49.5 36.6 H110 L114.2 39.6 H49.5 Z" fill="${stripe}" />`,
        `<rect x="55" y="22.8" width="23" height="5.4" rx="0.8" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.65" />`,
        `<path d="M86 21 L104 30.8 H88.5 Z" fill="#0E1726" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="89.5" y1="23.2" x2="99.2" y2="29" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.78" />`,
        `<circle cx="110.2" cy="34.8" r="1.45" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'transrapid_smt': {
      // Transrapid Shanghai Maglev (SMT) — NO wheels, NO catenary, NO pantograph! Wrap-around monorail hover skirt over purple/white guideway!
      const sec = cleanColor(secondaryColor, '#F8FAFC');
      const stripe = cleanColor(stripeColor, '#2563EB');
      body = [
        // Elevated purple + gleaming white maglev guideway beam
        `<rect x="2" y="45.2" width="116" height="5.2" rx="1.6" fill="#5B21B6" stroke="#2E1065" stroke-width="0.9" />`,
        `<rect x="3" y="47" width="114" height="1.6" fill="#FFFFFF" opacity="0.95" />`,
        // Magnetic hover glow cushion beneath the wrap-around skirt
        `<rect x="6" y="41.4" width="106" height="3.2" rx="1.2" fill="#A855F7" opacity="0.42" />`,
        `<line x1="8" y1="43" x2="110" y2="43" stroke="#E9D5FF" stroke-width="1.2" stroke-dasharray="6 4" opacity="0.9" />`,
        // Left wide articulated maglev section
        `<path d="M4 21.8 Q4 19.6 7 19.6 H45 V42.2 H4 Z" fill="${sec}" stroke="${accent}" stroke-width="1.15" />`,
        `<rect x="4.5" y="19.6" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="24.2" width="40" height="5.8" fill="#1E293B" />`,
        `<rect x="6.5" y="25.2" width="9" height="3.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="25.2" width="9" height="3.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="25.2" width="9" height="3.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="31.2" width="40" height="2.2" fill="${stripe}" />`,
        `<rect x="4.5" y="33.4" width="40" height="1.1" fill="#C084FC" />`,
        // Wrap-around bogie skirt (clamps around the T-beam guideway)
        `<rect x="4.5" y="38.2" width="40" height="4.8" rx="1" fill="#334155" stroke="${accent}" stroke-width="0.6" />`,
        `<rect x="44.2" y="20.4" width="5" height="21.4" fill="#3B0764" />`,
        // Right sleek rounded Transrapid nose
        `<path d="M49 19.6 H84 C98 19.8 110.2 27.6 116.2 35.8 C117.4 37.8 116.6 42.2 112.4 42.8 H49 Z" fill="${sec}" stroke="${accent}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.5 19.6 H84 L96 24.4 H49.5 Z" fill="${accent}" />`,
        `<rect x="52" y="24.2" width="22" height="5.8" fill="#1E293B" />`,
        `<path d="M49.5 31.2 H103 L114.2 36.2 H49.5 Z" fill="${stripe}" />`,
        `<path d="M49.5 33.4 H107 L115 38 H49.5 Z" fill="#C084FC" />`,
        `<path d="M49.5 38.2 H115 L112.8 42.6 H49.5 Z" fill="#334155" />`,
        `<path d="M84.5 21.4 C93 22.8 99.8 27.2 104.2 30.8 H88 Z" fill="#0F172A" stroke="${accent}" stroke-width="0.8" stroke-linejoin="round" />`,
        `<line x1="88" y1="23.4" x2="98" y2="28.6" stroke="${MAGLEV_CORE}" stroke-width="1.25" stroke-linecap="round" opacity="0.88" />`,
        `<circle cx="110.4" cy="34.8" r="1.55" fill="${MAGLEV_CORE}" stroke="#FFFFFF" stroke-width="0.5" />`,
      ].join('');
      break;
    }

    case 'scmaglev_l0': {
      // JR Central L0 Series SCMaglev (603 km/h world record!) — iconic ultra-long aerodynamic duck nose floating above purple/white guideway!
      const sec = cleanColor(secondaryColor, '#FFFFFF');
      const stripe = cleanColor(stripeColor, '#06B6D4');
      body = [
        // Elevated thick purple + white superconducting U-guideway
        `<rect x="2" y="45" width="116" height="5.4" rx="1.6" fill="#4C1D95" stroke="#1E1B4B" stroke-width="0.9" />`,
        `<rect x="3" y="46.8" width="114" height="1.8" fill="#FFFFFF" opacity="0.96" />`,
        // Bright cyan/violet levitation air gap (10 cm magnetic cushion!)
        `<rect x="5" y="41.4" width="110" height="3.2" rx="1.2" fill="#22D3EE" opacity="0.38" />`,
        `<line x1="6" y1="43" x2="112" y2="43" stroke="#E0F2FE" stroke-width="1.35" stroke-dasharray="8 4" opacity="0.95" />`,
        // Left sleek L0 coach (compact oval windows)
        `<path d="M4 23 Q4 20.6 7 20.6 H41 V41.2 H4 Z" fill="${sec}" stroke="${accent}" stroke-width="1.15" />`,
        `<rect x="4.5" y="20.6" width="36" height="2" fill="${accent}" />`,
        `<rect x="4.5" y="27.2" width="36" height="3.2" fill="${accent}" />`,
        `<rect x="4.5" y="30.4" width="36" height="1.3" fill="${stripe}" />`,
        `<rect x="8.5" y="24.2" width="5.2" height="2.4" rx="1.2" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="24.2" width="5.2" height="2.4" rx="1.2" fill="${GLASS_DARK}" />`,
        `<rect x="26.5" y="24.2" width="5.2" height="2.4" rx="1.2" fill="${GLASS_DARK}" />`,
        `<rect x="40.2" y="21.4" width="4.5" height="19.4" fill="#312E81" />`,
        // Right iconic ULTRA-LONG sculpted 15 m L0 nose cone!
        `<path d="M44 20.6 H66 C78 20.8 89 29.2 103 33.4 L117 36.2 C119 36.8 118.8 40.6 115 41.2 H44 Z" fill="${sec}" stroke="${accent}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M44.5 27.2 H90 L114 36.4 L113.2 38.2 H44.5 Z" fill="${accent}" />`,
        `<path d="M44.5 30.4 H96 L116.2 38.2 L115 39.8 H44.5 Z" fill="${stripe}" />`,
        `<rect x="49" y="24.2" width="5.2" height="2.4" rx="1.2" fill="${GLASS_DARK}" />`,
        `<rect x="57" y="24.2" width="5.2" height="2.4" rx="1.2" fill="${GLASS_DARK}" />`,
        // Flush low-drag nose canopy sensor band
        `<path d="M68 21.8 L83 28.4 H70 Z" fill="#0F172A" stroke="${stripe}" stroke-width="0.7" stroke-linejoin="round" />`,
        `<line x1="71" y1="23.4" x2="78.5" y2="27" stroke="${MAGLEV_CORE}" stroke-width="1.15" stroke-linecap="round" opacity="0.9" />`,
        `<circle cx="112.5" cy="35.6" r="1.5" fill="${MAGLEV_CORE}" stroke="#FFFFFF" stroke-width="0.55" />`,
      ].join('');
      break;
    }

    case 'etr_610': {
      // Alstom ETR 610 EuroCity / SBB RABe 503 "Astoro" New Pendolino — sleek tilting Giugiaro silver-white nose with red chevron
      const sec = cleanColor(secondaryColor, '#F1F5F9');
      const stripe = cleanColor(stripeColor, '#DC2626');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(30, 17.8, 4.4, 1, true, true),
        shroudedWheelPair(17, 45.2, 3.0, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.0, 4.4),
        shroudedWheelPair(64.8, 45.2, 3.0, 4.4),
        shroudedWheelPair(94.8, 45.2, 3.0, 4.4),
        `<rect x="44.2" y="19.6" width="4.8" height="21.8" fill="${ESPRESSO_DEEP}" />`,
        // Left tilting Pendolino coach (tall panoramic glass + red waist stripe)
        `<path d="M4 21.4 Q4 19 6.8 19 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="4.5" y="19" width="40" height="2.2" fill="#94A3B8" />`,
        `<rect x="4.5" y="23.4" width="40" height="7.4" fill="#1E293B" />`,
        `<rect x="6.5" y="24.5" width="9.5" height="5.2" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="18" y="24.5" width="9.5" height="5.2" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="29.5" y="24.5" width="9.5" height="5.2" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="33.4" width="40" height="2.8" fill="${stripe}" />`,
        `<rect x="4.5" y="36.2" width="40" height="1.2" fill="${accent}" />`,
        // Right Giugiaro Pendolino swept nose
        `<path d="M48.8 19 H82 C95 19.2 108 26.8 115.6 35.8 C117.2 37.8 116 41.4 112.4 42 H48.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<path d="M49.2 19 H81 L89.5 23.4 H49.2 Z" fill="#94A3B8" />`,
        `<rect x="52" y="23.4" width="22" height="7.4" fill="#1E293B" />`,
        `<rect x="54" y="24.5" width="8" height="5.2" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="64" y="24.5" width="8" height="5.2" rx="0.7" fill="${GLASS_DARK}" />`,
        `<path d="M49.2 33.4 H103 L113.8 36.8 H49.2 Z" fill="${stripe}" />`,
        `<path d="M49.2 36.2 H112 L114.6 38.6 H49.2 Z" fill="${accent}" />`,
        `<path d="M81 20.6 C91 22 97.8 27 102.4 30.8 H85 Z" fill="#0F172A" stroke="${ESPRESSO}" stroke-width="0.8" stroke-linejoin="round" />`,
        `<line x1="84.5" y1="22.8" x2="96.2" y2="29" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.78" />`,
        `<circle cx="110.2" cy="35.2" r="1.4" fill="#FEF08A" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'sbb_giruno': {
      // Stadler Giruno (SBB RABe 501 / EC250) — crisp white body, black window band, Swiss red doors & nose mask
      const sec = cleanColor(secondaryColor, '#FFFFFF');
      const stripe = cleanColor(stripeColor, '#E11D48');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(31, 17.8, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.0, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.0, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.0, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.0, 4.4),
        `<rect x="44.2" y="19.6" width="4.8" height="22" fill="#334155" />`,
        // Left low-floor articulated Swiss coach + red entry door
        `<path d="M4 21.6 Q4 19.2 6.8 19.2 H45 V42.2 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="4.5" y="19.2" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="23.8" width="40" height="6.6" fill="#1F2937" />`,
        `<rect x="6.2" y="24.8" width="8.5" height="4.6" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="16.2" y="24.8" width="8.5" height="4.6" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="33.5" y="24.8" width="8.5" height="4.6" rx="0.6" fill="${GLASS_DARK}" />`,
        // Signature SBB red low-floor door
        `<rect x="26" y="24.2" width="5.8" height="17.2" rx="0.5" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.5" />`,
        `<rect x="27.2" y="26.2" width="3.4" height="5.5" rx="0.4" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="34.2" width="21.5" height="1.5" fill="${stripe}" />`,
        `<rect x="31.8" y="34.2" width="12.7" height="1.5" fill="${stripe}" />`,
        // Right distinctive stepped Giruno nose with bold red cheek trim
        `<path d="M48.8 19.2 H83 C95 19.4 106 25.5 113.5 34.4 C115.6 36.8 115.4 41.2 111.8 42.2 H48.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<rect x="49.2" y="19.2" width="33" height="2.4" fill="${accent}" />`,
        `<rect x="52" y="23.8" width="22" height="6.6" fill="#1F2937" />`,
        `<rect x="54" y="24.8" width="7.8" height="4.6" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="64" y="24.8" width="7.8" height="4.6" rx="0.6" fill="${GLASS_DARK}" />`,
        // Iconic red nose front stripe & Swiss cross badge
        `<path d="M49.2 34.2 H99 L113.8 36.6 V39.4 H49.2 Z" fill="${stripe}" />`,
        `<path d="M84 20.6 C92.5 22 98.8 27 103.5 31 H87 Z" fill="#111827" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="87.5" y1="22.8" x2="97.2" y2="28.8" stroke="${GLASS_SHINE}" stroke-width="1.1" stroke-linecap="round" opacity="0.8" />`,
        `<rect x="103.8" y="34.9" width="2.4" height="0.8" fill="#FFFFFF" />`,
        `<rect x="104.6" y="34.1" width="0.8" height="2.4" fill="#FFFFFF" />`,
        `<circle cx="110.4" cy="34.8" r="1.4" fill="#FFFFFF" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'ice_1': {
      // DB ICE 1 (Class 401) — unmistakable raised-roof restaurant coach + sturdy windowless power car + DB traffic-red stripe!
      const sec = cleanColor(secondaryColor, '#F8FAFC');
      const stripe = cleanColor(stripeColor, '#C8102E');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(64, 17.8, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<rect x="44.2" y="19.8" width="4.8" height="21.8" fill="${ESPRESSO_DEEP}" />`,
        // Left signature RAISED-ROOF ICE 1 BordRestaurant coach!
        `<path d="M4 17.2 Q4 15 6.8 15 H42.5 Q45 15 45 17.2 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="15.8" width="40" height="2.2" fill="#CBD5E1" />`,
        `<rect x="4.5" y="21.8" width="40" height="6.8" fill="#1E293B" />`,
        `<rect x="6.5" y="22.8" width="10" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="19" y="22.8" width="10" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="31.5" y="22.8" width="10" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        // Classic DB traffic-red horizontal stripe
        `<rect x="4.5" y="31.4" width="40" height="3.2" fill="${stripe}" />`,
        // Right sturdy windowless Class 401 power car (rounded blunt nose)
        `<path d="M48.8 18.8 H88 C99 18.8 109.2 25.4 114.2 33.8 C115.8 36.6 115.4 41.2 111.6 42 H48.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        // Cooling louver grilles on machinery side (no passenger windows!)
        `<rect x="55" y="22" width="18" height="4.8" rx="0.6" fill="#CBD5E1" stroke="#64748B" stroke-width="0.6" />`,
        `<line x1="57" y1="24.4" x2="71" y2="24.4" stroke="#64748B" stroke-width="0.6" />`,
        `<path d="M49.2 31.4 H112 L114 34.6 H49.2 Z" fill="${stripe}" />`,
        `<path d="M89.5 20.6 C96.5 21.8 102 26.2 105.5 30 H92 Z" fill="#1E293B" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="93" y1="22.6" x2="100.8" y2="28" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.76" />`,
        `<circle cx="110" cy="36.4" r="1.5" fill="#FEF08A" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'ice_4': {
      // DB ICE 4 (Class 412 XXL 13-car) — angular modern wedge nose, crisp green/red climate stripe, full-length windows
      const sec = cleanColor(secondaryColor, '#FFFFFF');
      const stripe = cleanColor(stripeColor, '#C8102E');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(32, 17.8, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.0, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.0, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.0, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.0, 4.4),
        `<rect x="44.2" y="19.6" width="4.8" height="22" fill="${ESPRESSO_DEEP}" />`,
        // Left modern flat-roof coach
        `<path d="M4 20.8 Q4 18.8 6.5 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="4.5" y="23.2" width="40" height="6.8" fill="#0F172A" />`,
        `<rect x="6.5" y="24.2" width="9.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="18" y="24.2" width="9.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="29.5" y="24.2" width="9.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="32.2" width="40" height="2.8" fill="${stripe}" />`,
        // Right angular blunt-prow Class 412 driving car
        `<path d="M48.8 18.8 H86 C96 19 106.5 24 114.2 33.4 C115.6 35.6 115.4 41.2 111.4 42 H48.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<rect x="52" y="23.2" width="24" height="6.8" fill="#0F172A" />`,
        `<rect x="54" y="24.2" width="8.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="64.5" y="24.2" width="8.5" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<path d="M49.2 32.2 H106 L113.8 35 H49.2 Z" fill="${stripe}" />`,
        `<path d="M88 20.6 C95 21.8 100.8 26.2 105.2 30.6 H90.5 Z" fill="#132230" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        // Prominent vertical nose hatch seam characteristic of ICE 4
        `<line x1="112" y1="35.2" x2="112" y2="41.4" stroke="#475569" stroke-width="0.9" />`,
        `<line x1="91.5" y1="22.8" x2="99.6" y2="28.6" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.78" />`,
        `<circle cx="109.5" cy="36.2" r="1.45" fill="#F8FAFC" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'ice_3': {
      // DB ICE 3 (Class 403) — iconic ultra-sleek rounded bullet nose, lounge glass behind cab, dipping traffic-red stripe!
      const sec = cleanColor(secondaryColor, '#FFFFFF');
      const stripe = cleanColor(stripeColor, '#DC2626');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(32, 17.6, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<rect x="44.2" y="19.8" width="4.8" height="21.8" fill="${ESPRESSO_DEEP}" />`,
        // Left sleek ICE 3 coach
        `<path d="M4 21 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="23.2" width="40" height="6.6" fill="#0F172A" />`,
        `<rect x="6.5" y="24.2" width="9.5" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="18" y="24.2" width="9.5" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="29.5" y="24.2" width="9.5" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="32.4" width="40" height="3.0" fill="${stripe}" />`,
        // Right iconic flowing rounded ICE 3 Class 403 bullet nose with dipped red stripe!
        `<path d="M48.8 18.8 H82 C95.5 18.8 109.5 26.8 116.4 36.2 C117.6 38 116.4 41.4 112.6 42 H48.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<rect x="52" y="23.2" width="23" height="6.6" fill="#0F172A" />`,
        `<rect x="54" y="24.2" width="8.2" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="64.2" y="24.2" width="8.2" height="4.6" rx="0.7" fill="${GLASS_DARK}" />`,
        // Signature dipped ICE 3 red nose swoosh
        `<path d="M49.2 32.4 H96 Q106 33.2 114.6 37.8 L113.8 40 Q105 36.4 95 35.4 H49.2 Z" fill="${stripe}" />`,
        // Sweeping panoramic windshield & glass lounge
        `<path d="M81 20.4 C91 21.8 98.4 26.8 103.6 30.8 H85.2 Z" fill="#0B192C" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="85.2" y1="22.8" x2="97.2" y2="28.6" stroke="${GLASS_SHINE}" stroke-width="1.2" stroke-linecap="round" opacity="0.85" />`,
        `<circle cx="110.2" cy="35.2" r="1.45" fill="#FEF08A" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'etr_485': {
      // FS ETR 485 Pendolino Frecciargento — long swept 3rd-gen Giugiaro silver nose, dark graphite skirt, crimson stripe
      const sec = cleanColor(secondaryColor, '#E2E8F0');
      const stripe = cleanColor(stripeColor, '#B91C1C');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(32, 18.0, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.0, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.0, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.0, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.0, 4.4),
        `<rect x="44.2" y="20" width="4.8" height="21.4" fill="${ESPRESSO_DEEP}" />`,
        // Left silver-white tilting Pendolino coach with graphite lower skirt
        `<path d="M4 21.6 Q4 19.4 6.8 19.4 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="4.5" y="19.4" width="40" height="2.6" fill="#64748B" />`,
        `<rect x="4.5" y="24" width="40" height="6.2" fill="#1E293B" />`,
        `<rect x="6.5" y="25" width="9" height="4.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="17.5" y="25" width="9" height="4.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="28.5" y="25" width="9" height="4.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="31.8" width="40" height="2.5" fill="${stripe}" />`,
        `<rect x="4.5" y="34.3" width="40" height="7.2" fill="${accent}" />`,
        // Right iconic long Fiat Ferroviaria / Giugiaro wedge Pendolino nose
        `<path d="M48.8 19.4 H77 C91 19.8 106.5 27.6 116 36.2 C117.4 37.6 116.4 41.4 112.4 42 H48.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<path d="M49.2 19.4 H77 L84 22.8 H49.2 Z" fill="#64748B" />`,
        `<rect x="52" y="24" width="20" height="6.2" fill="#1E293B" />`,
        `<rect x="54" y="25" width="7.8" height="4.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="63.4" y="25" width="7.8" height="4.2" rx="0.6" fill="${GLASS_DARK}" />`,
        `<path d="M49.2 31.8 H99 L114.2 36.8 H49.2 Z" fill="${stripe}" />`,
        `<path d="M49.2 34.3 H111 L114.6 41.4 H49.2 Z" fill="${accent}" />`,
        `<path d="M77.5 21 C88 22.4 96.2 27.2 101.8 31 H82.5 Z" fill="#0F172A" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="82" y1="23.2" x2="95.2" y2="29" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.8" />`,
        `<circle cx="110.2" cy="35.6" r="1.4" fill="#FEF08A" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'etr_500': {
      // FS ETR 500 Frecciarossa — distinct E.404 Pininfarina power car with crimson arrow mask + silver-white coaches
      const sec = cleanColor(secondaryColor, '#E5E7EB');
      const stripe = cleanColor(stripeColor, '#1E293B');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(64, 17.6, 4.4, 1, true, true),
        shroudedWheelPair(16, 45.2, 3.1, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.1, 4.4),
        shroudedWheelPair(64.5, 45.2, 3.1, 4.4),
        shroudedWheelPair(94.5, 45.2, 3.1, 4.4),
        `<rect x="44.2" y="19.6" width="4.8" height="22" fill="${ESPRESSO_DEEP}" />`,
        // Left silver-white passenger coach with dark charcoal roof & crimson arrow band
        `<path d="M4 21.2 Q4 18.8 6.8 18.8 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="4.5" y="18.8" width="40" height="2.6" fill="#334155" />`,
        `<rect x="4.5" y="23.4" width="40" height="6.8" fill="${stripe}" />`,
        `<rect x="6.5" y="24.4" width="9.2" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="17.8" y="24.4" width="9.2" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="29.1" y="24.4" width="9.2" height="4.8" rx="0.6" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="31.8" width="40" height="4.8" fill="${accent}" />`,
        // Right iconic E.404 crimson Frecciarossa power car (windowless flank + swept red arrow nose!)
        `<path d="M48.8 18.8 H85 C97.5 19.2 108.8 25.8 115.6 35.4 C117 37.6 116 41.2 112.2 42 H48.8 Z" fill="${accent}" stroke="${ESPRESSO}" stroke-width="1.25" stroke-linejoin="round" />`,
        `<path d="M49.2 18.8 H85 L94 23.6 H49.2 Z" fill="#334155" />`,
        // Silver-white flank flash leading to red arrow nose
        `<path d="M49.2 23.6 H83 L95 31.4 H49.2 Z" fill="${sec}" opacity="0.92" />`,
        `<rect x="54" y="25" width="18" height="4.4" rx="0.5" fill="#94A3B8" stroke="#475569" stroke-width="0.6" />`,
        `<path d="M49.2 31.8 H108 L114.6 37.8 H49.2 Z" fill="${accent}" />`,
        `<path d="M84.5 20.6 C92.5 22 98.8 26.8 103.8 31 H87.5 Z" fill="#0B1320" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`,
        `<line x1="88" y1="22.8" x2="98" y2="28.8" stroke="${GLASS_SHINE}" stroke-width="1.15" stroke-linecap="round" opacity="0.82" />`,
        `<circle cx="110.4" cy="35.6" r="1.45" fill="#FEF08A" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }

    case 'etr_600': {
      // FS ETR 600 Frecciargento (New Pendolino) — gleaming metallic silver + sharp Giugiaro crimson arrow nose!
      const sec = cleanColor(secondaryColor, '#CBD5E1');
      const stripe = cleanColor(stripeColor, '#DC2626');
      body = [
        catenaryWire(4.4),
        railTrackBase(),
        singleArmPantograph(30, 17.8, 4.4, 1, true, true),
        shroudedWheelPair(17, 45.2, 3.0, 4.4),
        shroudedWheelPair(46.8, 45.2, 3.0, 4.4),
        shroudedWheelPair(64.8, 45.2, 3.0, 4.4),
        shroudedWheelPair(94.8, 45.2, 3.0, 4.4),
        `<rect x="44.2" y="19.6" width="4.8" height="21.8" fill="${ESPRESSO_DEEP}" />`,
        // Left metallic silver Frecciargento New Pendolino coach
        `<path d="M4 21.4 Q4 19 6.8 19 H45 V42 H4 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.15" />`,
        `<rect x="4.5" y="19" width="40" height="2.4" fill="${accent}" />`,
        `<rect x="4.5" y="23.4" width="40" height="7.4" fill="#0F172A" />`,
        `<rect x="6.5" y="24.5" width="9.5" height="5.2" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="18" y="24.5" width="9.5" height="5.2" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="29.5" y="24.5" width="9.5" height="5.2" rx="0.8" fill="${GLASS_DARK}" />`,
        `<rect x="4.5" y="33.2" width="40" height="3.8" fill="${stripe}" />`,
        `<rect x="4.5" y="37" width="40" height="1.2" fill="${accent}" />`,
        // Right ultra-sleek low-slung Giugiaro silver arrow nose with vivid crimson Frecciargento wedge
        `<path d="M48.8 19 H80 C94.5 19.2 108.5 26.8 116.8 36 C118.2 37.8 116.8 41.4 113 42 H48.8 Z" fill="${sec}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<path d="M49.2 19 H79 L89 23.4 H49.2 Z" fill="${accent}" />`,
        `<rect x="52" y="23.4" width="21" height="7.4" fill="#0F172A" />`,
        `<rect x="54" y="24.5" width="8" height="5.2" rx="0.7" fill="${GLASS_DARK}" />`,
        `<rect x="63.8" y="24.5" width="8" height="5.2" rx="0.7" fill="${GLASS_DARK}" />`,
        // Bold crimson Frecciargento arrow mask sweeping right to nose tip
        `<path d="M49.2 33.2 H102 L116.2 37.4 L113.8 40.6 H49.2 Z" fill="${stripe}" />`,
        `<path d="M80 20.6 C90.8 22 98.2 27 103.2 31 H84.2 Z" fill="#0B1320" stroke="${ESPRESSO}" stroke-width="0.8" stroke-linejoin="round" />`,
        `<line x1="84" y1="22.8" x2="96.8" y2="29" stroke="${GLASS_SHINE}" stroke-width="1.2" stroke-linecap="round" opacity="0.84" />`,
        `<circle cx="110.8" cy="35" r="1.45" fill="#FFFFFF" stroke="${ESPRESSO}" stroke-width="0.45" />`,
      ].join('');
      break;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 56" width="${width}" height="${height}" aria-hidden="true">${body}</svg>`;
}

/**
 * Sleek miniature horizontal full-consist side strip showing the EXACT car count and
 * formation geometry (single railbus, steam loco + tender + coaches, diesel-electric,
 * turbine TGV 001, alternating Regio 2N, Talgo 350/Avril, Velaro E/Novo, 20-car sets,
 * or wheel-less floating maglev consists on purple/white guideways!).
 */
export function getTrainConsistSvg(
  train: Pick<
    TrainConfig,
    | 'silhouette'
    | 'cars'
    | 'colorAccent'
    | 'liverySecondary'
    | 'liveryStripe'
    | 'doubleDeck'
    | 'hasPowerCars'
    | 'isLocoHauled'
  >,
): string {
  const carCount = Math.max(1, Math.round(train.cars || 1));
  const accent = cleanColor(train.colorAccent, BRASS);
  const sec = cleanColor(train.liverySecondary, '#DCE3E8');
  const stripe = cleanColor(train.liveryStripe, '#C8102E');
  const sil = train.silhouette;
  const isSteam = sil === 'steam_141r' || sil === 'steam_231';
  const isTurbine = sil === 'tgv_001';
  const isMaglev = sil === 'transrapid_smt' || sil === 'scmaglev_l0';
  const isDieselOnly = sil === 'railbus' || sil === 'diesel_bb67400' || sil === 'dmu_x72500' || isSteam || isTurbine || isMaglev;
  const isRegio2N = sil === 'regio2n';
  const isVelaro =
    sil === 'velaro_e320' ||
    sil === 'velaro_e' ||
    sil === 'velaro_novo' ||
    sil === 'ice_3' ||
    sil === 'ice_4' ||
    sil === 'sbb_giruno' ||
    sil === 'etr_610' ||
    sil === 'etr_485' ||
    sil === 'etr_600';
  const isFreccia = sil === 'frecciarossa' || sil === 'agv_575';
  const isTgvM = sil === 'tgv_m' || sil === 'tgv_m_plus';
  const isV150 = sil === 'tgv_v150';
  const isThalys = sil === 'thalys_pba' || sil === 'thalys_pbka';
  const isTgvClassic =
    sil === 'tgv_classic' ||
    sil === 'tgv_sud_est' ||
    sil === 'tgv_001' ||
    sil === 'tgv_pos' ||
    sil === 'renfe_100' ||
    sil === 'renfe_101' ||
    isThalys ||
    sil === 'eurostar_e300' ||
    sil === 'ktx_i' ||
    sil === 'amtrak_acela' ||
    sil === 'talgo_350' ||
    sil === 'talgo_avril' ||
    sil === 'ice_1' ||
    sil === 'etr_500';
  const isTgv =
    isTgvClassic ||
    sil === 'tgv_duplex' ||
    sil === 'tgv_dasye' ||
    sil === 'al_boraq' ||
    sil === 'tgv_2n2' ||
    isTgvM ||
    isV150 ||
    isMaglev;
  const isVectron = sil === 'vectron';

  const padX = 5;
  const railY = 23;
  const vbH = 26;

  // Compact widths keep even 16-car Velaro/L0 & 20-car Eurostar e300 / KTX-I crisp and legible
  const stdW = carCount >= 18 ? 16.5 : carCount >= 14 ? 18.5 : carCount >= 9 ? 21 : 24;
  const gap = train.isLocoHauled ? 2.4 : 1.5;

  interface ConsistCarSpec {
    kind: 'railbus' | 'steam_loco' | 'tender' | 'loco' | 'power_l' | 'power_r' | 'cab_l' | 'cab_r' | 'coach';
    w: number;
    doubleDeck: boolean;
    hasPanto: boolean;
  }

  const specs: ConsistCarSpec[] = [];
  for (let i = 0; i < carCount; i++) {
    if (carCount === 1) {
      specs.push({
        kind: isDieselOnly ? 'railbus' : 'cab_r',
        w: 36,
        doubleDeck: train.doubleDeck,
        hasPanto: !isDieselOnly,
      });
      continue;
    }

    if (train.isLocoHauled) {
      if (isSteam && i === carCount - 1) {
        specs.push({
          kind: 'steam_loco',
          w: stdW + 4,
          doubleDeck: false,
          hasPanto: false,
        });
      } else if (isSteam && i === carCount - 2 && carCount >= 3) {
        specs.push({
          kind: 'tender',
          w: stdW - 7,
          doubleDeck: false,
          hasPanto: false,
        });
      } else if (i === carCount - 1) {
        specs.push({
          kind: 'loco',
          w: stdW + 3,
          doubleDeck: false,
          hasPanto: !isDieselOnly,
        });
      } else {
        specs.push({
          kind: 'coach',
          w: stdW,
          doubleDeck: train.doubleDeck,
          hasPanto: false,
        });
      }
      continue;
    }

    if (train.hasPowerCars && carCount >= 2) {
      if (i === 0) {
        specs.push({ kind: 'power_l', w: stdW + 4, doubleDeck: false, hasPanto: !isDieselOnly });
      } else if (i === carCount - 1) {
        specs.push({ kind: 'power_r', w: stdW + 4, doubleDeck: false, hasPanto: !isDieselOnly });
      } else {
        specs.push({ kind: 'coach', w: stdW, doubleDeck: train.doubleDeck, hasPanto: false });
      }
      continue;
    }

    // EMU / BiBi / distributed-traction / maglev trainsets
    if (isRegio2N) {
      const isEnd = i === 0 || i === carCount - 1;
      const isLowSingle = !isEnd && i % 2 === 1;
      specs.push({
        kind: i === 0 ? 'cab_l' : i === carCount - 1 ? 'cab_r' : 'coach',
        w: isLowSingle ? stdW - 5 : stdW,
        doubleDeck: !isLowSingle,
        hasPanto: isLowSingle && (i === 1 || i === carCount - 3),
      });
      continue;
    }

    const pantoHere =
      !isDieselOnly &&
      (carCount <= 5 ? i === 1 : i === 1 || i === carCount - 2 || (carCount >= 14 && (i === 4 || i === carCount - 5)));

    specs.push({
      kind: i === 0 ? 'cab_l' : i === carCount - 1 ? 'cab_r' : 'coach',
      w: i === 0 || i === carCount - 1 ? (sil === 'scmaglev_l0' ? stdW + 7 : stdW + 2.5) : stdW,
      doubleDeck: train.doubleDeck,
      hasPanto: pantoHere,
    });
  }

  const parts: string[] = [];
  let cursorX = padX;
  const bodyColorFor = (kind: ConsistCarSpec['kind']): string => {
    if (isFreccia || sil === 'tgv_sud_est' || isTurbine || isV150) return accent;
    if (isThalys && (kind === 'power_l' || kind === 'power_r')) return accent;
    if (sil === 'eurostar_e300' && (kind === 'power_l' || kind === 'power_r')) return accent;
    if (train.isLocoHauled && (kind === 'loco' || kind === 'steam_loco' || kind === 'tender')) return accent;
    return sec;
  };
  const stripeColorFor = (): string => stripe;

  for (let i = 0; i < specs.length; i++) {
    const c = specs[i];
    const x = cursorX;
    const xEnd = x + c.w;
    const topY = c.doubleDeck ? 6.4 : c.kind === 'loco' ? 7.6 : c.kind === 'tender' ? 12.2 : 9.4;
    const botY = 20.6;
    const h = botY - topY;
    const fillBody = bodyColorFor(c.kind);
    const roofColor = isVectron && c.kind === 'loco' ? '#20262E' : isV150 ? '#111827' : isMaglev ? accent : SLATE_MID;

    // Tiny wheels under every rail car (ZERO wheels for hovering maglevs — magnetic levitation glow instead!)
    if (isMaglev) {
      parts.push(`<rect x="${(x + 1.4).toFixed(1)}" y="20.7" width="${(c.w - 2.8).toFixed(1)}" height="1.5" rx="0.5" fill="#A855F7" opacity="0.6" />`);
    } else if (c.kind === 'steam_loco') {
      parts.push(`<circle cx="${(x + c.w * 0.28).toFixed(1)}" cy="20.9" r="2.1" fill="${ESPRESSO}" />`);
      parts.push(`<circle cx="${(x + c.w * 0.52).toFixed(1)}" cy="20.9" r="2.1" fill="${ESPRESSO}" />`);
      parts.push(`<circle cx="${(x + c.w * 0.76).toFixed(1)}" cy="20.9" r="2.1" fill="${ESPRESSO}" />`);
    } else {
      const w1 = x + c.w * 0.24;
      const w2 = x + c.w * 0.76;
      parts.push(`<circle cx="${w1.toFixed(1)}" cy="21.6" r="1.45" fill="${ESPRESSO}" />`);
      parts.push(`<circle cx="${w2.toFixed(1)}" cy="21.6" r="1.45" fill="${ESPRESSO}" />`);
    }

    // Inter-car joint or coupler
    if (i > 0) {
      if (train.isLocoHauled) {
        parts.push(`<rect x="${(x - gap).toFixed(1)}" y="17.8" width="${gap.toFixed(1)}" height="1.1" fill="${ESPRESSO}" />`);
      } else {
        parts.push(`<rect x="${(x - gap - 0.3).toFixed(1)}" y="${(Math.max(topY, 9.4) + 0.8).toFixed(1)}" width="${(gap + 0.6).toFixed(1)}" height="${(botY - Math.max(topY, 9.4) - 1.4).toFixed(1)}" fill="${isMaglev ? '#4C1D95' : ESPRESSO_DEEP}" />`);
      }
    }

    // Mini overhead pantograph on electric traction cars (never on turbine TGV 001 or maglevs!)
    if (c.hasPanto) {
      const px = x + c.w * 0.5;
      parts.push(`<path d="M${(px - 1.8).toFixed(1)} ${topY.toFixed(1)} L${(px - 3.6).toFixed(1)} ${((topY + 2.6) * 0.5).toFixed(1)} L${px.toFixed(1)} 2.8" fill="none" stroke="${isV150 ? '#F59E0B' : ESPRESSO}" stroke-width="0.7" stroke-linejoin="round" />`);
      parts.push(`<line x1="${(px - 2.4).toFixed(1)}" y1="2.7" x2="${(px + 2.4).toFixed(1)}" y2="2.7" stroke="${isV150 ? '#FDE047' : ESPRESSO}" stroke-width="0.9" stroke-linecap="round" />`);
    }
    // Turbine roof vents on TGV 001 power cars
    if (isTurbine && (c.kind === 'power_l' || c.kind === 'power_r')) {
      parts.push(`<rect x="${(x + c.w * 0.32).toFixed(1)}" y="${(topY - 1.4).toFixed(1)}" width="${(c.w * 0.36).toFixed(1)}" height="1.6" rx="0.5" fill="${SLATE_DARK}" />`);
    }

    // Carbody shell path tailored to car kind
    if (c.kind === 'railbus') {
      parts.push(`<path d="M${(x + 4).toFixed(1)} ${topY} H${(xEnd - 4).toFixed(1)} C${(xEnd + 0.8).toFixed(1)} ${topY} ${(xEnd + 0.8).toFixed(1)} ${botY} ${(xEnd - 4).toFixed(1)} ${botY} H${(x + 4).toFixed(1)} C${(x - 0.8).toFixed(1)} ${botY} ${(x - 0.8).toFixed(1)} ${topY} ${(x + 4).toFixed(1)} ${topY} Z" fill="${fillBody}" stroke="${ESPRESSO}" stroke-width="0.85" />`);
    } else if (c.kind === 'steam_loco') {
      // Cab + cylindrical boiler + smokestack + cowcatcher
      parts.push(`<rect x="${x.toFixed(1)}" y="${(topY - 1.2).toFixed(1)}" width="7.2" height="${(botY - topY - 0.6).toFixed(1)}" rx="0.6" fill="${fillBody}" stroke="${ESPRESSO}" stroke-width="0.8" />`);
      parts.push(`<rect x="${(x + 7).toFixed(1)}" y="${(topY + 0.8).toFixed(1)}" width="${(c.w - 9).toFixed(1)}" height="${(botY - topY - 3).toFixed(1)}" rx="1.2" fill="${fillBody}" stroke="${ESPRESSO}" stroke-width="0.85" />`);
      parts.push(`<rect x="${(xEnd - 6.8).toFixed(1)}" y="${(topY - 3.6).toFixed(1)}" width="2.8" height="4.8" rx="0.4" fill="${fillBody}" stroke="${ESPRESSO}" stroke-width="0.7" />`);
      parts.push(`<rect x="${(x + 12).toFixed(1)}" y="${(topY - 1.6).toFixed(1)}" width="3.8" height="2.8" rx="1.2" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.55" />`);
      parts.push(`<line x1="${(x + 7.4).toFixed(1)}" y1="16.4" x2="${(xEnd - 2).toFixed(1)}" y2="16.4" stroke="${stripe}" stroke-width="1" />`);
      parts.push(`<polygon points="${(xEnd - 2.4).toFixed(1)},16.6 ${(xEnd + 0.8).toFixed(1)},21 ${(xEnd - 2.8).toFixed(1)},21" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="0.6" />`);
    } else if (c.kind === 'tender') {
      parts.push(`<rect x="${x.toFixed(1)}" y="${topY.toFixed(1)}" width="${c.w.toFixed(1)}" height="${h.toFixed(1)}" rx="0.7" fill="${fillBody}" stroke="${ESPRESSO}" stroke-width="0.8" />`);
      parts.push(`<path d="M${(x + 1.4).toFixed(1)} ${topY} L${(x + 2.8).toFixed(1)} ${(topY - 2.2).toFixed(1)} H${(xEnd - 2.8).toFixed(1)} L${(xEnd - 1.4).toFixed(1)} ${topY} Z" fill="#141517" />`);
      parts.push(`<line x1="${(x + 0.5).toFixed(1)}" y1="16.6" x2="${(xEnd - 0.5).toFixed(1)}" y2="16.6" stroke="${stripe}" stroke-width="1" />`);
    } else if (c.kind === 'power_l' || c.kind === 'cab_l') {
      const slopeLen = sil === 'scmaglev_l0' ? 12 : sil === 'talgo_350' ? 10 : isTgv ? 8 : isVelaro || isFreccia ? 7.5 : 5;
      parts.push(`<path d="M${(x + slopeLen).toFixed(1)} ${topY} H${xEnd.toFixed(1)} V${botY} H${(x + 1.2).toFixed(1)} C${(x - 0.6).toFixed(1)} ${(botY - 1.2).toFixed(1)} ${(x - 0.4).toFixed(1)} ${(botY - 4.2).toFixed(1)} ${(x + 1.6).toFixed(1)} ${(botY - 5.2).toFixed(1)} Z" fill="${fillBody}" stroke="${isV150 ? '#F59E0B' : isMaglev ? '#6D28D9' : ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`);
      parts.push(`<path d="M${(x + slopeLen + 0.4).toFixed(1)} ${(topY + 1.4).toFixed(1)} L${(x + 3.2).toFixed(1)} ${(topY + 5.2).toFixed(1)} H${(x + slopeLen + 0.8).toFixed(1)} Z" fill="#15202B" />`);
    } else if (c.kind === 'power_r' || c.kind === 'cab_r') {
      const slopeLen = sil === 'scmaglev_l0' ? 12 : sil === 'talgo_350' ? 10 : isTgv ? 8 : isVelaro || isFreccia ? 7.5 : 5;
      parts.push(`<path d="M${x.toFixed(1)} ${topY} H${(xEnd - slopeLen).toFixed(1)} L${(xEnd - 1.6).toFixed(1)} ${(botY - 5.2).toFixed(1)} C${(xEnd + 0.4).toFixed(1)} ${(botY - 4.2).toFixed(1)} ${(xEnd + 0.6).toFixed(1)} ${(botY - 1.2).toFixed(1)} ${(xEnd - 1.2).toFixed(1)} ${botY} H${x.toFixed(1)} Z" fill="${fillBody}" stroke="${isV150 ? '#F59E0B' : isMaglev ? '#6D28D9' : ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`);
      parts.push(`<path d="M${(xEnd - slopeLen - 0.4).toFixed(1)} ${(topY + 1.4).toFixed(1)} L${(xEnd - 3.2).toFixed(1)} ${(topY + 5.2).toFixed(1)} H${(xEnd - slopeLen - 0.8).toFixed(1)} Z" fill="#15202B" />`);
    } else if (c.kind === 'loco') {
      parts.push(`<path d="M${(x + 2).toFixed(1)} ${topY} H${(xEnd - 2).toFixed(1)} L${xEnd.toFixed(1)} ${(topY + 3.5).toFixed(1)} V${botY} H${x.toFixed(1)} V${(topY + 3.5).toFixed(1)} Z" fill="${fillBody}" stroke="${ESPRESSO}" stroke-width="0.85" stroke-linejoin="round" />`);
      parts.push(`<rect x="${(x + 1.5).toFixed(1)}" y="${(topY + 0.2).toFixed(1)}" width="${(c.w - 3).toFixed(1)}" height="1.5" fill="${roofColor}" />`);
      parts.push(`<rect x="${(x + 1.2).toFixed(1)}" y="${(topY + 2.8).toFixed(1)}" width="3" height="2.6" rx="0.4" fill="#16222E" />`);
      parts.push(`<rect x="${(xEnd - 4.2).toFixed(1)}" y="${(topY + 2.8).toFixed(1)}" width="3" height="2.6" rx="0.4" fill="#16222E" />`);
      parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="15.8" width="${(c.w - 0.8).toFixed(1)}" height="2" fill="${stripeColorFor()}" />`);
    } else {
      parts.push(`<rect x="${x.toFixed(1)}" y="${topY.toFixed(1)}" width="${c.w.toFixed(1)}" height="${h.toFixed(1)}" rx="0.8" fill="${fillBody}" stroke="${isV150 ? '#F59E0B' : isMaglev ? '#6D28D9' : ESPRESSO}" stroke-width="0.8" />`);
      parts.push(`<line x1="${(x + 0.5).toFixed(1)}" y1="${(topY + 0.8).toFixed(1)}" x2="${(xEnd - 0.5).toFixed(1)}" y2="${(topY + 0.8).toFixed(1)}" stroke="${roofColor}" stroke-width="1" />`);
    }

    // Livery stripe & windows for passenger coaches / end cars
    if (c.kind === 'coach' || c.kind === 'railbus') {
      if (c.doubleDeck) {
        parts.push(`<rect x="${(x + 1.6).toFixed(1)}" y="${(topY + 2).toFixed(1)}" width="${(c.w - 3.2).toFixed(1)}" height="3" rx="0.5" fill="#182532" />`);
        parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="${(topY + 6).toFixed(1)}" width="${(c.w - 0.8).toFixed(1)}" height="1.5" fill="${isV150 ? '#F59E0B' : accent}" />`);
        parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="${(topY + 7.5).toFixed(1)}" width="${(c.w - 0.8).toFixed(1)}" height="0.8" fill="${isV150 ? sec : stripe}" />`);
        parts.push(`<rect x="${(x + 1.6).toFixed(1)}" y="${(topY + 9).toFixed(1)}" width="${(c.w - 3.2).toFixed(1)}" height="2.8" rx="0.5" fill="#182532" />`);
      } else if (isRegio2N) {
        const doorW = Math.min(6.4, c.w * 0.46);
        const dx = x + (c.w - doorW) * 0.5;
        parts.push(`<rect x="${dx.toFixed(1)}" y="${(topY + 2).toFixed(1)}" width="${doorW.toFixed(1)}" height="${(h - 2.6).toFixed(1)}" rx="0.5" fill="${stripe}" stroke="${ESPRESSO}" stroke-width="0.5" />`);
        parts.push(`<rect x="${(dx + 0.8).toFixed(1)}" y="${(topY + 3).toFixed(1)}" width="${(doorW - 1.6).toFixed(1)}" height="3.2" rx="0.3" fill="${GLASS_DARK}" />`);
        parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="18.2" width="${(c.w - 0.8).toFixed(1)}" height="1.8" fill="${accent}" />`);
      } else {
        const winPad = c.kind === 'railbus' ? 5.6 : 1.6;
        const winW = Math.max(4, c.w - winPad * 2);
        parts.push(`<rect x="${(x + winPad).toFixed(1)}" y="${(topY + 2.2).toFixed(1)}" width="${winW.toFixed(1)}" height="3.2" rx="0.5" fill="#182532" />`);
        if (train.isLocoHauled) {
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="16.4" width="${(c.w - 0.8).toFixed(1)}" height="1.6" fill="${accent}" />`);
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="18" width="${(c.w - 0.8).toFixed(1)}" height="0.9" fill="${stripe}" />`);
        } else if (isFreccia || sil === 'tgv_sud_est' || isTurbine) {
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="16.6" width="${(c.w - 0.8).toFixed(1)}" height="1.15" fill="${stripe}" />`);
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="18.1" width="${(c.w - 0.8).toFixed(1)}" height="1.95" fill="#1A1E24" />`);
        } else if (isThalys) {
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="${topY.toFixed(1)}" width="${(c.w - 0.8).toFixed(1)}" height="2.4" fill="${accent}" />`);
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="16.8" width="${(c.w - 0.8).toFixed(1)}" height="1.4" fill="${accent}" />`);
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="18.2" width="${(c.w - 0.8).toFixed(1)}" height="0.9" fill="${stripe}" />`);
        } else {
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="16.6" width="${(c.w - 0.8).toFixed(1)}" height="1.8" fill="${accent}" />`);
          parts.push(`<rect x="${(x + 0.4).toFixed(1)}" y="${(isVelaro ? 15.6 : 18.4).toFixed(1)}" width="${(c.w - 0.8).toFixed(1)}" height="1.05" fill="${stripe}" />`);
        }
      }
    } else if (c.kind === 'power_l' || c.kind === 'power_r') {
      parts.push(`<rect x="${(x + 1.2).toFixed(1)}" y="16.2" width="${(c.w - 2.4).toFixed(1)}" height="2.2" fill="${isV150 ? '#F59E0B' : accent}" />`);
      parts.push(`<rect x="${(x + 1.6).toFixed(1)}" y="15.3" width="${(c.w - 3.2).toFixed(1)}" height="0.9" fill="${isV150 ? sec : stripe}" />`);
    } else if (c.kind === 'cab_l' || c.kind === 'cab_r') {
      if (c.doubleDeck) {
        parts.push(`<rect x="${(x + 0.6).toFixed(1)}" y="${(topY + 6).toFixed(1)}" width="${(c.w - 1.2).toFixed(1)}" height="1.5" fill="${accent}" />`);
      }
      if (isFreccia) {
        parts.push(`<rect x="${(x + 1.2).toFixed(1)}" y="16.6" width="${(c.w - 2.4).toFixed(1)}" height="1.15" fill="${stripe}" />`);
        parts.push(`<rect x="${(x + 1).toFixed(1)}" y="18.1" width="${(c.w - 2).toFixed(1)}" height="1.95" fill="#1A1E24" />`);
      } else {
        parts.push(`<rect x="${(x + 1).toFixed(1)}" y="16.6" width="${(c.w - 2).toFixed(1)}" height="1.8" fill="${accent}" />`);
        parts.push(`<rect x="${(x + 1.2).toFixed(1)}" y="${(isVelaro ? 15.6 : 18.4).toFixed(1)}" width="${(c.w - 2.4).toFixed(1)}" height="1.05" fill="${stripe}" />`);
      }
    }

    cursorX += c.w + gap;
  }

  const totalW = Math.round(cursorX - gap + padX);
  const railLine = isMaglev
    ? `<rect x="2" y="${(railY - 1).toFixed(1)}" width="${totalW - 4}" height="3" rx="1" fill="#6D28D9" /><line x1="3" y1="${(railY + 0.5).toFixed(1)}" x2="${totalW - 3}" y2="${(railY + 0.5).toFixed(1)}" stroke="#FFFFFF" stroke-width="1" opacity="0.95" />`
    : `<line x1="2" y1="${railY}" x2="${totalW - 2}" y2="${railY}" stroke="${ESPRESSO}" stroke-width="1.4" stroke-linecap="round" /><line x1="3" y1="${(railY - 0.5).toFixed(1)}" x2="${totalW - 3}" y2="${(railY - 0.5).toFixed(1)}" stroke="#C6D0D8" stroke-width="0.6" opacity="0.85" />`;
  const wireLine = !isDieselOnly
    ? `<line x1="3" y1="2.6" x2="${totalW - 3}" y2="2.6" stroke="${isV150 ? '#F59E0B' : SLATE_LIGHT}" stroke-width="${isV150 ? '0.9' : '0.65'}" opacity="${isV150 ? '0.8' : '0.55'}" />`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${vbH}" width="${totalW}" height="${vbH}" class="train-consist-svg" role="img" aria-label="${carCount}-car consist">${wireLine}${railLine}${parts.join('')}</svg>`;
}

/**
 * Distinct commodity icons for all 5 raw materials in Brass & Cartography enamel style.
 */
export function getMaterialIconSvg(id: MaterialId): string {
  let body: string;

  switch (id) {
    case 'steel':
      // Isometric riveted steel I-beam girder
      body = [
        // Back flange & web shadow
        `<path d="M10 6 L25 11.5 L25 14.5 L20.5 13 L20.5 22 L25 23.6 L25 26.6 L10 21.2 L10 18.2 L14.5 19.8 L14.5 10.6 L10 9 Z" fill="#495E6B" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linejoin="round" />`,
        // Front face girder profile shifted down-left
        `<path d="M6 10.2 L15 7 L21 9.2 L12 12.4 Z" fill="#9CB4C4" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<path d="M6 10.2 L12 12.4 L12 15.2 L9.5 14.3 L9.5 22.8 L12 23.7 L12 26.5 L6 24.3 L6 21.5 L8.2 22.3 L8.2 13.8 L6 13 Z" fill="#6E8594" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Diagonal side web plane catching warm highlight
        `<path d="M12 12.4 L26 7.4 L26 10.2 L21.5 11.8 L21.5 19.8 L26 18.2 L26 21 L12 26.5 L12 23.7 L16.2 22.1 L16.2 14.1 L12 15.2 Z" fill="#5D7483" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<path d="M12 12.4 L26 7.4 L20.2 5.2 L6 10.2 Z" fill="#B2C7D4" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        // Rivet highlights along web
        `<circle cx="14.2" cy="17.8" r="0.9" fill="${PARCHMENT}" />`,
        `<circle cx="18.8" cy="16.2" r="0.9" fill="${PARCHMENT}" />`,
        `<circle cx="23.4" cy="14.5" r="0.9" fill="${BRASS_LIGHT}" />`,
      ].join('');
      break;

    case 'wood':
      // Stacked timber logs pyramid with cut end-grain rings
      body = [
        // Bottom row (3 logs)
        `<path d="M5 20 H18 V26 H5 Z" fill="#7C502E" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="8" cy="23" r="3.4" fill="#DFBE88" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="8" cy="23" r="1.7" fill="none" stroke="#9B6B3B" stroke-width="0.8" />`,
        `<path d="M11 20 H25 V26 H11 Z" fill="#6B4223" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="16" cy="23" r="3.4" fill="#E8CA96" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="16" cy="23" r="1.7" fill="none" stroke="#9B6B3B" stroke-width="0.8" />`,
        `<path d="M19 20 H28.5 A3.3 3.3 0 0 1 28.5 26 H19 Z" fill="#8B5A34" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="24" cy="23" r="3.4" fill="#DFBE88" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="24" cy="23" r="1.7" fill="none" stroke="#9B6B3B" stroke-width="0.8" />`,
        // Middle row (2 logs)
        `<path d="M8.5 14 H21.5 V20 H8.5 Z" fill="#8D5D36" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="12" cy="17" r="3.4" fill="#E8CA96" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="12" cy="17" r="1.7" fill="none" stroke="#9B6B3B" stroke-width="0.8" />`,
        `<path d="M16 14 H26.2 A3.3 3.3 0 0 1 26.2 20 H16 Z" fill="#704726" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="20" cy="17" r="3.4" fill="#DFBE88" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="20" cy="17" r="1.7" fill="none" stroke="#9B6B3B" stroke-width="0.8" />`,
        // Top log
        `<path d="M12.5 8 H22.5 A3.4 3.4 0 0 1 22.5 14.2 H12.5 Z" fill="#8D5D36" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="16" cy="11.1" r="3.5" fill="#F2D7A8" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<circle cx="16" cy="11.1" r="1.8" fill="none" stroke="#9B6B3B" stroke-width="0.8" />`,
        `<circle cx="16" cy="11.1" r="0.6" fill="#7A4F2B" />`,
      ].join('');
      break;

    case 'stone':
      // Isometric cut ashlar masonry block with chiseled bevel
      body = [
        // Top bright limestone plane
        `<polygon points="16,5 27.5,11 16,17 4.5,11" fill="#EDE1C9" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linejoin="round" />`,
        // Left front face
        `<polygon points="4.5,11 16,17 16,27.5 4.5,21.5" fill="#C4B69E" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linejoin="round" />`,
        // Right shaded face
        `<polygon points="16,17 27.5,11 27.5,21.5 16,27.5" fill="#8F826D" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linejoin="round" />`,
        // Carved inner chamfer lines for dressed ashlar look
        `<polygon points="16,7.4 23.6,11 16,14.6 8.4,11" fill="none" stroke="${PARCHMENT_BRIGHT}" stroke-width="0.9" opacity="0.7" />`,
        `<line x1="7.2" y1="15.2" x2="13.2" y2="18.3" stroke="${ESPRESSO}" stroke-width="0.9" opacity="0.45" />`,
        `<line x1="18.8" y1="19.2" x2="24.5" y2="16.2" stroke="${PARCHMENT}" stroke-width="0.8" opacity="0.45" />`,
        // Chisel speckle dots
        `<circle cx="9.2" cy="19.8" r="0.8" fill="${ESPRESSO}" opacity="0.5" />`,
        `<circle cx="12.6" cy="22.8" r="0.7" fill="${ESPRESSO}" opacity="0.45" />`,
        `<circle cx="21.5" cy="21" r="0.8" fill="${ESPRESSO}" opacity="0.45" />`,
        `<circle cx="24" cy="18.8" r="0.65" fill="${ESPRESSO}" opacity="0.4" />`,
      ].join('');
      break;

    case 'fuel':
      // Riveted industrial oil/fuel drum with amber droplet emblem
      body = [
        // Drum body
        `<rect x="7" y="7" width="18" height="20" rx="2" fill="#324049" stroke="${ESPRESSO}" stroke-width="1.3" />`,
        // Highlight flank
        `<rect x="9" y="8" width="4" height="18" fill="#526572" opacity="0.65" />`,
        // Top rim & bung cap
        `<ellipse cx="16" cy="7.2" rx="9" ry="3" fill="#4B5D69" stroke="${ESPRESSO}" stroke-width="1.3" />`,
        `<circle cx="19.5" cy="6.8" r="1.5" fill="${BRASS}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
        // Rolling hoops in brass-bronze
        `<path d="M6.8 12.2 Q16 14.5 25.2 12.2" fill="none" stroke="${BRASS_DARK}" stroke-width="1.8" stroke-linecap="round" />`,
        `<path d="M6.8 21.8 Q16 24.1 25.2 21.8" fill="none" stroke="${BRASS_DARK}" stroke-width="1.8" stroke-linecap="round" />`,
        // Bold golden-amber fuel drop emblem
        `<path d="M16 12.2 C16 12.2 19.6 16.4 19.6 18.6 A3.6 3.6 0 1 1 12.4 18.6 C12.4 16.4 16 12.2 16 12.2 Z" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1.1" stroke-linejoin="round" />`,
        `<path d="M14.7 19.4 Q14.3 18.2 15.2 16.9" fill="none" stroke="${PARCHMENT_BRIGHT}" stroke-width="1" stroke-linecap="round" />`,
        // Base rim
        `<path d="M7 25.4 Q16 28.4 25 25.4" fill="none" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linecap="round" />`,
      ].join('');
      break;

    case 'electronics':
      // Mid-century brass-pinned microchip & circuit trace die
      body = [
        // Gold pins left/right/top/bottom
        `<path d="M11 4.5 V8 M16 4.5 V8 M21 4.5 V8 M11 24 V27.5 M16 24 V27.5 M21 24 V27.5 M4.5 11 H8 M4.5 16 H8 M4.5 21 H8 M24 11 H27.5 M24 16 H27.5 M24 21 H27.5" stroke="${BRASS}" stroke-width="2" stroke-linecap="round" />`,
        // Ceramic package body
        `<rect x="7.5" y="7.5" width="17" height="17" rx="2.6" fill="#214652" stroke="${ESPRESSO}" stroke-width="1.3" />`,
        // Inner beveled silicon die
        `<rect x="11.2" y="11.2" width="9.6" height="9.6" rx="1.2" fill="#173038" stroke="${BRASS_LIGHT}" stroke-width="1.1" />`,
        // Brass circuit traces & glowing nodes
        `<path d="M16 11.2 V14.2 M16 17.8 V20.8 M11.2 16 H14.2 M17.8 16 H20.8" stroke="${BRASS}" stroke-width="1" stroke-linecap="round" />`,
        `<circle cx="16" cy="16" r="2.2" fill="${MAGLEV_GLOW}" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        `<circle cx="16" cy="16" r="0.9" fill="${PARCHMENT_BRIGHT}" />`,
        // Corner orientation pin-1 dot
        `<circle cx="9.8" cy="9.8" r="1" fill="${BRASS_LIGHT}" />`,
      ].join('');
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">${body}</svg>`;
}

/**
 * Crisp mid-century enamel bust icons for all 4 railway staff roles.
 */
export function getStaffIconSvg(role: StaffRole): string {
  let body: string;

  switch (role) {
    case 'engineer':
      // Striped rail cap, goggles, red bandana, shoulders
      body = [
        // Coveralls torso & red neckerchief
        `<path d="M5 27.5 C5 21.6 10 19.2 16 19.2 C22 19.2 27 21.6 27 27.5 Z" fill="#2F5269" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linejoin="round" />`,
        `<polygon points="11.5,20 16,24.5 20.5,20" fill="#D55E00" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,
        // Face silhouette
        `<circle cx="16" cy="15" r="5.6" fill="${PARCHMENT}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Engineer cap crown with vertical stripes
        `<path d="M8.6 12.2 Q9 6.2 16 6.2 Q23 6.2 23.4 12.2 Z" fill="#4C748F" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<line x1="12.5" y1="6.8" x2="12.5" y2="11.8" stroke="${PARCHMENT}" stroke-width="1" opacity="0.7" />`,
        `<line x1="16" y1="6.3" x2="16" y2="11.8" stroke="${PARCHMENT}" stroke-width="1" opacity="0.7" />`,
        `<line x1="19.5" y1="6.8" x2="19.5" y2="11.8" stroke="${PARCHMENT}" stroke-width="1" opacity="0.7" />`,
        // Cap brim
        `<path d="M7.6 12.2 H24.4 Q24.4 14 22 14 H10 Q7.6 14 7.6 12.2 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="1.1" />`,
        // Brass goggles perched on brow
        `<circle cx="13.2" cy="10.8" r="2.2" fill="${GLASS_SHINE}" stroke="${BRASS}" stroke-width="1.2" />`,
        `<circle cx="18.8" cy="10.8" r="2.2" fill="${GLASS_SHINE}" stroke="${BRASS}" stroke-width="1.2" />`,
        `<line x1="15.4" y1="10.8" x2="16.6" y2="10.8" stroke="${BRASS_DARK}" stroke-width="1.2" />`,
      ].join('');
      break;

    case 'mechanic':
      // Workshop beret/cap + prominent brass wrench beside bust
      body = [
        // Brass open-end wrench raised at right shoulder
        `<path d="M22.2 14.5 L22.2 24.5" stroke="${BRASS}" stroke-width="3.2" stroke-linecap="round" />`,
        `<path d="M22.2 14.5 L22.2 24.5" stroke="${ESPRESSO}" stroke-width="0.9" opacity="0.25" />`,
        `<path d="M19.8 11.4 A3.4 3.4 0 1 1 24.6 11.4 L23.5 12.6 L22.2 11.3 L20.9 12.6 Z" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1.1" stroke-linejoin="round" />`,
        // Slate overalls torso
        `<path d="M4.5 27.5 C4.5 21.8 9 19.2 14.5 19.2 C19.5 19.2 22.8 21.4 23.8 27.5 Z" fill="${SLATE_MID}" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linejoin="round" />`,
        `<line x1="10.5" y1="20" x2="10.5" y2="27" stroke="${BRASS_DARK}" stroke-width="1.3" />`,
        `<circle cx="10.5" cy="23.2" r="1.1" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="0.6" />`,
        // Head
        `<circle cx="14.2" cy="14.8" r="5.3" fill="${PARCHMENT}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Flat workshop cap tilted slightly
        `<path d="M8 11.5 Q9.2 6.8 15 6.8 Q20 6.8 21.2 10.2 L19.6 11.8 Z" fill="#5D4A38" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<path d="M7.6 11.6 H18.2 Q19.2 12.8 17.5 13 H8.4 Z" fill="${ESPRESSO}" />`,
      ].join('');
      break;

    case 'conductor':
      // Peaked official cap with brass badge, double-breasted coat, whistle lanyard
      body = [
        // Double-breasted navy-espresso coat
        `<path d="M5 27.5 C5 21.5 9.8 19.2 16 19.2 C22.2 19.2 27 21.5 27 27.5 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linejoin="round" />`,
        // Crisp shirt V + brass tie pin
        `<polygon points="12.5,19.4 16,25 19.5,19.4" fill="${PARCHMENT_BRIGHT}" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        `<line x1="16" y1="20.4" x2="16" y2="24.8" stroke="#9E2D1A" stroke-width="1.8" />`,
        // Brass jacket buttons
        `<circle cx="11.2" cy="23.2" r="1.05" fill="${BRASS_LIGHT}" />`,
        `<circle cx="20.8" cy="23.2" r="1.05" fill="${BRASS_LIGHT}" />`,
        `<circle cx="11.2" cy="25.8" r="1.05" fill="${BRASS_LIGHT}" />`,
        `<circle cx="20.8" cy="25.8" r="1.05" fill="${BRASS_LIGHT}" />`,
        // Head
        `<circle cx="16" cy="14.8" r="5.3" fill="${PARCHMENT}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Official conductor peaked cap with brass band & diamond crest
        `<path d="M7.2 10.2 Q16 5 24.8 10.2 L23 12.2 H9 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
        `<rect x="9.2" y="10.4" width="13.6" height="2" rx="0.5" fill="${BRASS}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
        `<path d="M8.8 12.4 H23.2 Q22.5 14.3 16 14.3 Q9.5 14.3 8.8 12.4 Z" fill="${ESPRESSO}" />`,
        `<polygon points="16,7.2 18,9.2 16,10.8 14,9.2" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="0.7" />`,
      ].join('');
      break;

    case 'dispatcher':
      // Radio headset cap + iconic green/brass dispatch semaphore paddle
      body = [
        // Dispatcher coat torso
        `<path d="M4.5 27.5 C4.5 21.8 8.8 19.2 14.2 19.2 C19.5 19.2 22.8 21.4 23.6 27.5 Z" fill="#4A3A2C" stroke="${ESPRESSO}" stroke-width="1.3" stroke-linejoin="round" />`,
        `<polygon points="11.4,19.4 14.2,23.2 17,19.4" fill="${PARCHMENT}" />`,
        `<line x1="14.2" y1="20.4" x2="14.2" y2="27.2" stroke="${BRASS}" stroke-width="1.2" />`,
        // Head
        `<circle cx="14.2" cy="14.8" r="5.2" fill="${PARCHMENT}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        // Visored rail dispatch cap
        `<path d="M8.2 11.4 Q9.2 6.8 14.2 6.8 Q19.2 6.8 20.2 11.4 Z" fill="#0072B2" stroke="${ESPRESSO}" stroke-width="1.2" />`,
        `<rect x="8.2" y="10.8" width="12.6" height="2" rx="0.6" fill="${ESPRESSO}" />`,
        // Radio headset earcup & boom mic
        `<rect x="18.2" y="12.8" width="2.8" height="4.4" rx="1.2" fill="${BRASS}" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        `<path d="M19.4 17.2 Q18 19 15.2 18.2" fill="none" stroke="${ESPRESSO}" stroke-width="1.1" stroke-linecap="round" />`,
        // Handheld circular brass-rimmed signal paddle (go disk)
        `<line x1="25" y1="14" x2="25" y2="27.5" stroke="${ESPRESSO}" stroke-width="1.8" stroke-linecap="round" />`,
        `<circle cx="25" cy="11.5" r="4.2" fill="#2A9D8F" stroke="${BRASS_LIGHT}" stroke-width="1.5" />`,
        `<circle cx="25" cy="11.5" r="4.9" fill="none" stroke="${ESPRESSO}" stroke-width="0.9" />`,
        `<circle cx="25" cy="11.5" r="1.4" fill="${PARCHMENT_BRIGHT}" />`,
      ].join('');
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">${body}</svg>`;
}

/**
 * Colorblind-safe geometric company emblem with crisp dark espresso outline.
 */
export function getCompanyBadgeSvg(
  symbol: 'diamond' | 'triangle' | 'square' | 'hexagon',
  color: string,
  size = 20,
): string {
  const s = safeSize(size, 20);
  const fill = escapeAttr(color || BRASS);
  let shape: string;

  switch (symbol) {
    case 'diamond':
      shape = [
        `<polygon points="12,2.2 21.8,12 12,21.8 2.2,12" fill="${fill}" stroke="${ESPRESSO}" stroke-width="2.2" stroke-linejoin="round" />`,
        `<polygon points="12,5.6 18.4,12 12,18.4 5.6,12" fill="none" stroke="${PARCHMENT}" stroke-opacity="0.58" stroke-width="1" stroke-linejoin="round" />`,
        `<circle cx="12" cy="12" r="1.6" fill="${PARCHMENT}" opacity="0.88" />`,
      ].join('');
      break;

    case 'triangle':
      shape = [
        `<polygon points="12,2.6 21.8,20.2 2.2,20.2" fill="${fill}" stroke="${ESPRESSO}" stroke-width="2.2" stroke-linejoin="round" />`,
        `<polygon points="12,6.8 17.8,17.8 6.2,17.8" fill="none" stroke="${PARCHMENT}" stroke-opacity="0.58" stroke-width="1" stroke-linejoin="round" />`,
        `<circle cx="12" cy="14.2" r="1.5" fill="${PARCHMENT}" opacity="0.88" />`,
      ].join('');
      break;

    case 'square':
      shape = [
        `<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="2.6" fill="${fill}" stroke="${ESPRESSO}" stroke-width="2.2" />`,
        `<rect x="6.2" y="6.2" width="11.6" height="11.6" rx="1.4" fill="none" stroke="${PARCHMENT}" stroke-opacity="0.58" stroke-width="1" />`,
        `<circle cx="12" cy="12" r="1.6" fill="${PARCHMENT}" opacity="0.88" />`,
      ].join('');
      break;

    case 'hexagon':
      shape = [
        `<polygon points="12,2.2 20.6,7.1 20.6,16.9 12,21.8 3.4,16.9 3.4,7.1" fill="${fill}" stroke="${ESPRESSO}" stroke-width="2.2" stroke-linejoin="round" />`,
        `<polygon points="12,5.6 17.6,8.8 17.6,15.2 12,18.4 6.4,15.2 6.4,8.8" fill="none" stroke="${PARCHMENT}" stroke-opacity="0.58" stroke-width="1" stroke-linejoin="round" />`,
        `<circle cx="12" cy="12" r="1.6" fill="${PARCHMENT}" opacity="0.88" />`,
      ].join('');
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${shape}</svg>`;
}

/**
 * Ornate vintage atlas compass rose with calibrated degree ring ticks and layered brass star points.
 */
export function getCompassRoseSvg(size = 120): string {
  const s = safeSize(size, 120);
  const cx = 80;
  const cy = 80;

  const ticks: string[] = [];
  for (let i = 0; i < 36; i++) {
    const angle = (i * Math.PI * 2) / 36 - Math.PI / 2;
    const isMajor = i % 9 === 0;
    const isMid = i % 3 === 0 && !isMajor;
    const rOuter = 61.5;
    const rInner = isMajor ? 53.5 : isMid ? 56 : 58;
    const x1 = (cx + Math.cos(angle) * rInner).toFixed(2);
    const y1 = (cy + Math.sin(angle) * rInner).toFixed(2);
    const x2 = (cx + Math.cos(angle) * rOuter).toFixed(2);
    const y2 = (cy + Math.sin(angle) * rOuter).toFixed(2);
    ticks.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${isMajor ? BRASS_LIGHT : BRASS_DARK}" stroke-width="${isMajor ? '1.8' : isMid ? '1.15' : '0.75'}" />`,
    );
  }

  const body = [
    // Subtle translucent atlas backing disc
    `<circle cx="${cx}" cy="${cy}" r="66" fill="${SLATE_DARK}" fill-opacity="0.22" stroke="${BRASS_DARK}" stroke-width="1.2" />`,
    // Calibrated double brass outer bezel
    `<circle cx="${cx}" cy="${cy}" r="62.5" fill="none" stroke="${ESPRESSO}" stroke-width="4.2" />`,
    `<circle cx="${cx}" cy="${cy}" r="62.5" fill="none" stroke="${BRASS}" stroke-width="2" />`,
    `<circle cx="${cx}" cy="${cy}" r="53.2" fill="none" stroke="${BRASS_DARK}" stroke-width="1" />`,
    `<circle cx="${cx}" cy="${cy}" r="42" fill="${PARCHMENT}" fill-opacity="0.1" stroke="${BRASS}" stroke-width="0.9" stroke-dasharray="3 2" />`,
    ticks.join(''),

    // Intercardinal star points (NE, SE, SW, NW) — split light/dark brass facets
    // NE
    `<polygon points="80,80 113,47 88,75" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,
    `<polygon points="80,80 113,47 85,88" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,
    // SE
    `<polygon points="80,80 113,113 85,88" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,
    `<polygon points="80,80 113,113 72,85" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,
    // SW
    `<polygon points="80,80 47,113 72,85" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,
    `<polygon points="80,80 47,113 75,72" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,
    // NW
    `<polygon points="80,80 47,47 75,72" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,
    `<polygon points="80,80 47,47 88,75" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1" stroke-linejoin="round" />`,

    // Major Cardinal Points (N highlighted with warm vermilion enamel facet!)
    // North
    `<polygon points="80,80 80,22 70.5,70.5" fill="#D55E00" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
    `<polygon points="80,80 80,22 89.5,70.5" fill="#F2963E" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
    // East
    `<polygon points="80,80 138,80 89.5,70.5" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
    `<polygon points="80,80 138,80 89.5,89.5" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
    // South
    `<polygon points="80,80 80,138 89.5,89.5" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
    `<polygon points="80,80 80,138 70.5,89.5" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
    // West
    `<polygon points="80,80 22,80 70.5,89.5" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,
    `<polygon points="80,80 22,80 70.5,70.5" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1.2" stroke-linejoin="round" />`,

    // Center brass boss medallion
    `<circle cx="${cx}" cy="${cy}" r="11" fill="${ESPRESSO}" stroke="${BRASS_LIGHT}" stroke-width="1.4" />`,
    `<circle cx="${cx}" cy="${cy}" r="6.8" fill="${BRASS}" />`,
    `<circle cx="${cx}" cy="${cy}" r="2.8" fill="${PARCHMENT_BRIGHT}" />`,

    // Cardinal vintage serif letters outside ring
    `<text x="80" y="13.5" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="14" font-weight="700" fill="${PARCHMENT}" stroke="${ESPRESSO}" stroke-width="2.6" paint-order="stroke">N</text>`,
    `<text x="80" y="155" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="12" font-weight="700" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="2.4" paint-order="stroke">S</text>`,
    `<text x="150" y="84.5" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="12" font-weight="700" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="2.4" paint-order="stroke">E</text>`,
    `<text x="10" y="84.5" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="12" font-weight="700" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="2.4" paint-order="stroke">W</text>`,
  ].join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="${s}" height="${s}" aria-hidden="true">${body}</svg>`;
}

const UI_ICON_INNER: Record<string, string> = {
  track:
    `<path d="M5 19 L14 4 M10 20 L19 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />` +
    `<path d="M12.2 6.8 L19.2 7.2 M10.2 10.2 L17.2 10.6 M8.1 13.6 L15.1 14 M6 17 L13 17.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />`,

  train:
    `<rect x="6" y="4" width="12" height="12.5" rx="3" fill="none" stroke="currentColor" stroke-width="1.9" />` +
    `<rect x="8.8" y="6.8" width="6.4" height="4.2" rx="0.8" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.2" />` +
    `<circle cx="9.2" cy="13.8" r="1.1" fill="currentColor" />` +
    `<circle cx="14.8" cy="13.8" r="1.1" fill="currentColor" />` +
    `<path d="M8.5 16.5 L6.2 20.5 M15.5 16.5 L17.8 20.5 M7.2 19 H16.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />`,

  market:
    `<path d="M12 4 V19 M7.5 19 H16.5 M5.5 8 H18.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />` +
    `<path d="M6.2 8 L4 13.5 H8.4 Z M17.8 8 L15.6 13.5 H20 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />` +
    `<circle cx="12" cy="5" r="1.3" fill="currentColor" />`,

  research:
    `<path d="M9.5 4.2 H14.5 M10.2 4.2 V9.4 L5.4 18.2 A1.8 1.8 0 0 0 7 20.8 H17 A1.8 1.8 0 0 0 18.6 18.2 L13.8 9.4 V4.2" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" />` +
    `<path d="M7.6 15.2 H16.4 L17.6 18.2 A1 1 0 0 1 16.7 19.6 H7.3 A1 1 0 0 1 6.4 18.2 Z" fill="currentColor" fill-opacity="0.28" />` +
    `<circle cx="11.2" cy="17" r="1" fill="currentColor" />` +
    `<circle cx="14.2" cy="13.2" r="0.9" fill="currentColor" />`,

  finance:
    `<path d="M4 9.5 L12 4.2 L20 9.5 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
    `<path d="M6.2 9.5 V17.2 M10 9.5 V17.2 M14 9.5 V17.2 M17.8 9.5 V17.2 M4 19.8 H20 M5 17.2 H19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />`,

  staff:
    `<circle cx="12" cy="11.8" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8" />` +
    `<path d="M6.2 20 C6.2 16.8 8.8 15.6 12 15.6 C15.2 15.6 17.8 16.8 17.8 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />` +
    `<path d="M7.6 8.2 Q12 3.8 16.4 8.2 Z M7 8.4 H17" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" />`,

  events:
    `<path d="M4.5 11.2 V14.6 H8.2 L16.2 18.4 V7.4 L8.2 11.2 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
    `<path d="M8.2 14.6 L9.6 19.2 H12 L10.8 15.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />` +
    `<path d="M18.6 10.2 C19.8 11.5 19.8 14.3 18.6 15.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />`,

  campaign:
    `<line x1="6.5" y1="3.8" x2="6.5" y2="20.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />` +
    `<path d="M6.5 4.8 L18.5 7.8 L14.5 10.6 L18.5 13.4 L6.5 13.4 Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" />`,

  trophy:
    `<path d="M7.5 4.5 H16.5 V10 A4.5 4.5 0 0 1 7.5 10 Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
    `<path d="M7.5 6.4 H5.2 A2 2 0 0 0 5.2 10.4 H7.5 M16.5 6.4 H18.8 A2 2 0 0 1 18.8 10.4 H16.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />` +
    `<path d="M12 14.5 V18.5 M8.4 19.6 H15.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />`,

  save:
    `<path d="M5 4.5 H16.2 L19.5 7.8 V19.5 H5 Z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
    `<rect x="8.2" y="4.5" width="7" height="4.8" fill="none" stroke="currentColor" stroke-width="1.5" />` +
    `<rect x="7.6" y="13" width="8.8" height="6.5" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.6" />`,

  settings:
    `<circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.9" />` +
    `<path d="M12 3.2 L13.4 5.8 L16.2 4.8 L16.2 7.8 L19.2 8.2 L17.6 10.8 L19.8 12.6 L17.2 14.2 L18.2 17 L15.2 17 L14.8 19.8 L12.2 18.4 L9.6 19.8 L9.2 17 L6.2 17 L7.2 14.2 L4.6 12.6 L6.8 10.8 L5.2 8.2 L8.2 7.8 L8.2 4.8 L11 5.8 Z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />`,

  pause:
    `<rect x="6.5" y="4.8" width="3.8" height="14.4" rx="1.2" fill="currentColor" />` +
    `<rect x="13.7" y="4.8" width="3.8" height="14.4" rx="1.2" fill="currentColor" />`,

  play:
    `<polygon points="7,4.6 19.2,12 7,19.4" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />`,

  ff2:
    `<polygon points="4.2,5.6 12.2,12 4.2,18.4" fill="currentColor" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round" />` +
    `<polygon points="12.2,5.6 20.2,12 12.2,18.4" fill="currentColor" stroke="currentColor" stroke-width="0.9" stroke-linejoin="round" />`,

  ff4:
    `<polygon points="2.8,6.2 9.2,12 2.8,17.8" fill="currentColor" />` +
    `<polygon points="8.8,6.2 15.2,12 8.8,17.8" fill="currentColor" />` +
    `<polygon points="14.8,6.2 21.2,12 14.8,17.8" fill="currentColor" />`,

  bridge:
    `<path d="M3 10 H21 M3.8 16.5 V10 M20.2 16.5 V10 M6.2 16.5 A2.8 2.8 0 0 1 11.8 16.5 M12.2 16.5 A2.8 2.8 0 0 1 17.8 16.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />` +
    `<path d="M3 19.2 Q6 17.4 9 19.2 T15 19.2 T21 19.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />`,

  tunnel:
    `<path d="M3 19 L9.8 5.8 L14.2 5.8 L21 19 Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
    `<path d="M8.6 19 V14.2 A3.4 3.4 0 0 1 15.4 14.2 V19" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />` +
    `<path d="M6.8 19 H17.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />`,

  sea:
    `<path d="M3 9 C5.5 6.8 8 6.8 10.5 9 C13 11.2 15.5 11.2 18 9 C19.2 7.8 20.2 7.5 21 7.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />` +
    `<path d="M3 13.6 C5.5 11.4 8 11.4 10.5 13.6 C13 15.8 15.5 15.8 18 13.6 C19.2 12.4 20.2 12.1 21 12.4" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />` +
    `<path d="M3 18.2 C5.5 16 8 16 10.5 18.2 C13 20.4 15.5 20.4 18 18.2 C19.2 17 20.2 16.7 21 17" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />`,

  wrench:
    `<path d="M14.7 6.3 A4.6 4.6 0 0 0 9.6 12.8 L4.4 18 A1.6 1.6 0 0 0 6.6 20.2 L11.8 15 A4.6 4.6 0 0 0 18.3 9.9 L15.6 12.6 L12.4 9.4 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />`,

  coin:
    `<circle cx="12" cy="12" r="8.4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.9" />` +
    `<circle cx="12" cy="12" r="5.6" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2 1.8" />` +
    `<path d="M12 7.4 V16.6 M14.2 9.4 C13.5 8.5 10.2 8.5 10 10.2 C9.8 12.2 14.3 11.8 14.1 14 C13.9 15.6 10.4 15.8 9.6 14.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />`,

  users:
    `<circle cx="9.2" cy="8.5" r="3" fill="none" stroke="currentColor" stroke-width="1.8" />` +
    `<path d="M4.2 19 C4.2 15.6 6.5 14 9.2 14 C12 14 14.2 15.6 14.2 19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />` +
    `<circle cx="15.8" cy="9.4" r="2.4" fill="none" stroke="currentColor" stroke-width="1.7" />` +
    `<path d="M15.8 14.2 C18.2 14.2 20 15.7 20 18.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />`,

  clock:
    `<circle cx="12" cy="12.8" r="7.8" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.9" />` +
    `<path d="M10 3.2 H14 M12 3.2 V5 M12 8.4 V13 L15.4 14.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />`,

  globe:
    `<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.85" />` +
    `<ellipse cx="12" cy="12" rx="4" ry="8.5" fill="none" stroke="currentColor" stroke-width="1.4" />` +
    `<line x1="3.8" y1="9.2" x2="20.2" y2="9.2" stroke="currentColor" stroke-width="1.35" />` +
    `<line x1="3.8" y1="14.8" x2="20.2" y2="14.8" stroke="currentColor" stroke-width="1.35" />`,

  volume:
    `<path d="M4.2 9.5 H8.2 L13 5.2 V18.8 L8.2 14.5 H4.2 Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" />` +
    `<path d="M16 9.2 C17.6 10.6 17.6 13.4 16 14.8 M18.5 6.8 C21.2 9.4 21.2 14.6 18.5 17.2" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />`,

  mute:
    `<path d="M4.2 9.5 H8.2 L13 5.2 V18.8 L8.2 14.5 H4.2 Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" />` +
    `<path d="M16 9.2 L20.6 14.8 M20.6 9.2 L16 14.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />`,

  help:
    `<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="1.85" />` +
    `<path d="M9.6 9.4 A2.6 2.6 0 1 1 14 11.4 C13.2 12.1 12 12.6 12 14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />` +
    `<circle cx="12" cy="16.9" r="1.1" fill="currentColor" />`,

  close:
    `<path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />`,

  plus:
    `<path d="M12 5 V19 M5 12 H19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />`,

  minus:
    `<path d="M5 12 H19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />`,

  lock:
    `<rect x="5.5" y="10.8" width="13" height="9.4" rx="2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85" />` +
    `<path d="M8.4 10.8 V8 A3.6 3.6 0 0 1 15.6 8 V10.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />` +
    `<circle cx="12" cy="15.2" r="1.4" fill="currentColor" />`,

  check:
    `<path d="M4.8 12.6 L9.6 17.4 L19.4 6.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`,

  warning:
    `<path d="M12 4 L20.8 19.2 H3.2 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" />` +
    `<line x1="12" y1="9.6" x2="12" y2="14.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" />` +
    `<circle cx="12" cy="16.8" r="1" fill="currentColor" />`,

  sparkle:
    `<path d="M12 3.2 L13.8 9.2 L19.8 11 L13.8 12.8 L12 18.8 L10.2 12.8 L4.2 11 L10.2 9.2 Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />` +
    `<path d="M18.6 15.2 L19.4 17.4 L21.6 18.2 L19.4 19 L18.6 21.2 L17.8 19 L15.6 18.2 L17.8 17.4 Z" fill="currentColor" />`,

  crown:
    `<path d="M4 17.6 L3.2 7.8 L8.4 12 L12 5.4 L15.6 12 L20.8 7.8 L20 17.6 Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
    `<line x1="4.8" y1="20" x2="19.2" y2="20" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />`,

  compass:
    `<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="1.85" />` +
    `<polygon points="15.8,8.2 13.6,13.6 8.2,15.8 10.4,10.4" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />` +
    `<circle cx="12" cy="12" r="1" fill="currentColor" />`,

  bolt:
    `<polygon points="13.4,3.2 5.6,13.2 11.4,13.2 10.4,20.8 18.4,10.6 12.6,10.6" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />`,

  shield:
    `<path d="M12 3.5 L19.2 6.4 V12 C19.2 16.5 15.8 19.6 12 20.8 C8.2 19.6 4.8 16.5 4.8 12 V6.4 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" />` +
    `<path d="M12 6.6 V18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.65" />`,

  star:
    `<polygon points="12,3.4 14.6,8.8 20.6,9.6 16.2,13.8 17.3,19.8 12,16.9 6.7,19.8 7.8,13.8 3.4,9.6 9.4,8.8" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />`,

  chart:
    `<path d="M4.2 5 V19.2 H20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" />` +
    `<path d="M6.8 15.6 L11 11.2 L14.4 13.6 L19 7.8" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" />` +
    `<circle cx="11" cy="11.2" r="1.2" fill="currentColor" />` +
    `<circle cx="19" cy="7.8" r="1.2" fill="currentColor" />`,

  sun:
    `<circle cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.85" />` +
    `<path d="M12 3.2 V5.5 M12 18.5 V20.8 M3.2 12 H5.5 M18.5 12 H20.8 M5.8 5.8 L7.4 7.4 M16.6 16.6 L18.2 18.2 M18.2 5.8 L16.6 7.4 M7.4 16.6 L5.8 18.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />`,

  moon:
    `<path d="M15.4 4.8 A7.6 7.6 0 1 0 19.2 16.2 A6.2 6.2 0 0 1 15.4 4.8 Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" />` +
    `<circle cx="17.8" cy="7.2" r="1" fill="currentColor" />`,

  cloud:
    `<path d="M7.2 18.4 H17.4 A3.8 3.8 0 0 0 17.8 10.8 A5.2 5.2 0 0 0 8.2 9.2 A4.2 4.2 0 0 0 7.2 18.4 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" />`,

  map:
    `<path d="M3.8 6.4 L9 4.2 L15 6.8 L20.2 4.4 V17.6 L15 19.8 L9 17.2 L3.8 19.4 Z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
    `<line x1="9" y1="4.2" x2="9" y2="17.2" stroke="currentColor" stroke-width="1.4" />` +
    `<line x1="15" y1="6.8" x2="15" y2="19.8" stroke="currentColor" stroke-width="1.4" />`,

  route:
    `<circle cx="6.2" cy="17.2" r="2.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8" />` +
    `<circle cx="17.8" cy="6.8" r="2.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8" />` +
    `<path d="M8.6 17.2 C13.5 17.2 10.5 6.8 15.4 6.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-dasharray="2.5 2" stroke-linecap="round" />`,

  station:
    `<path d="M3.8 10.2 L12 4.4 L20.2 10.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" />` +
    `<path d="M5.6 10.2 V19.6 H18.4 V10.2" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
    `<circle cx="12" cy="9.6" r="1.6" fill="currentColor" />` +
    `<path d="M9.4 19.6 V15.8 A2.6 2.6 0 0 1 14.6 15.8 V19.6" fill="none" stroke="currentColor" stroke-width="1.7" />`,

  refresh:
    `<path d="M19.2 10 A7.5 7.5 0 0 0 6.8 6.8 L4.6 9 M4.8 14 A7.5 7.5 0 0 0 17.2 17.2 L19.4 15" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" />` +
    `<path d="M4.6 5 V9 H8.6 M19.4 19 V15 H15.4" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" />`,

  lgv:
    `<path d="M3.2 15.2 H15.2 C18.5 15.2 20.6 13.6 21.4 11.4 C19.8 8.4 16.5 6.8 12.6 6.8 H3.2" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />` +
    `<path d="M11.6 9.2 L17.6 11.4 H11.6 Z" fill="currentColor" />` +
    `<path d="M2.8 18.6 H21.2 M5.4 12.4 H9.6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />`,

  speed:
    `<path d="M3.5 7.2 H12.5 M2.8 12 H15.4 M4.6 16.8 H11.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />` +
    `<path d="M14.4 6.2 L20.4 12 L14.4 17.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`,

  gauge:
    `<path d="M4.6 17.4 A8.5 8.5 0 1 1 19.4 17.4" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />` +
    `<path d="M12 5.6 V7.6 M6.6 10.6 L8.1 11.6 M17.4 10.6 L15.9 11.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />` +
    `<line x1="12" y1="15.2" x2="16.4" y2="9.8" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" />` +
    `<circle cx="12" cy="15.4" r="1.7" fill="currentColor" />`,
};

const DEFAULT_UI_ICON =
  `<polygon points="12,4 20,12 12,20 4,12" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />` +
  `<circle cx="12" cy="12" r="2" fill="currentColor" />`;

/**
 * Clean iconography for HUD buttons, tabs, badges, and dialogs.
 * Uses currentColor so icons harmonize on both parchment and dark slate surfaces.
 */
export function getUiIconSvg(name: string): string {
  const inner = UI_ICON_INNER[name] ?? DEFAULT_UI_ICON;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${inner}</svg>`;
}

/**
 * Scalloped medallion SVG wrapping the matching UI icon with unlocked brass or dormant slate finish.
 */
export function getAchievementIconSvg(icon: string, unlocked: boolean): string {
  const outerRim = unlocked ? BRASS : '#4E5B64';
  const rimHighlight = unlocked ? BRASS_LIGHT : '#6B7A85';
  const rimShadow = unlocked ? BRASS_DEEP : '#2F3B43';
  const discFill = unlocked ? SLATE_DARK : '#263037';
  const ringStroke = unlocked ? PARCHMENT : '#5A6770';
  const iconColor = unlocked ? '#FBE39E' : '#7E8C96';
  const innerIcon = UI_ICON_INNER[icon] ?? UI_ICON_INNER.trophy;

  // 16-point scalloped medallion outer edge
  const pts: string[] = [];
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI * 2) / 32;
    const r = i % 2 === 0 ? 22 : 20.1;
    pts.push(`${(24 + Math.cos(a) * r).toFixed(2)},${(24 + Math.sin(a) * r).toFixed(2)}`);
  }

  const body = [
    `<polygon points="${pts.join(' ')}" fill="${outerRim}" stroke="${ESPRESSO_DEEP}" stroke-width="1.4" stroke-linejoin="round" />`,
    // Upper arc gleam + lower bronze bevel
    `<path d="M9.5 11.5 A17 17 0 0 1 38.5 11.5" fill="none" stroke="${rimHighlight}" stroke-width="1.7" stroke-linecap="round" opacity="${unlocked ? '0.9' : '0.45'}" />`,
    `<path d="M9.5 36.5 A17 17 0 0 0 38.5 36.5" fill="none" stroke="${rimShadow}" stroke-width="1.7" stroke-linecap="round" />`,
    // Inner enamel medallion disc
    `<circle cx="24" cy="24" r="16.5" fill="${discFill}" stroke="${ESPRESSO_DEEP}" stroke-width="1.2" />`,
    `<circle cx="24" cy="24" r="14.2" fill="none" stroke="${ringStroke}" stroke-width="0.9" stroke-opacity="${unlocked ? '0.72' : '0.35'}" ${unlocked ? '' : 'stroke-dasharray="2.4 2"'} />`,
    // Subtle diagonal enamel sheen on unlocked medals
    unlocked
      ? `<path d="M12.2 14 A14.5 14.5 0 0 1 31.4 10.6 L11.4 30.6 A14.5 14.5 0 0 1 12.2 14 Z" fill="${PARCHMENT}" opacity="0.09" />`
      : '',
    // Centered UI icon glyph
    `<g transform="translate(13.2 13.2) scale(0.9)" color="${iconColor}">${innerIcon}</g>`,
    // Top & bottom medallion star rivets
    `<circle cx="24" cy="4.4" r="1.25" fill="${unlocked ? PARCHMENT_BRIGHT : '#6B7A85'}" stroke="${ESPRESSO_DEEP}" stroke-width="0.5" />`,
    `<circle cx="24" cy="43.6" r="1.25" fill="${unlocked ? rimShadow : '#3E4B54'}" stroke="${ESPRESSO_DEEP}" stroke-width="0.5" />`,
  ].join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">${body}</svg>`;
}

/**
 * Handsome Rail Empire emblem logo: winged brass locomotive wheel, crossed rails, and enamel title banner.
 */
export function getLogoSvg(): string {
  const cx = 210;
  const cy = 42;

  const wheelSpokes: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const x2 = (cx + Math.cos(a) * 23).toFixed(2);
    const y2 = (cy + Math.sin(a) * 23).toFixed(2);
    wheelSpokes.push(`<line x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" stroke="${BRASS}" stroke-width="2.4" />`);
  }

  const body = [
    // Subtle crossed atlas track rails peeking behind crest
    `<path d="M132 10 L288 74 M288 10 L132 74" stroke="${BRASS_DEEP}" stroke-width="5" stroke-linecap="round" opacity="0.35" />`,
    `<path d="M132 10 L288 74 M288 10 L132 74" stroke="${BRASS_LIGHT}" stroke-width="1.4" stroke-linecap="round" opacity="0.45" />`,

    // Symmetrical Art Deco / mid-century brass wings
    // Left wing layers
    `<path d="M180 34 C144 26 98 20 56 26 C82 36 106 40 132 42 C102 44 82 47 70 52 C100 56 130 55 154 53 C124 58 106 62 96 66 C128 67 160 63 184 56 Z" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="2" stroke-linejoin="round" />`,
    `<path d="M178 35 C144 28 104 23 68 27 C94 35 124 38 176 42 Z" fill="${BRASS_LIGHT}" opacity="0.95" />`,
    `<path d="M178 44 C144 43 112 45 84 51 C116 52 146 50 179 48 Z" fill="${BRASS}" />`,
    `<path d="M180 51 C154 54 128 58 108 63 C136 62 160 59 182 55 Z" fill="${BRASS_LIGHT}" opacity="0.72" />`,

    // Right wing layers
    `<path d="M240 34 C276 26 322 20 364 26 C338 36 314 40 288 42 C318 44 338 47 350 52 C320 56 290 55 266 53 C296 58 314 62 324 66 C292 67 260 63 236 56 Z" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="2" stroke-linejoin="round" />`,
    `<path d="M242 35 C276 28 316 23 352 27 C326 35 296 38 244 42 Z" fill="${BRASS_LIGHT}" opacity="0.95" />`,
    `<path d="M242 44 C276 43 308 45 336 51 C304 52 274 50 241 48 Z" fill="${BRASS}" />`,
    `<path d="M240 51 C266 54 292 58 312 63 C284 62 260 59 238 55 Z" fill="${BRASS_LIGHT}" opacity="0.72" />`,

    // Heavy locomotive driving wheel crest
    `<circle cx="${cx}" cy="${cy}" r="30.5" fill="${ESPRESSO}" stroke="${ESPRESSO_DEEP}" stroke-width="2" />`,
    `<circle cx="${cx}" cy="${cy}" r="27" fill="none" stroke="${BRASS_LIGHT}" stroke-width="3.2" />`,
    `<circle cx="${cx}" cy="${cy}" r="23.5" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="1.2" />`,
    // Cast counterweight crescent on bottom rim
    `<path d="M191 53.5 A22.5 22.5 0 0 0 229 53.5 L224 47 A16 16 0 0 1 196 47 Z" fill="${BRASS_DARK}" stroke="${ESPRESSO}" stroke-width="0.9" />`,
    wheelSpokes.join(''),
    // Center axle boss + parchment highlight shine
    `<circle cx="${cx}" cy="${cy}" r="8.2" fill="${BRASS}" stroke="${ESPRESSO}" stroke-width="1.5" />`,
    `<circle cx="${cx}" cy="${cy}" r="4.4" fill="${PARCHMENT_BRIGHT}" stroke="${BRASS_DEEP}" stroke-width="0.9" />`,
    `<path d="M191 22 A28 28 0 0 1 229 22" fill="none" stroke="${PARCHMENT_BRIGHT}" stroke-width="1.8" stroke-linecap="round" opacity="0.65" />`,

    // Ribbon banner tails behind main title plaque
    `<polygon points="48,78 72,78 72,114 48,114 62,96" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1.8" stroke-linejoin="round" />`,
    `<polygon points="372,78 348,78 348,114 372,114 358,96" fill="${BRASS_DEEP}" stroke="${ESPRESSO}" stroke-width="1.8" stroke-linejoin="round" />`,

    // Main enamel title plaque
    `<path d="M72 68 H348 L356 76 V108 L348 116 H72 L64 108 V76 Z" fill="${SLATE_DARK}" stroke="${ESPRESSO}" stroke-width="2.6" stroke-linejoin="round" />`,
    `<path d="M75.5 72 H344.5 L351.5 78.5 V105.5 L344.5 112 H75.5 L68.5 105.5 V78.5 Z" fill="none" stroke="${BRASS}" stroke-width="2" stroke-linejoin="round" />`,
    `<line x1="80" y1="75.5" x2="340" y2="75.5" stroke="${PARCHMENT}" stroke-width="0.8" opacity="0.32" />`,

    // Corner brass rivets on plaque
    `<circle cx="78" cy="92" r="2.6" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
    `<circle cx="342" cy="92" r="2.6" fill="${BRASS_LIGHT}" stroke="${ESPRESSO}" stroke-width="0.8" />`,

    // Bold engraved serif lettering
    `<text x="210" y="99" text-anchor="middle" font-family="Georgia, 'Palatino Linotype', 'Book Antiqua', serif" font-size="31" font-weight="700" letter-spacing="4.2" fill="${ESPRESSO_DEEP}">RAIL EMPIRE</text>`,
    `<text x="210" y="97.2" text-anchor="middle" font-family="Georgia, 'Palatino Linotype', 'Book Antiqua', serif" font-size="31" font-weight="700" letter-spacing="4.2" fill="${PARCHMENT_BRIGHT}">RAIL EMPIRE</text>`,

    // Subtle brass heritage footer tag
    `<polygon points="122,121 126,124 122,127 118,124" fill="${BRASS}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
    `<polygon points="298,121 302,124 298,127 294,124" fill="${BRASS}" stroke="${ESPRESSO}" stroke-width="0.8" />`,
    `<line x1="64" y1="124" x2="112" y2="124" stroke="${BRASS_DARK}" stroke-width="1.3" stroke-linecap="round" />`,
    `<line x1="308" y1="124" x2="356" y2="124" stroke="${BRASS_DARK}" stroke-width="1.3" stroke-linecap="round" />`,
    `<text x="210" y="127.5" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="9.2" font-weight="700" letter-spacing="2.8" fill="#7A5210">FRANCE · LGV &amp; TER</text>`,
  ].join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 132" width="420" height="132" aria-hidden="true">${body}</svg>`;
}
