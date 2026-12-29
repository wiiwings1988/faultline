import {humanCrest} from '../human-crest.mjs'

// Shared stamp dies, authored on a 24 × 24 grid. The instruments use these
// silhouettes in buttons as well as the large non-animated inspection screen.
const symbols: Record<string, string> = {
  logo: humanCrest.hud,
  goldCoins: '<g stroke="#ffc553" stroke-width=".9"><path fill="#a96217" d="M2 8h13v10c0 4-13 4-13 0Z"/><ellipse fill="#ffe593" cx="8.5" cy="8" rx="6.5" ry="3"/><path d="M2 11q6 5 13 0M2 14q6 5 13 0M2 17q6 5 13 0"/><circle fill="#e69c24" cx="16" cy="14" r="6.5"/><path fill="#ffedac" d="m16 10 3 4-3 4-3-4Z"/></g>',
  lumber: '<g stroke="#65351a" stroke-width="1"><path fill="#b27540" d="m2 14 11-10 6 2 3 5-10 10-7-1Z"/><path stroke="#ffce88" d="m7 14 10-9m-6 11 9-9"/><circle fill="#ffda9b" cx="6" cy="16" r="4"/><circle fill="#e6ac60" cx="12" cy="18" r="3.5"/><circle fill="#ffdb8a" cx="10" cy="12" r="3"/><path fill="#4d904e" stroke="#9ace79" d="M9 8Q6 1 2 3q0 6 7 5Z"/></g>',
  food: '<path stroke="#ffc16d" fill="#bd642b" d="M7 16C2 6 17-1 21 6c5 9-9 12-14 10Z"/><path stroke="#fff1c5" d="m8 16-4 4m-2-2 4 4M11 7l3-1"/>',
  // Inherit the sampled sky colour from the clock. Each silhouette is
  // distinct even when the weather desaturates the light.
  dawn: '<path d="M2 16h20M5 20h14M7 16a5 5 0 0 1 10 0M12 8V2m-3 3 3-3 3 3M3 9l2 2M21 9l-2 2"/>',
  sunrise: '<circle cx="14" cy="9" r="4" fill="currentColor" fill-opacity=".48"/><path d="M14 1v1M7 3l1 1M21 3l-1 1M6 9h1M21 9h1M2 15h10M5 19h14M16 15h6"/>',
  daylight: '<circle cx="12" cy="12" r="5" fill="currentColor" fill-opacity=".75"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  sunset: '<path fill="currentColor" fill-opacity=".75" d="M5 16a7 7 0 0 1 14 0Z"/><path d="M2 16h20M5 20h14M12 2v4M9.5 4 12 6.5 14.5 4M3 7l2 2M21 7l-2 2"/>',
  nightfall: '<path d="M13 3A8 8 0 1 0 21 14 9 9 0 0 1 13 3Z" fill="currentColor" fill-opacity=".42"/><path d="M19 3v5m-2.5-2.5h5M3 21h15"/>',
  moonlight: '<circle cx="10" cy="14" r="7.5" fill="currentColor" fill-opacity=".82"/><path d="M18 1v6M15 4h6M21 10v3m-1.5-1.5h3"/><path stroke="#24335b" stroke-opacity=".65" d="M6 13v1m3-4h.5m2.5 7h1"/>',
  champion: '<path fill="#79582e" stroke="#f9d580" d="m2 7 6 4 4-8 4 8 6-4-3 12H5Z"/><path d="M6 16h12"/>',
  satchel: '<path fill="#805333" stroke="#dfb476" d="M5 6h14l2 14H3ZM8 6V3h8v3M4 10l8 4 8-4M12 12v4"/>',
  mineralCluster: `
    <g stroke-width=".55" stroke-linejoin="round">
      <path d="M3 17 1 9l3-2 5 4 2 10Z" fill="#1a9ce5" stroke="#4ce6ff"/>
      <path d="m1 9 5 3 5 9-8-4Z" fill="#2063ae" stroke="#2082cd"/>
      <path d="m12 21 3-11 6-5 2 4-3 8Z" fill="#49e0ff" stroke="#89fdff"/>
      <path d="m12 21 7-11 4-1-3 8Z" fill="#1977c9" stroke="#32a5e8"/>
      <path d="M7 6 11 1l5 5-2 15H9Z" fill="#53e6ff" stroke="#a1faff"/>
      <path d="M11 1 7 6l4 3 5-3Z" fill="#bcffff" stroke="#ddffff"/>
      <path d="m11 9 5-3-2 15-3 1Z" fill="#128ee2" stroke="#2fd5fa"/>
      <path d="m7 6 4 3v13l-2-1Z" fill="#3ecbfe" stroke="#60ecff"/>
    </g>`,
  gasCells: `
    <g stroke-width=".85" stroke="#477737">
      <path d="M2 9 5 6h3l2 4v9l-4 2-4-3Zm12 1 3-4h3l2 3v9l-4 3-4-2Z" fill="#87bf34"/>
      <path d="M3 9v8m17-8v8M5 6h2m11 0h2" stroke="#e0ff9f" stroke-width="1.8"/>
      <path d="m7 7 2-4h6l2 4v12l-5 3-5-3Z" fill="#91db38" stroke="#193912"/>
      <path d="M8 7h8v10H8z" fill="#aafe4d" stroke="#6ac336"/>
      <path d="M10 4h4m-4 5v6" stroke="#f5ffbc" stroke-width="2"/>
      <path d="M8 18h8l-4 3Z" fill="#459318"/>
    </g>`,
  capacity: '<path stroke-width="1.6" d="M3 7 12 2l9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10"/><path stroke-width="1" d="M7 5 12 2l5 3" stroke="#fff"/>',
  ore: '<path fill="#137194" stroke="#5dcee9" d="M2 11 5 6l4 3 5-7 5 6-1 4 4-2-1 7-9 5-8-4Z"/><path fill="#61d9ff" stroke="none" d="m5 7 4 3 2 11-5-7zm9-4 4 5-6 13L9 10zM21 12l-2 5-5 3z"/><path fill="#cff5ff" stroke="none" d="m14 4-2 16-2-10z"/>',
  gas: '<path fill="#177844" stroke="#58eb96" d="M5 19V9l3-4h8l3 4v10Z"/><path fill="#52e890" stroke="none" d="M8 7h8l1 3H7Zm-1 5h10v5H7Z"/><path stroke="#b9ffd4" d="M10 3h4m-2 0v2"/>',
  pop: '<path d="M7 20v-5l5-2 5 2v5ZM4 9a2 2 0 1 0 .01 0ZM20 9a2 2 0 1 0 .01 0ZM4 19H1v-4l3-1M20 19h3v-4l-3-1"/><circle cx="12" cy="7" r="3.5"/>',
  pop_zerg: '<path fill="#5a1e28" stroke="#ff9f45" d="M12 3C7 3 4 7 4 11.5c0 2.8 1.5 5 3.5 6.2L6 21l3.5-2h5L18 21l-1.5-3.3c2-1.2 3.5-3.4 3.5-6.2C20 7 17 3 12 3Z"/><circle cx="9.2" cy="10.5" r="1.4" fill="#ffd480" stroke="none"/><circle cx="14.8" cy="10.5" r="1.4" fill="#ffd480" stroke="none"/><path stroke="#ffbe6b" d="M9 6.8q3 2 6 0M10 14.5q2 1.4 4 0"/>',
  pop_protoss: '<path fill="#104978" stroke="#68e3ff" d="M12 2 18.5 12 12 22 5.5 12Z"/><path fill="#8cebff" stroke="none" d="M12 4.4 15.8 12 12 19.6 9.6 12Z"/><path stroke="#f3d27a" d="M3.5 8.5 2 12l1.5 3.5M20.5 8.5 22 12l-1.5 3.5"/>',
  advance: '<circle cx="12" cy="12" r="7"/><path d="M12 1v7m0 8v7M1 12h7m8 0h7"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  heal: '<path fill="#314654" stroke="#e4c079" d="m12 2 9 3v7q0 6-9 10-9-4-9-10V5Z"/><path fill="#fffbeb" stroke="none" d="M10 6h4v4h4v4h-4v4h-4v-4H6v-4h4Z"/>',
  kills: '<path d="M8 6V4h8v2M4 9l3 8 3 1 2 3 2-3 3-1 3-8M9 13 7 9l4 3m4 1 2-4-4 3M2 4l4 4m16-4-4 4M3 21l4-4m14 4-4-4"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 8v5l4 2M10 2h4m3 3 2-2"/>',
  army: '<path stroke-width="2.5" d="m3 9 9-5 9 5M3 14l9-5 9 5M3 19l9-5 9 5"/>',
  start: '<path fill="currentColor" d="M6 4 20 12 6 20Z"/>',
  pause: '<path stroke-width="4" d="M8 4v16m8-16v16"/>',
  mute: '<path d="M3 15V9h4l5-4v14l-5-4zm13-6 6 6m0-6-6 6"/>',
  sound: '<path d="M3 15V9h4l5-4v14l-5-4zm13-6q3 3 0 6m3-9q6 6 0 12"/>',
  restart: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14m0 3v.2"/>',
  move: '<path stroke-width="2.5" d="M4 20 19 5M7 5h12v12"/><path d="M4 13V5m15 15h-8"/>',
  rally: '<path d="M6 21V3m0 2c5-5 8 4 15 0v9c-7 4-10-5-15 0M2 21h9"/>',
  hold: '<path d="M12 2 3 5l1 9 3 4 5 4 5-4 3-4 1-9ZM8 8v5l4 4 4-4V8l-4-1Z"/>',
  stop: '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8Z"/><path fill="currentColor" d="M9 9h6v6H9Z"/>',
  cancel: '<path stroke-width="2.5" d="m5 5 14 14M5 19 19 5"/>',
  worker: '<path fill="#3f5359" d="M2 12h4v8H2zm16 0h4v8h-4zM8 5h8l3 8-3 6H8l-3-6Z"/><path d="M9 7h6l1 4H8Zm3-2V2h3M5 14H1V8m18 6h4V8M8 21h8"/><path stroke="#eeb76c" d="M10 15h4"/>',
  striker: '<path fill="#415158" d="m9 4 3-2 3 2v3l-3 2-3-2ZM3 6h4l5 5 5-5h4l2 7-6-1-2 5H9l-2-5-6 1z"/><path d="M3 15v5h3v-5m15 0v5h-3v-5M9 19l-1 3m7-3 1 3M10 5h4"/><path stroke="#eeb76c" d="M11 13h2"/>',
  ranger: '<path fill="#34464e" d="m2 9 4-3 1 13-5 2zm20 0-4-3-1 13 5 2zM8 8l4-3 4 3v9l-4 4-4-4Z"/><path d="M3 13h3m12 0h3M3 17h3m12 0h3M11 9V2h2v7"/><path stroke="#eeb76c" d="M10 14h4"/>',
  firebat: '<path fill="#394952" d="m2 12 2-6 4-1 4 4 4-4 4 1 2 6-3 5-2-5-2 5-3 5-3-5-2-5-2 5Z"/><path d="M3 4h3M18 4h3m-11 0 2-2 2 2"/><path fill="#eeb76c" stroke="none" d="M12 15q-4-2-2-7l2 3 2-4q2 6-2 8Z"/>',
  marine: '<path fill="#34464e" d="M2 14V9l3-3 4 1 3 3 4-4 5 2 1 6-3 5-5-2-4 2-5-3Z"/><circle cx="11.5" cy="6.5" r="4" fill="#235486"/><path d="M3 11h3m11 0 4 1-1 5-4-1Z"/><path stroke="#eeb76c" stroke-width="3" d="m5 14 16 7"/>',
  hq: '<path fill="#384b52" d="m5 7 3-3h8l3 3v4l3 3v6H2v-6l3-3Z"/><path d="M8 8h8M9 20v-6h6v6M5 8H2V3m17 5h3V3M4 14v4m16-4v4"/><path stroke="#eeb76c" d="M10 11h4"/>',
  bay: '<path fill="#34444c" d="M2 20V9l6-3 8 3V4h4v7l2 2v7Z"/><path d="M6 20v-8h10v8M3 6V4h9v4M8 17h6m-6-2h6"/><path stroke="#eeb76c" d="M18 6v5"/>',
  production: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.2" fill="#364850"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.2" fill="#364850"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.2" fill="#364850"/><path stroke="#eeb76c" stroke-width="2.2" d="M17.25 13.5v7.5M13.5 17.25h7.5"/>',
  turret: '<path d="m5 20 2-6-3-4 3-4h10l3 4-3 4 2 6Z"/><path d="M9 10V2m6 8V2M3 20h18M9 17h6"/><path stroke="#eeb76c" d="M10 13h4"/>',
  relay: '<path d="M4 21h16m-14 0 3-8-3-9 6-2 6 2-3 9 3 8M5 7l-3 4 3 4m14-8 3 4-3 4"/><path stroke="#eeb76c" d="m13 5-3 4h4l-3 4"/>',
}

export const stamps = '<svg width="0" height="0" aria-hidden="true" style="position:absolute"><defs>' +
  Object.entries(symbols).map(([name, body]) => '<symbol id="stamp-' + name + '" viewBox="0 0 24 24">' + body + '</symbol>').join('') +
  '</defs></svg>'

export function glyph(name: string): string {
  const id = name === 'harvest' ? 'ore' : name === 'cease' ? 'stop' : name
  return '<svg class="stamp" aria-hidden="true"><use href="#stamp-' + (symbols[id] ? id : 'advance') + '"/></svg>'
}
