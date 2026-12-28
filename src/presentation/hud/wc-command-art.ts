import type {Control} from '../../application/contracts.ts'
import type {Frame} from '../../domain/shared.ts'
import {WC3_UPGRADES} from '../../units/wc3-catalog.ts'

// The full original image stays readable. A small independent mark describes
// what the click does, including the current state of an automatic skill.
const marks = {
  'auto-on':'<path d="M5 10a7 7 0 0 1 12-3l2 2M19 5v4h-4M19 14A7 7 0 0 1 7 17l-2-2M9 15H5v4"/><path d="m9 12 2 2 4-4"/>',
  'auto-off':'<path d="M5 10a7 7 0 0 1 12-3l2 2M19 5v4h-4M19 14A7 7 0 0 1 7 17l-2-2M9 15H5v4M4 4l16 16"/>',
  learn:'<path d="M12 19V5M6 11l6-6 6 6"/><path d="M6 20h12"/>',
  research:'<path d="M5 4h14v13H9l-4 4V4zM8 8h8M8 12h6"/>',
  use:'<path d="M8 3h8l-2 7h5L9 21l1-9H5z" fill="currentColor" stroke="none"/>',
  give:'<path d="M3 8h15m-5-5 5 5-5 5M21 16H6m5-5-5 5 5 5"/>',
  drop:'<path d="M12 3v14m-5-5 5 5 5-5M4 21h16"/>',
  loot:'<path d="M12 19V5m-5 5 5-5 5 5M4 21h16"/>',
  sell:'<circle cx="15" cy="10" r="5"/><path d="M4 19h9m-5-4-4 4 4 4"/>',
  buy:'<circle cx="8" cy="8" r="5"/><path d="M12 19h8m-4-4 4 4-4 4"/>',
  revive:'<path d="M12 3v18M3 12h18M5 5l4 4m6 6 4 4M19 5l-4 4m-6 6-4 4"/>',
  awaken:'<path d="m6 20 6-16 6 16M2 14h20M2 20h20"/>',
  reverse:'<path d="M6 10a7 7 0 1 1 2 9M6 5v5h5"/>',
  pages:'<path d="m5 4 7 8-7 8m7-16 7 8-7 8"/>',
} as const

type Mark = keyof typeof marks

export function commandOperation(a: Control): Mark | undefined {
  if (a.id === 'ability:auto_repair' || a.id.startsWith('ability:hero:auto:')) {
    return a.label.startsWith('关闭自动') ? 'auto-on' : 'auto-off'
  }
  if (a.id.startsWith('ability:hero:')) {
    const operation = a.id.split(':')[2]
    if (operation !== 'cast' && Object.hasOwn(marks,operation)) return operation as Mark
  }
  if (a.id.startsWith('research:') && Object.hasOwn(WC3_UPGRADES,a.id.slice(9).split('_')[0])) {
    return 'research'
  }
  if (a.id.startsWith('menu:hero:')) return 'pages'
  if (a.iconKey?.startsWith('wc_action:reverse:')) return 'reverse'
}

export function commandPictureKey(a: Control, frame: Pick<Frame,'heroLoot'>): string {
  if (a.id.startsWith('ability:hero:loot:')) {
    const drop = Number(a.id.split(':').at(-1))
    return frame.heroLoot?.find(d => d.id === drop)?.item ?? 'satchel'
  }
  return a.kind ?? a.iconKey ?? a.id
}

export function commandMark(a: Control): string {
  const operation = commandOperation(a)
  if (!operation) return ''
  return '<b class="wc-command-mark wc-mark-' + operation + '" aria-hidden="true">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
    marks[operation] + '</svg></b>'
}

export function itemSlot(a: Control): number | undefined {
  const slot = /^ability:hero:(?:use|give|drop|sell):(\d+):/.exec(a.id)
  return slot ? Number(slot[1]) + 1 : undefined
}
