import {abs,cameraViewMatrix,clamp,dot,float,fract,fwidth,length,max,min,mix,normalize,pow,smoothstep,transformNormalByInverseViewMatrix,vec2,vec3} from 'three/tsl'
import {loadingFlat} from './drainage.mjs'
import {loadingTrack} from './haul-marks.mjs'
import {surfaceZones,filmResponse} from './surface-zones.mjs'

// The old crossing is partly buried. Narrow worn bars and the silt cast up
// beside them survive only where the survey already registered pressure.
function treadWear(p,mark,chips,wind,fineScale){
  const {x,z,span,grade,bend,gauge}=loadingTrack
  const u=p.x.sub(x)
  const across=abs(p.y.sub(z).add(u.mul(grade)).add(u.mul(u).mul(bend))).sub(gauge)
  const d=abs(across.add(chips.sub(.5).mul(1.1)))
  const inside=smoothstep(0,25,u).mul(smoothstep(span-16,span,u).oneMinus())
  const intact=smoothstep(.045,.18,mark).mul(inside).mul(fineScale).mul(wind.mul(-.61).add(1))
  const along=u.mul(float(1).add(u.mul(bend*.27))).add(across.mul(.17))
  const crossbar=abs(fract(along.div(5.7).add(chips.mul(.056))).sub(.5))
  const groove=smoothstep(.07,.27,crossbar).oneMinus().mul(smoothstep(1.3,3.3,d).oneMinus())
  const edge=smoothstep(.24,1.4,abs(d.sub(3.05))).oneMinus()
  return vec2(groove,edge).mul(intact)
}

