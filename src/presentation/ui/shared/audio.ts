import type {UiSoundLevel} from '../../../application/contracts.ts'

export const uiSoundLevels = [
  {id: 'off', label: '关闭'},
  {id: 'soft', label: '轻声'},
  {id: 'normal', label: '标准'},
] as const

export function isUiLevel(value: string | undefined): value is UiSoundLevel {
  return uiSoundLevels.some(item => item.id === value)
}

// A button may be replaced under a stationary pointer by a HUD or room
// refresh. Track positions per surface, without retaining obsolete buttons.
const lastPointer = new WeakMap<EventTarget, {x: number, y: number}>()
export function isUiHover(event: PointerEvent): boolean {
  if (event.pointerType === 'touch' || event.buttons !== 0) return false
  const root = event.currentTarget
  if (root) {
    const previous = lastPointer.get(root)
    if (previous?.x === event.clientX && previous.y === event.clientY) return false
    lastPointer.set(root, {x: event.clientX, y: event.clientY})
  }
  const control = (event.target as Element).closest('button, summary, select')
  return !!control && !control.matches(':disabled, [aria-disabled="true"]') &&
    !(event.relatedTarget instanceof Node && control.contains(event.relatedTarget))
}
