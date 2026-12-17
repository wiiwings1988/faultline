// The bake keeps the full basic clip including recovery for atlas compatibility.
// The live inspector cycles only the active frames while the left arm is firing.
export const fps=12, size=128, columns=16
export const bands={
  idle:{name:'Idle',start:0,count:24,loop:true},
  basic:{name:'Basic',start:24,count:8,loop:false},
  push:{name:'Push',start:32,count:12,loop:true},
  vent:{name:'Vent',start:44,count:24,loop:false}
}
export const perTeam=bands.vent.start+bands.vent.count
// The first player in each swatch in the battlefield's playerTones.
export const colors=[0x0a55ff,0xff140c,0xb93cff]

export function frameIndex(mode,age,team){
  const band=bands[mode]??bands.idle
  const tick=Math.max(0,Math.floor((age||0)*fps+1e-7))
  const frame=band.loop?tick%band.count:Math.min(tick,band.count-1)
  return (colors[team]!==undefined?+team:0)*perTeam+band.start+frame
}
