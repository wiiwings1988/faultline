// Scene key and the static transport solver use the same incident direction.
// A lower outdoor sun reveals vertical relief at the fixed 40 degree camera.
const standard=Object.freeze([-860,1450,-620])
const raking=Object.freeze([-1130,1110,-855])
const outdoor=new Set(['jungle','badlands','volcanic','glacier','desert','twilight'])
export const daylightDirection=style=>outdoor.has(style)?raking:standard

// One continuous daylight weight for the lighting rig, custom terrain and
// film curve. Wind alone has no cloud cover. Rain fades direct illumination
// before the last surface water evaporates.
export function fieldDaylight(settings) {
  if (!settings || settings.scene === 'whitebox' || settings.map === 'lab') return 0
  const blend = settings.weatherBlend
  const rain = blend?.weights.rain ?? (settings.weather === 'rain' ? 1 : 0)
  const snow = blend?.weights.snow ?? (settings.weather === 'snow' ? 1 : 0)
  const sand = blend?.weights.sand ?? (settings.weather === 'sand' ? 1 : 0)
  const cloud = Math.min(rain, Math.max(0, blend?.rain ?? rain * (settings.intensity ?? .75)))
  const exposure = settings.style === 'facility' || settings.style === 'orbital' ? .48 :
    settings.style === 'twilight' || settings.style === 'glacier' ? .72 : 1
  return Math.max(0, 1 - snow - sand - .42 * rain - .58 * cloud) * exposure
}
