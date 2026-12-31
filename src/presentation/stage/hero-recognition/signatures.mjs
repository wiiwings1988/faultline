// [ground radius, bar rise]. Rise is the projected distance above the
// feet in camera-plane units, before zoom. Reserve room for both facings
// and the standing/moving silhouette. Never chase a raised weapon each frame.
const profiles = new Map()
function faction(id, color, light, heroes) {
  const style = {id, color, light}
  for (const [kind, [radius, barRise]] of Object.entries(heroes)) profiles.set(kind, {style, radius, barRise})
}

faction('wc_human', '#ffbc50', '#fff1b9', {
  wc3_Hamg:[40,68], wc3_Hpal:[34,62], wc3_Hmkg:[36,51], wc3_Hblm:[34,64],
})
faction('wc_orc', '#fa5730', '#ffb567', {
  wc3_Obla:[38,70], wc3_Ofar:[42,66], wc3_Otch:[54,88], wc3_Oshd:[41,91],
})
faction('wc_undead', '#75dd56', '#d4ffad', {
  wc3_Udea:[43,74], wc3_Ulic:[38,82], wc3_Udre:[42,87], wc3_Ucrl:[49,84],
})
faction('wc_nightelf', '#55d5b6', '#a7ffe7', {
  wc3_Edem:[36,74], wc3_Edmm:[45,91], wc3_Ekee:[39,74], wc3_Emoo:[42,62], wc3_Ewar:[33,69],
})
faction('terran', '#ff9737', '#ffde8e', {
  scx_hero_marshal:[34,73], scx_hero_bastion:[38,61], scx_hero_shade:[31,79], scx_hero_cinder:[46,78],
})
faction('zerg', '#e252dc', '#ffa3ed', {
  scx_hero_thorn:[34,81], scx_hero_matron:[52,81], scx_hero_mind:[48,104], scx_hero_ram:[46,88],
})
faction('protoss', '#40d5ff', '#a9f7ff', {
  scx_hero_vow:[37,70], scx_hero_flicker:[35,65], scx_hero_oracle:[38,73], scx_hero_weaver:[45,72],
})

// These three forms keep the original kind. Edmm, above, replaces it.
const avatar = {...profiles.get('wc3_Hmkg'), radius:50, barRise:76}
const odin = {...profiles.get('scx_hero_bastion'), radius:80, barRise:156}
const dragoon = {...profiles.get('scx_hero_weaver'), radius:59, barRise:80}

export function heroSignature(kind, view) {
  if (kind === 'wc3_Hmkg' && view?.avatar) return avatar
  if (kind === 'scx_hero_bastion' && view?.scForm === 'odin') return odin
  if (kind === 'scx_hero_weaver' && view?.scForm === 'dragoon') return dragoon
  return profiles.get(kind)
}

// Retain the low-intensity setting for the original review control.
export const tiers = [null,
  {level:1, size:.91, width:.18, edge:.06, sheen:.06, falloff:3.4, bar:76, badge:19, health:5, trim:1},
  {level:2, size:1, width:.24, edge:.08, sheen:.08, falloff:3.4, bar:90, badge:23, health:7, trim:2},
  {level:3, size:1.07, width:.40, edge:.16, sheen:.17, falloff:3.4, bar:101, badge:27, health:9, trim:3},
]