// The coastal shader owns contact shadows, transient lights, the wet mask
// shared with SSR and the final snow pass. Work in its display colour space.
export function mineralSubstrate(ctx,wall,marks,size,normalFromHeight,grainMap){
  const {world:w,geomN,N,light,H,rockLit,sun,rainy:rain,film,pool,slope,colour,wetNoise:noise,waterSlope,
    field,stormFieldAt,poolEdge}=ctx
  const p=w.xz
  const slant=vec2(w.x.sub(w.z.mul(.42)),w.z.add(w.x.mul(.38)))
  const basin=noise(slant.mul(vec2(.0028,.0041))).toVar()
  const shear=noise(p.mul(.013).add(basin)).toVar()
  const warp=basin.mul(36).add(shear.mul(11)).add(noise(p.mul(.047)).mul(2.9))
  const drift=vec2(slant.x,slant.y.add(warp))
  // A dipping fault follows the relief across both the ground and the meshes.
  const strike=w.x.sub(w.z.mul(.63))
  const fold=noise(p.mul(.0029)).mul(14).add(shear.mul(3.8))
  const face=vec2(strike,w.y.sub(w.x.mul(.077)).add(w.z.mul(.031)).add(fold))
  const crack=noise(face.mul(vec2(.033,.148))).toVar()
  const broken=noise(face.mul(vec2(.085,.34))).toVar()
  const cutPlane=vec2(w.x.mul(.73).add(w.z.mul(.95)),w.y.add(strike.mul(.16)))
  const fissures=noise(cutPlane.mul(vec2(.113,.057))).toVar()
  const level=face.y.add(crack.mul(3.35)).add(broken.mul(1.4)).add(fissures.mul(4.1))
  const striae=abs(fract(level.div(24)).sub(.5)).mul(2)
  const steep=smoothstep(.05,.44,float(1).sub(geomN.y))
  const joint=smoothstep(.013,.153,striae).oneMinus().mul(steep.mul(.70).add(.18))
  // One iron-rich bed spans multiple neighbouring slabs. Include the
  // narrower flaking lip but break its edge at the cross fractures.
  const vein=abs(fract(level.add(shear.mul(3.7)).div(72)).sub(.56))
  const oxide=vein.add(broken.sub(.5).mul(.034)).add(fissures.sub(.5).mul(.018))
  const iron=smoothstep(.023,.093,oxide).oneMinus()
    .mul(smoothstep(.18,.52,shear.add(broken.mul(.3)))).mul(steep.mul(.74).add(.26))
  const grit=noise(p.mul(.49).add(w.y.mul(.31))).toVar()
  const ledge=crack.sub(.5).mul(.114).add(broken.sub(.5).mul(.115)).add(grit.sub(.5).mul(.115))
    .add(fissures.sub(.5).mul(.125))
  const wet=smoothstep(.05,1,rain)
  const overcast=rain.mul(.6).add(wet.mul(.4))
  const sky=mix(vec3(.51,.54,.59),vec3(.31,.404,.47),overcast)
  const direct=mix(vec3(.68,.60,.51),vec3(.186,.242,.271),overcast)
  const beam=rockLit.mul(float(.79).add(sun.mul(.22)))
  const hairline=abs(fract(level.mul(.179).add(broken.mul(.14))).sub(.5))
  const cut=abs(noise(vec2(strike.mul(.053),level.mul(.023)).add(crack.mul(.31))).sub(.51))
  const cleft=smoothstep(.007,.052,cut).oneMinus().mul(smoothstep(.25,.71,shear))
  const top=smoothstep(.58,.94,geomN.y)
  const fineScale=float(1).sub(smoothstep(1.5,4.2,length(fwidth(w)))).toVar()
  const fractures=noise(vec2(strike.mul(.084),cutPlane.x.mul(.19)).add(grit.mul(.22)))
  const vertical=noise(vec2(strike.add(level.mul(.16)).mul(.146),level.mul(.024)).add(grit.mul(.13)))
  const facets=vertical.sub(.47).mul(.25).mul(steep)
  const flecks=smoothstep(.66,.86,fractures).mul(.083).sub(smoothstep(.073,.29,fractures).oneMinus().mul(.094))
  // Cut across the bedding at two scales. Both projections stay in the
  // rock as the camera moves. The exposure fields outlive individual slabs.
  const wallUV=vec2(strike.mul(.64).add(w.y.mul(.27)),level.mul(1.12).add(cutPlane.x.mul(.19)))
  const plateUV=vec2(w.x.sub(w.z.mul(.51)),w.z.add(w.x.mul(.44)).add(w.y.mul(.49)))
  const offset=vec2(shear.mul(23).add(crack.mul(2.5)).add(broken.mul(.85)),
    fold.add(fissures.mul(2.7)).add(grit.mul(.79)))
  const slabFace=grainMap.sample(wallUV.add(offset).div(512)).toVar()
  const splitFace=grainMap.sample(plateUV.add(offset.yx).mul(vec2(1.33,1.85)).div(512)).toVar()
  const split=mix(slabFace,splitFace,top)
  const open=split.r.mul(smoothstep(.37,.76,crack.mul(.48).add(shear.mul(.58))))
  const fissure=max(open.mul(.8),cleft.mul(.59)).mul(fineScale)
  const flakes=split.g.sub(.5).mul(fineScale).mul(broken.mul(.61).add(.48))
  const rockHeight=flakes.mul(.95).add(facets.mul(.79)).add(ledge.mul(.44))
    .sub(fissure.mul(.68)).sub(joint.mul(1.17)).sub(iron.mul(.51))
  const faceNormal=normalFromHeight(N,w,rockHeight)
  const sunward=max(dot(faceNormal,light),0)
  const skylight=faceNormal.y.mul(.34).add(.68)
  const slab=mix(vec3(.317,.304,.299),vec3(.58,.528,.464),basin)
    .add(ledge).add(flecks.mul(fineScale)).add(facets).mul(joint.mul(-.26).add(1))
    .add(flakes.mul(.193)).mul(smoothstep(.02,.154,hairline).mul(.12).add(.88))
    .mul(fissure.mul(-.39).add(1))
  const rust=iron.mul(smoothstep(.15,.68,crack.add(grit.mul(.21))).mul(.54).add(.33))
  const bleed=smoothstep(.039,.18,oxide).oneMinus().mul(steep).mul(smoothstep(.4,.72,fissures))
  const ribs=mix(slab,slab.mul(vec3(1.48,.82,.55)),rust)
    .add(vec3(.075,.018,-.012).mul(bleed))
  const lip=smoothstep(.12,.24,striae).mul(smoothstep(.24,.33,striae).oneMinus())
  const polished=top.mul(rockLit).mul(smoothstep(.42,.89,split.g)).mul(fineScale)
  const rock=ribs.mul(sky.mul(skylight).add(direct.mul(beam.mul(sunward))))
    .mul(float(.85).add(rockLit.mul(.15))).add(lip.mul(.048).mul(rockLit).mul(steep))
    .add(vec3(.275,.327,.345).mul(pow(max(0,dot(faceNormal,H)),24)).mul(rain).mul(rockLit))
    .add(vec3(.093,.113,.12).mul(rain).mul(top).mul(smoothstep(.51,.8,fissures)).mul(rockLit))
    .add(mix(vec3(.102,.089,.069),vec3(.072,.099,.102),wet).mul(polished))
    .add(vec3(.061,.053,.047).mul(smoothstep(.61,.91,faceNormal.y)).mul(rockLit).mul(rain.oneMinus()))
    .mul(float(1).sub(wet.mul(.19)).sub(fissure.mul(.105)))
  if(wall){colour.assign(rock);return}

  // Long streaks break into patchy hardpan, rather than a periodic ripple.
  const gust=noise(drift.mul(vec2(.013,.066)))
  const chips=noise(drift.mul(vec2(.086,.181)))
  const wind=smoothstep(.48,.79,gust.mul(.61).add(shear.mul(.29)).add(chips.mul(.19)))
  const patches=noise(p.mul(.029).add(shear.mul(1.4)))
  const erosion=abs(patches.mul(.64).add(shear.mul(.23)).add(chips.mul(.13)).sub(.477))
  const shale=smoothstep(.002,.033,erosion).oneMinus().mul(smoothstep(.59,.79,noise(p.mul(.009))))
  // Decayed streaks, compact hardpan, and iron-bearing fines are all
  // continuous variations of the same bed. Increase grain near a scarp,
  // leave the middle of the route quieter, and fade flecks at overview.
  const wash=loadingFlat(p)
  const strata=noise(drift.mul(vec2(.028,.123)).add(chips.mul(.42)))
  const streak=smoothstep(.53,.8,strata.mul(.74).add(patches.mul(.41)))
  const scours=noise(drift.mul(vec2(.021,.197)).add(strata.mul(.61)).add(grit.mul(.32)))
  const powder=smoothstep(.39,.74,patches).mul(smoothstep(.53,.81,scours))
  const scarp=max(stormFieldAt(p.add(vec2(0,-39))).b,
    max(stormFieldAt(p.add(vec2(37,19))).b,stormFieldAt(p.add(vec2(-37,19))).b))
  const shelter=smoothstep(1.1,20,scarp.sub(field.b).mul(320))
  const mark=marks.sample(p.div(size)).level(0).r
  const pressure=smoothstep(.015,.39,mark)
  const zones=surfaceZones({p,wash,field,noise,shelter,basin,patches,chips,grit,pressure})
  const {fines,filmWear,rockiness,gravel}=zones
  const deposit=clamp(shelter.mul(.88).add(field.g.mul(.54)).add(patches.sub(.52).mul(.65)),0,1)
  // A dust mantle covers the cracks in sheltered pockets. Isolated exposed
  // patches show angular chips and hardpan, while the travelled strip is
  // finer and darker. No geometric height is introduced on the walking lane.
  const apron=grainMap.sample(plateUV.mul(vec2(.74,1.09)).add(offset.mul(.81)).div(512)).toVar()
  const finesMap=grainMap.sample(vec2(drift.y.negate(),drift.x).mul(2.31).add(offset).div(512)).toVar()
  const bare=smoothstep(.41,.66,patches.mul(.23).add(basin.mul(.26)).add(shear.mul(.37))
    .add(gust.mul(.15)).add(deposit.mul(.22)).sub(streak.mul(.18)))
  const flaky=max(bare.mul(.61),rockiness).mul(fines.mul(.89).oneMinus()).mul(fineScale)
  const etched=apron.r.mul(flaky).mul(smoothstep(.18,.61,chips))
  const chipsUp=apron.b.mul(.81).add(finesMap.b.mul(.33)).mul(flaky)
  const pigment=apron.a.sub(.502).mul(.64).add(finesMap.a.sub(.502).mul(.31)).mul(flaky)
  const grain=noise(p.mul(.84).add(w.y.mul(.67)))
  const flake=smoothstep(.55,.805,chips.mul(.38).add(grit.mul(.46)).add(grain.mul(.23))).mul(fineScale)
  const dust=wind.mul(.043).add(basin.mul(.043)).add(shear.sub(.53).mul(.065))
    .add(patches.sub(.49).mul(.055)).sub(shale.mul(.047)).add(streak.mul(.036)).add(powder.mul(.066))
  const gritMask=flake.mul(gravel.mul(.74).add(.28))
  const clay=mix(vec3(.435,.398,.362),vec3(.543,.483,.421),shear)
  const ledgeSoil=mix(vec3(.324,.308,.30),vec3(.49,.46,.421),apron.g)
  const silt=mix(vec3(.516,.461,.393),vec3(.604,.545,.466),zones.drift)
  const hardpan=mix(vec3(.35,.319,.297),vec3(.495,.459,.405),patches)
  const shoulder=mix(vec3(.373,.329,.294),vec3(.59,.377,.236),smoothstep(.33,.73,patches))
  const substrate=mix(mix(clay,ledgeSoil,rockiness.mul(.84)),silt,fines)
  const packed=mix(substrate,hardpan,filmWear.mul(.81))
  const ground=mix(packed,shoulder,gravel.mul(.62))
    .add(dust.mul(filmWear.mul(.53).oneMinus())).add(grit.sub(.5).mul(.067)).add(chips.sub(.5).mul(.054))
    .add(grain.sub(.5).mul(.052).mul(fineScale)).add(gritMask.mul(.092))
    .add(pigment.mul(.71)).sub(etched.mul(.077))
    .add(vec3(.068,.055,.04).mul(powder).mul(fines))
  const wear=treadWear(p,mark,chips,wind,fineScale)
  const char=smoothstep(.35,.9,mark.add(grit.sub(.5).mul(.094)))
  const compact=pressure.mul(grit.mul(.51).add(.48))
  const crust=chips.mul(.32).add(grit.mul(.124)).add(gritMask.mul(.44))
    .add(wind.mul(.6)).add(streak.mul(.35)).sub(pressure.mul(1.37))
    .add(apron.g.mul(flaky).mul(.78)).add(chipsUp.mul(1.13)).sub(etched.mul(.47))
    .add(wear.y.mul(.52)).sub(wear.x.mul(.48))
  const bump=crust.mul(float(1).sub(filmWear.mul(.44)).sub(fines.mul(.34)))
    .add(gravel.mul(chipsUp).mul(.49)).add(rockiness.mul(apron.g).mul(.55))
  const facet=normalFromHeight(geomN,w,bump).toVar()
  const slopeLight=max(0,dot(light,facet))
  const irradiance=sky.add(direct.mul(slopeLight).mul(beam))
  const route=filmWear
  const toeDust=smoothstep(.013,.095,mark).mul(smoothstep(.08,.16,mark).oneMinus())
  const scuffed=ground.mul(float(1).sub(compact.mul(.36)).sub(shelter.mul(.13)).sub(route.mul(.027).mul(wet.add(1))))
    .add(wind.mul(compact).mul(.044)).add(toeDust.mul(chips).mul(.07))
    .add(wear.y.mul(.08)).sub(wear.x.mul(.088))
  const ejecta=char.mul(grain.mul(.55).add(chips.mul(.28)).add(.52))
  const dry=mix(scuffed,vec3(.127,.114,.105).add(grit.mul(.05)),min(ejecta,1))
  const matte=dry.mul(irradiance).mul(float(.84).add(rockLit.mul(.16)))
    .mul(float(1).sub(film.mul(.21)).sub(wet.mul(.11)).sub(poolEdge.mul(.25)))
    .mul(mix(vec3(1),vec3(1.15,.966,.82),wet.mul(.51).add(route.mul(wet).mul(.47))))
  const rough=clamp(chipsUp.mul(.73).add(gravel.mul(.36)).add(etched.mul(.49)).add(gritMask.mul(.25))
    .add(fines.mul(.66)).add(.15).sub(filmWear.mul(.12)),0,1).toVar()
  const spark=pow(max(0,dot(facet,H)),mix(38,12,rough)).mul(film).mul(beam)
  const wetVein=smoothstep(.57,.76,chips.mul(.26).add(gust.mul(.53)).add(patches.mul(.24)))
  const shine=vec3(.23,.25,.26).mul(spark.add(wetVein.mul(film).mul(.48))).mul(rough.mul(-.46).add(1))
  // The lamp and sky catch exposed wet edges between adjacent shallow
  // pockets. Keep these glints on high grains, never across the whole road.
  const lipCatch=smoothstep(.36,.75,chipsUp.mul(.67).add(scours.mul(.44)).add(gritMask.mul(.26)))
    .mul(film).mul(beam).mul(fineScale)
  const polish=smoothstep(.46,.72,apron.g.add(grit.sub(.5).mul(.24))).mul(grit)
    .mul(route).mul(film).mul(smoothstep(.26,.81,wetVein.add(poolEdge)))
  const flat=smoothstep(.77,.991,geomN.y)
  const rippleTilt=vec3(waterSlope.x,0,waterSlope.y).mul(film.mul(.041))
  const wetNormal=normalize(mix(facet,geomN,film.mul(.32).mul(rough.oneMinus())).add(rippleTilt)).toVar()
  const view=transformNormalByInverseViewMatrix(vec3(0,0,1),cameraViewMatrix)
  const response=filmResponse({zones,film,pool,rough,crack:etched,flat,wet,rockLit,wetNormal,view,grain})
  // Still water appears only once the shared precipitation reservoir fills.
  // Keep the underlying silt visible and vary sky return with small capillaries.
  const normal=normalize(vec3(waterSlope.x.mul(.083),1,waterSlope.y.mul(.126)))
  const ripple=normal.z.mul(6.2).add(normal.x.mul(2.6))
  const skyBand=clamp(ripple.mul(.55).add(basin.mul(.43)).add(shear.mul(.32))
    .add(rockLit.mul(.22)).sub(shelter.mul(.31)),0,1)
  const skySweep=noise(wash.mul(vec2(.016,.037)).add(waterSlope.mul(.52)))
  const reflected=mix(vec3(.122,.148,.152),vec3(.611,.643,.662),skyBand.mul(.62).add(skySweep.mul(.38)))
    .add(grit.sub(.5).mul(.031)).add(ripple.mul(.28))
  const shallow=pool.mul(flat).mul(float(1).sub(rough.mul(.27)).sub(poolEdge.mul(.22)))
  const meniscus=poolEdge.mul(film).mul(smoothstep(.48,.76,scours)).mul(beam)
  const specks=vec3(.18,.175,.147).mul(lipCatch.mul(.9).add(polish.mul(.78)).add(wear.y.mul(film).mul(.42)))
  const road=mix(matte.add(shine).add(specks),response.sheen,response.skyWeight)
  const puddles=mix(road,reflected,shallow.mul(.81))
    .add(vec3(.154,.166,.176).mul(meniscus))
  const exposed=smoothstep(.53,.94,field.g).mul(smoothstep(10,41,w.y))
  const border=max(max(slope,exposed.mul(.79)),smoothstep(.035,.52,float(1).sub(geomN.y)))
  colour.assign(mix(puddles,rock,border))
  const receiver=mix(response.receiver,float(1),shallow).mul(border.oneMinus())
  return {facet,rough,grains:apron,wetNormal,filmWear,rockiness,fines,receiver}
}
