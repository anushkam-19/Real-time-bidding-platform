import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { demoCatalog } from '../server/src/demo-catalog.js';

const output = path.resolve(import.meta.dirname, '../client/public/demo-items');
await mkdir(output, { recursive: true });

const palettes = [
  ['#263c40', '#d9b56d', '#e6d7b6'], ['#203f55', '#7db3c4', '#dcecf0'],
  ['#41342e', '#bd8b60', '#edddc5'], ['#343a32', '#b39b6d', '#e8dfc5'],
  ['#2a2d4b', '#c6a4bb', '#e8dce8'], ['#66452d', '#e0aa60', '#f3e1bd'],
  ['#3f4e48', '#c9a88d', '#e6d9bf'], ['#5d4d39', '#c8a774', '#e9dfc5'],
  ['#4a382e', '#c17d54', '#eddbc1'], ['#383c34', '#bcae82', '#e6dec8'],
  ['#315263', '#93b7c3', '#e0ebea'], ['#25463f', '#a6bf9b', '#e6e8ce'],
  ['#47372f', '#bd9681', '#ecdecf'], ['#394b4b', '#abbc9c', '#e0e8d2'],
  ['#273b55', '#a8b9ca', '#dfebee'], ['#493247', '#c49ab9', '#ecdeea'],
  ['#263c53', '#9db0c9', '#dce5eb'], ['#6c4a32', '#d9ae77', '#f2dfbc'],
  ['#3d4445', '#abc0bf', '#e3e9e3'], ['#4c3d30', '#b99c6d', '#e9dfc8']
];

