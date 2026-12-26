import {abs,clamp,dot,max,min,mix,smoothstep,vec2,vec3} from 'three/tsl'

// Continuous mineral deposits. The survey determines the scarp, the wet
// bank and the service aprons. Wind deposits and worn silt have wider
// footprints than the chips that break their boundaries.
export function surfaceZones({p,wash,field,noise,shelter,basin,patches,chips,grit,pressure}){
  const sweep=noise(vec2(wash.x.mul(.0041),wash.y.mul(.013)).add(basin.mul(.8))).toVar()
  const drift=noise(wash.mul(vec2(.009,.031)).add(sweep.mul(.84))).toVar()
  const edge=patches.sub(.5).mul(.146).add(grit.sub(.5).mul(.074))
  const bank=smoothstep(-33,-10,field.b.mul(320).sub(64)).oneMinus()
  const rockShoulder=field.g.mul(.72).add(shelter.mul(.54)).add(bank.mul(.29))
  const apron=p.sub(vec2(2840,7576)).div(vec2(132,110))
  const yard=smoothstep(.44,1.11,dot(apron,apron).add(edge)).oneMinus()
  const bend=wash.y.add(sweep.sub(.5).mul(37)).add(drift.sub(.5).mul(14)).add(edge.mul(42))
  const lane=smoothstep(263,482,abs(wash.x.sub(51))).oneMinus()
    .mul(smoothstep(23,69,abs(bend.sub(14))).oneMinus())
  const hardstand=max(field.a,yard)
  const filmWear=clamp(max(max(lane.mul(.86),hardstand),pressure).add(edge.mul(.62)),0,1).toVar()
  const loose=sweep.mul(.43).add(drift.mul(.26)).add(basin.mul(.13)).add(patches.mul(.18)).add(edge)
  const fines=smoothstep(.464,.706,loose).mul(rockShoulder.mul(.65).oneMinus())
    .mul(filmWear.mul(.93).oneMinus()).toVar()
  const gravel=smoothstep(.27,.81,rockShoulder.add(edge).add(drift.mul(.23)))
    .mul(hardstand.mul(.78).oneMinus()).toVar()
  const shelves=smoothstep(.45,.71,basin.mul(.32).add(patches.mul(.24))
    .add(sweep.oneMinus().mul(.44)).add(chips.sub(.5).mul(.17)))
  const rockiness=clamp(max(shelves,gravel.mul(.81)).add(hardstand.mul(.73))
    .sub(fines.mul(.54)).sub(lane.mul(.15)),0,1).toVar()
  return {fines,filmWear,rockiness,gravel,drift,bank}
}

// Thin film retains the substrate normal, while a pool has a separate
// wave normal. The pore space in silt interrupts the film even in a storm.
export function filmResponse({zones,film,pool,rough,crack,flat,wet,rockLit,wetNormal,view,grain}){
  const {fines,filmWear,rockiness,gravel}=zones
  const hard=max(filmWear,rockiness.mul(.88))
  const closed=clamp(hard.mul(.81).add(.25).sub(fines.mul(.27)).sub(gravel.mul(.11)),0,1)
  const gloss=closed.mul(rough.mul(.76).oneMinus()).mul(crack.mul(.8).oneMinus())
  const coating=film.mul(gloss).mul(flat).mul(pool.oneMinus()).toVar()
  const ray=wetNormal.mul(dot(wetNormal,view).mul(2)).sub(view)
  const grazing=pow5(dot(wetNormal,view).clamp(0,1).oneMinus())
  const horizon=smoothstep(.4,.82,ray.y)
  const sheen=mix(vec3(.136,.171,.203),vec3(.681,.715,.729),horizon)
    .mul(rockLit.mul(.37).add(.63)).mul(grain.sub(.5).mul(.23).add(1))
  const skyWeight=coating.mul(grazing.mul(.32).add(wet.mul(.23)).add(.21))
  const receiver=min(.57,coating.mul(.63))
  return {sheen,skyWeight,receiver}
}

function pow5(n){const square=n.mul(n);return square.mul(square).mul(n)}
