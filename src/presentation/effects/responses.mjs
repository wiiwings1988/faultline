// Register a surface and visible height once per unit. Each pair is the
// non-lethal contact followed by its terminal response. A blast snapshot
// means a loss, not necessarily explosive damage.
export const profiles={
  firebat:{surface:'armour',height:42},
  marine:{surface:'armour',height:33},
  worker:{surface:'machine',height:19},
  striker:{surface:'machine',height:38},
  ranger:{surface:'machine',height:27},
  hq:{surface:'machine',height:107},
  bay:{surface:'machine',height:89},
  turret:{surface:'machine',height:70},
  relay:{surface:'machine',height:78},
  ore:{surface:'mineral',height:48}
}
const matrix={
  armour: {impact:['sparks','collapse'],fire:['singe','char'],explosive:['sparks','explode']},
  machine:{impact:['sparks','explode'], fire:['singe','char'],explosive:['sparks','explode']},
  flesh:  {impact:['blood','collapse'], fire:['singe','char'],explosive:['blood','rupture']},
  chitin: {impact:['ichor','collapse'], fire:['singe','char'],explosive:['ichor','shatter']}
}

export function response(surface,cause,lethal) {
  const row=matrix[surface]??matrix.machine
  return (row[cause]??row.impact)[lethal?1:0]
}

export function hasBlastWave(event) {
  if(!event.subject) return true
  const style=response(profiles[event.subject.kind].surface,event.cause,true)
  return style==='explode'||style==='rupture'||style==='shatter'
}