function art(key, dark, light) {
  const stroke = `stroke="${dark}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"`;
  const fill = `fill="${light}" ${stroke}`;
  switch (key) {
    case 'starwheel-compass': return `<circle cx="400" cy="255" r="127" ${fill}/><circle cx="400" cy="255" r="95" fill="none" ${stroke}/><path d="M400 105v30M400 375v30M250 255h30M520 255h30" ${stroke}/><path d="M400 147l30 78 80 30-80 30-30 78-30-78-80-30 80-30z" fill="${dark}"/><circle cx="400" cy="255" r="17" fill="${light}"/>`;
    case 'indigo-apothecary': return `<path d="M365 122h70v44l-13 13v28c75 28 94 65 94 131v29c0 27-18 43-45 43H329c-27 0-45-16-45-43v-29c0-66 19-103 94-131v-28l-13-13z" ${fill}/><path d="M355 122h90M310 330h180M345 365h110" ${stroke}/><path d="M373 91h54v31h-54z" fill="${dark}"/>`;
    case 'walnut-radio': return `<rect x="230" y="163" width="340" height="205" rx="35" ${fill}/><rect x="260" y="189" width="205" height="142" rx="15" fill="none" ${stroke}/><path d="M285 211v98M320 211v98M355 211v98M390 211v98M425 211v98" ${stroke}/><circle cx="510" cy="235" r="27" fill="${dark}"/><circle cx="510" cy="310" r="19" fill="${dark}"/><path d="M260 368v25M540 368v25" ${stroke}/>`;
    case 'desk-metronome': return `<path d="M340 141h120l53 240H287z" ${fill}/><path d="M400 187l70 133M400 187l-22 123" ${stroke}/><circle cx="400" cy="186" r="14" fill="${dark}"/><rect x="270" y="381" width="260" height="29" rx="8" fill="${dark}"/>`;
    case 'moon-trinket-box': return `<rect x="260" y="247" width="280" height="150" rx="25" ${fill}/><path d="M260 247q140-125 280 0z" ${fill}/><path d="M410 148a53 53 0 1 0 46 83 55 55 0 1 1-46-83" fill="${dark}"/><path d="M285 295h230" ${stroke}/><circle cx="400" cy="310" r="12" fill="${dark}"/>`;
    case 'amber-goblet': return `<path d="M310 140h180c-5 126-35 178-90 178s-85-52-90-178z" ${fill}/><path d="M400 318v73M330 393h140M340 215h120" ${stroke}/><path d="M330 180q70 33 140 0" fill="none" ${stroke}/>`;
    case 'field-journal': return `<rect x="270" y="127" width="260" height="273" rx="10" ${fill}/><path d="M320 127v273M350 164h135M350 202h95M350 240h125M350 278h80" ${stroke}/><path d="M270 210h50M270 315h50" ${stroke}/>`;
    case 'rattan-basket': return `<path d="M260 216h280l-25 170H285z" ${fill}/><path d="M300 217q0-125 100-125t100 125" fill="none" ${stroke}/><path d="M280 258h240M275 301h250M287 343h226M330 218v165M400 218v166M470 218v165" ${stroke}/>`;
    case 'copper-kettle': return `<path d="M265 271q3-102 135-102t135 102l-24 104H289z" ${fill}/><path d="M365 169v-28h70v28M338 140h124M532 243q85-15 88 36l-86 15M265 250q-89-65-96 28 5 45 96 41" fill="none" ${stroke}/><path d="M280 375h240" ${stroke}/>`;
    case 'travel-chess': return `<rect x="261" y="162" width="278" height="230" rx="12" ${fill}/>${Array.from({length: 6}, (_,r) => Array.from({length: 6}, (_,c) => (r+c)%2 ? `<rect x="${283+c*39}" y="${182+r*31}" width="39" height="31" fill="${dark}" opacity=".55"/>` : '').join('')).join('')}<path d="M318 165v-30M482 165v-30" ${stroke}/><circle cx="342" cy="245" r="16" fill="${light}"/><path d="M445 305l-13-45h35l-13 45z" fill="${light}"/>`;
    case 'bluebird-teapot': return `<ellipse cx="400" cy="283" rx="130" ry="105" ${fill}/><path d="M312 197h176M356 175q44-42 88 0M520 247q98-42 111 22-40 42-103 50M272 238q-92-28-95 48 2 61 100 53" fill="none" ${stroke}/><path d="M392 145q20-40 56-14-12 28-56 30z" fill="${dark}"/>`;
    case 'green-desk-lamp': return `<path d="M293 170h214l-37 96H330z" ${fill}/><path d="M400 266v111M340 379h120M385 144h30M399 119v25" ${stroke}/><ellipse cx="400" cy="396" rx="112" ry="22" fill="${dark}"/>`;
    case 'camera-case': return `<rect x="258" y="176" width="284" height="220" rx="30" ${fill}/><path d="M258 255q142 75 284 0M330 175q0-76 70-76t70 76M370 286h60v43h-60z" fill="none" ${stroke}/><path d="M290 333h220" ${stroke}/>`;
    case 'market-tote': return `<path d="M270 204h260l-24 194H294z" ${fill}/><path d="M330 204v-35q0-64 70-64t70 64v35M320 246v115M365 246v115M410 246v115M455 246v115M500 246v115" fill="none" ${stroke}/>`;
    case 'space-toy': return `<circle cx="400" cy="175" r="77" ${fill}/><rect x="316" y="260" width="168" height="132" rx="25" ${fill}/><path d="M315 292h-58v75M485 292h58v75M360 392v30M440 392v30M400 98V68M386 68h28" fill="none" ${stroke}/><circle cx="370" cy="167" r="12" fill="${dark}"/><circle cx="430" cy="167" r="12" fill="${dark}"/><path d="M370 210q30 26 60 0" fill="none" ${stroke}/>`;
    case 'jewelry-roll': return `<rect x="254" y="156" width="292" height="224" rx="28" ${fill}/><path d="M320 156v224M390 156v224M460 156v224M254 265h292M546 255q56-10 63 40-10 47-63 35" fill="none" ${stroke}/><circle cx="355" cy="207" r="16" fill="${dark}"/><circle cx="425" cy="207" r="16" fill="${dark}"/>`;
    case 'celestial-map': return `<rect x="268" y="120" width="264" height="288" ${fill}/><circle cx="400" cy="260" r="91" fill="none" ${stroke}/><path d="M400 169v182M309 260h182M325 205l150 110M325 315l150-110" ${stroke}/><circle cx="355" cy="221" r="9" fill="${dark}"/><circle cx="445" cy="306" r="9" fill="${dark}"/><circle cx="463" cy="221" r="9" fill="${dark}"/>`;
    case 'ceramic-vase': return `<path d="M330 126h140v45q-60 36-34 71 48 66 34 137-9 37-70 37t-70-37q-14-71 34-137 26-35-34-71z" ${fill}/><path d="M330 126h140M349 293q50-54 102 0M345 343q55 44 110 0" fill="none" ${stroke}/>`;
    case 'sewing-miniature': return `<path d="M270 300h70v-102q0-45 50-45h95v65h-86v82h120v62H270z" ${fill}/><circle cx="485" cy="187" r="45" fill="none" ${stroke}/><path d="M370 231v102M352 333h36M280 365h255M400 220h93" ${stroke}/>`;
    case 'letterpress-tray': return `<rect x="255" y="135" width="290" height="268" rx="8" ${fill}/><path d="M327 135v268M400 135v268M473 135v268M255 202h290M255 269h290M255 336h290" ${stroke}/><text x="275" y="190" font-size="39" fill="${dark}" font-family="Georgia">A</text><text x="348" y="256" font-size="39" fill="${dark}" font-family="Georgia">B</text><text x="422" y="324" font-size="39" fill="${dark}" font-family="Georgia">C</text>`;
    default: throw new Error(`Missing illustration: ${key}`);
  }
}

for (const [index, item] of demoCatalog.entries()) {
  const [dark, accent, paper] = palettes[index];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560" role="img" aria-label="Illustration of ${item.title}">
    <defs><linearGradient id="background" x2="1" y2="1"><stop stop-color="${paper}"/><stop offset="1" stop-color="${accent}"/></linearGradient></defs>
    <rect width="800" height="560" fill="url(#background)"/>
    <circle cx="680" cy="85" r="165" fill="#fff" opacity=".16"/><circle cx="105" cy="440" r="130" fill="#fff" opacity=".13"/>
    <rect x="26" y="24" width="748" height="512" rx="18" fill="none" stroke="${dark}" opacity=".35" stroke-width="2"/>
    <text x="54" y="65" font-family="Arial,sans-serif" font-size="17" font-weight="bold" letter-spacing="4" fill="${dark}">GOING, GOING · DEMO</text>
    <g>${art(item.key, dark, accent)}</g>
    <text x="54" y="476" font-family="Georgia,serif" font-size="37" fill="${dark}">${item.title}</text>
    <text x="55" y="510" font-family="Arial,sans-serif" font-size="15" letter-spacing="3" fill="${dark}">${item.category.toUpperCase()} · FICTIONAL ITEM</text>
  </svg>`;
  await writeFile(path.join(output, `${item.key}.svg`), svg);
}

console.log(`Generated ${demoCatalog.length} original demo illustrations.`);
