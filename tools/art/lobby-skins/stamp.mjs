import {
  bakeGunmetalTile, extractDie, bakeMechanicalKey, bakeTopRail, bakeHazardTile,
} from '../../../src/presentation/ui/shared/v19-foundry.ts'

// The non-industrial collars carry a strand of the matching hydraulic die.
// Rotate the strip once; CSS repeats it at its intrinsic aspect ratio.
function collar(plate, race) {
  if (race === 'terran') return bakeHazardTile(plate)
  const strip = document.createElement('canvas')
  const [x, y, w, h] = race === 'zerg' ? [531, 109, 46, 278] : [532, 128, 46, 256]
  strip.width = h
  strip.height = w
  const ctx = strip.getContext('2d')
  ctx.translate(h, 0)
  ctx.rotate(Math.PI / 2)
  ctx.drawImage(plate, x, y, w, h, 0, 0, w, h)
  return 'url(' + strip.toDataURL('image/webp', .93) + ')'
}

export function stamp(plate, race) {
  const die = (id, slice, options) => extractDie(plate, id, {slice, ...options})
  const radar = die(0, [116, 126, 138, 126])
  const boiler = die(4, [100, 128, 132, 128])
  const styles = {
    'gunmetal-tile': bakeGunmetalTile(plate),
    'die-plate': die(5, [92, 92, 92, 92], {dimOuter: .81}),
    'die-hydraulic': die(1, [110, 122, 126, 122]),
    'die-boiler': boiler,
    'die-boiler-hazard': race === 'terran'
      ? die(4, [100, 128, 132, 128], {bottomHazard: true}) : boiler,
    'frame-radar': radar,
    'die-radar': radar,
    'frame-plaque': die(2, [114, 114, 124, 114], {dimOuter: .81}),
    'frame-plaque-lit': die(2, [114, 114, 124, 114], {brassGlow: race === 'terran'}),
    'rail-top': bakeTopRail(plate, true),
    'hazard-strip': collar(plate, race),
  }
  for (const key of ['iron', 'iron-hi', 'iron-down', 'amber', 'amber-hi', 'amber-down']) {
    styles['key-' + key] = bakeMechanicalKey(plate, key, true)
  }
  return styles
}
