import * as T from 'three'
import {If, abs, cameraViewMatrix, clamp, dot, exp, float, max, mix, normalize, smoothstep, transformNormalByInverseViewMatrix, uniform, vec2, vec3, vec4} from 'three/tsl'
import {seeded} from '../terrain/surface.ts'
import {steelBuilder} from '../night-shift/metalwork.mjs'
import {pole,bulb} from './road-lamp.mjs'

// A falloff following the chamfered walls, evaluated on the live ground mesh.
// This shares the slope, wetness, weather and depth used by the rest of Storm.
export function footingShader(mount,storm,lamps,windows=[]) {
  const inverse=uniform(mount.matrixWorld.clone().invert())
  const enabled=uniform(1),postHeight=uniform(-500)
  const emitters=lamps.map(({x,y,z})=>new T.Vector3(x,y,z).applyMatrix4(mount.matrixWorld))
  const panes=windows.map(({x,y,z,heat})=>({
    centre:new T.Vector3(x,y,z).applyMatrix4(mount.matrixWorld),heat,
  }))
  function shade({world,geomN,colour,wetNoise,rainy,film,pool,slope,rockLit,waterSlope=vec2(0)},finish) {
    const eye=transformNormalByInverseViewMatrix(vec3(0,0,1),cameraViewMatrix)
    const along=eye.xz.div(max(.25,eye.y))
    const up=smoothstep(.21,.61,slope).oneMinus()
    const forward=normalize(eye.xz)
    const across=vec2(forward.y,forward.x.negate())
    // The shared pool field determines where the long return can exist.
    // Thin mineral films have their own directional response outside it.
    const flat=smoothstep(.88,.98,geomN.y).mul(up)
    const flood=smoothstep(.18,.96,storm).mul(smoothstep(.025,.69,pool))
    // A thin film inherits the chipped mineral faces, unlike a level pool.
    // Keep a sharp reflection on polished facets and a rougher return from
    // small misaligned chips. Both depend on the actual light half-vector.
    const joints=finish?smoothstep(.026,.52,finish.grains.r).oneMinus():float(1)
    function wetSlate(x,y,z,reach){
      if(!finish)return float(0)
      const {grains,rough,filmWear=float(0),rockiness=float(0),
        fines=float(0),wetNormal=finish.facet}=finish
      const toLens=vec3(x,y,z).sub(world)
      const radius2=dot(toLens,toLens)
      const grazed=smoothstep(.79,.962,geomN.y).mul(up)
      const wet=film.mul(float(1.67).sub(film.mul(.67))).mul(storm)
        .mul(smoothstep(.03,.91,pool).oneMinus()).mul(grazed)
      const result=float(0).toVar()
      If(wet.greaterThan(.002).and(radius2.lessThan(reach*reach)).and(toLens.y.greaterThan(2)),()=>{
        const beam=normalize(toLens)
        const half=normalize(eye.add(beam))
        const polish=clamp(filmWear.mul(.64).add(rockiness.mul(.5))
          .add(grains.g.mul(.53)).sub(fines.mul(.46)),0,1)
        const scuff=clamp(rough.mul(.63).add(fines.mul(.39)).add(polish.oneMinus().mul(.23)),0,1)
        // Limited tilt per slab. Exposed bevels catch light on only one
        // side of a seam, instead of drawing bright outlines around it.
        const tilt=vec2(grains.g.sub(.55),grains.a.sub(.5)).mul(vec2(.22,.27))
        const n=normalize(mix(geomN,wetNormal,.76).add(vec3(tilt.x,0,tilt.y)))
        const delta=half.xz.sub(n.xz.mul(half.y.div(max(.36,n.y))))
        const sx=dot(delta,across), sz=dot(delta,forward)
        const spread=vec2(.065,.134).add(vec2(.108,.173).mul(scuff))
        const a=vec2(sx,sz).div(spread)
        const d=float(1).add(dot(a,a))
        const spec=float(1).div(d.mul(d))
        const chip=exp(sx.mul(sx).mul(-10.8).sub(sz.mul(sz).mul(6.9)))
        // The grain atlas defines the joints in the daylight albedo. Keep
        // them open in the film and interrupt it with fissures in the silt.
        const breakage=wetNoise(world.xz.mul(vec2(.101,.213)).add(grains.g.mul(.43)))
        const split=smoothstep(.01,.084,abs(breakage.sub(.54)))
        const intact=joints.mul(split.mul(.78).add(.22))
        const fleck=smoothstep(.24,.74,grains.g.add(grains.b.mul(.59)).add(breakage.sub(.5).mul(.45)))
        const flakes=chip.mul(fleck).mul(grains.b.mul(.74).add(.49))
        const sheen=spec.mul(polish.mul(.91).add(1.08)).add(flakes)
        const shadow=rockLit.mul(.59).add(.41)
        const falloff=smoothstep(.13,1,radius2.div(reach*reach)).oneMinus()
        const incident=smoothstep(.02,.47,dot(n,beam)).mul(smoothstep(2,11,toLens.y))
        result.assign(sheen.mul(wet).mul(intact).mul(polish.mul(.64).add(.58))
          .mul(shadow).mul(falloff).mul(incident))
      })
      return result
    }
    function waveReturn(q,height,width,depth,reach){
      // First-order shift of the reflected ray on a tilted water facet.
      // The same two slopes bend the sky and the SSR ray, with the same sign.
      const chop=vec2(waterSlope.x,waterSlope.y)
      const tilt=chop.mul(mix(.083,.041,pool))
      const shift=tilt.add(along.mul(dot(tilt,along))).mul(height.mul(2))
      const ray=q.add(shift)
      const grain=wetNoise(world.xz.mul(.55))
      const scale=wetNoise(world.xz.mul(vec2(.075,.169)).add(grain.mul(.34)))
      const crease=wetNoise(world.xz.mul(vec2(.049,.48)).add(scale.mul(.44)))
      const viewSlope=dot(chop,forward)
      const crossSlope=dot(chop,across)
      const longitudinal=dot(ray,forward).add(scale.sub(.5).mul(4.5))
      const t=smoothstep(0,reach,longitudinal)
      const rough=grain.mul(.29).add(scale.mul(.39)).add(crease.mul(.32))
      const roughness=smoothstep(.24,.8,rough)
      const seam=smoothstep(.19,.49,rough.add(viewSlope.mul(.46)))
      const f=longitudinal.div(depth)
      const near=exp(f.mul(f).mul(-1.35))
      // A narrow unbroken ray is uncommon. Smooth facets return a slim
      // filament. Tipped crests break off into short, transverse flecks.
      const eccentric=dot(ray,across).div(width).add(scale.sub(.5).mul(.47))
      const x=abs(eccentric)
      const filament=exp(x.mul(x).mul(-28)).mul(smoothstep(.07,.27,abs(viewSlope)).oneMinus())
      const crest=crease.sub(.5).mul(.6).add(viewSlope.mul(1.38))
        .add(grain.sub(.5).mul(.29)).add(crossSlope.mul(.26))
      const facet=smoothstep(.035,.255,abs(crest)).oneMinus()
      const barWidth=roughness.mul(.78).add(.29).mul(float(1).sub(t.mul(.49)))
      const band=smoothstep(.19,1.18,x.div(barWidth)).oneMinus()
      const flecks=band.mul(facet.mul(facet)).mul(seam)
      const tail=smoothstep(-depth*1.42,0,longitudinal).mul(t.oneMinus())
      const haze=exp(x.mul(x).mul(-1.18)).mul(seam).mul(roughness.mul(.32).add(.068))
      const returnGlint=filament.mul(.59).add(flecks.mul(1.32)).add(haze)
        .mul(tail.add(near.mul(.31))).mul(flood)
      // No capillary trail on exposed stone. Moist grit only glows where
      // its own broken film catches the lamp, close to the ray centre.
      const skin=exp(x.mul(x).mul(-1.16)).mul(near).mul(roughness).mul(seam)
        .mul(crease.mul(1.16).add(.34))
      const filmGlint=skin.mul(film).mul(storm).mul(float(.57).sub(pool.mul(.39)))
        .mul(mix(joints,1,pool))
      return filmGlint.add(returnGlint)
    }
    function reflected(x,y,z,width,depth,reach){
      const height=float(y).sub(world.y)
      const ray=world.xz.sub(vec2(x,z))
      const q=ray.sub(along.mul(height))
      const alongRay=dot(q,forward)
      const exposed=smoothstep(2,14,height).mul(smoothstep(0,11,dot(ray,forward))).mul(flat)
      const result=float(0).toVar()
      // Keep capillary sampling inside the projected light lobe.
      If(exposed.greaterThan(.001).and(abs(dot(q,across)).lessThan(width*3.8))
        .and(alongRay.greaterThan(-depth*2.6)).and(alongRay.lessThan(reach+6)),()=>{
        result.assign(waveReturn(q,height,width,depth,reach).mul(exposed))
      })
      return result
    }
    // Bound the highlight in display space before the shared linear pass.
    // A bright sky reflection should not bleach a warm lamp to white.
    function warmGlint(power){
      const gold=mix(vec3(1,.563,.20),vec3(1.28,.923,.489),smoothstep(.34,1.51,power))
      const headroom=max(vec3(0),gold.sub(colour))
      colour.addAssign(headroom.mul(exp(power.mul(-2.21)).oneMinus()))
    }
    const p=inverse.mul(vec4(world,1)).xyz
    const q=p.xz.add(vec2(115,21))
    const r2=dot(q,q)
    If(enabled.greaterThan(.5).and(r2.lessThan(10201)),()=>{
      const straight=max(abs(q.x).sub(52),abs(q.y).sub(63))
      const edge=max(straight,q.x.add(q.y).sub(95.85).mul(.7071))
      const fade=smoothstep(83,101,r2.sqrt()).oneMinus().mul(smoothstep(.37,.86,slope).oneMinus())
      const gravel=wetNoise(q.mul(.68))
      const soil=wetNoise(q.mul(.122).add(vec2(gravel,gravel.mul(.48))))
      const wash=wetNoise(q.mul(.044)).add(soil.mul(.42))
      const foot=smoothstep(.4,8.6,edge.add(gravel.mul(1.85))).oneMinus()
      const deposit=smoothstep(3.5,23,edge.add(wash.mul(18)).sub(13)).oneMinus()
      const oxide=mix(vec3(.158,.155,.153),vec3(.38,.266,.175),soil)
        .mul(float(.65).add(gravel.mul(.56))).mul(float(1).sub(rainy.mul(.28)))
      const stain=mix(colour,oxide,deposit.mul(float(.14).add(wash.mul(.39))))
      // A small, rough pool of reflected window light below each sill.
      const spread=(x,z,w,d)=>{
        const a=p.xz.sub(vec2(x,z)).div(vec2(w,d))
        return exp(dot(a,a).negate())
      }
      // Rust runs from the paired return, the winch and the chocked riser
      // rings. Only the first few feet of wall collect dark, compacted mud.
      const scale=spread(-54,-26,13,6).add(spread(-105,46,6.6,10))
        .add(spread(-132,50,12,7)).mul(smoothstep(.24,.72,soil.add(gravel.mul(.17))))
      const flecks=spread(-62,-2,9,15).add(spread(-91,43,9,7))
        .mul(smoothstep(.69,.94,gravel)).mul(.29)
      const corroded=mix(stain,vec3(.37,.185,.082).mul(.8).mul(wash.add(.38)),scale.mul(.72))
      const shadowed=corroded.mul(float(1).sub(foot.mul(.58)).sub(flecks))
      const furnace=spread(-57,-10,13,23).mul(.15)
      const pools=spread(-54,-41,17,14).add(spread(-66,39,14,13))
      const gate=pools.mul(.23).add(furnace).mul(float(.045).add(storm))
        .mul(float(.53).add(soil.mul(.77)))
      const split=mix(1,joints.mul(.68).add(.32),film.mul(pool.oneMinus()))
      const lit=shadowed.add(vec3(1,.56,.21).mul(gate.mul(1.35)).mul(split))
      colour.assign(mix(colour,lit,fade))
    })
    // Light from the high doorway also reaches the lower road. Do not crop
    // the wet return to the small ground-contact mask around the foundation.
    If(enabled.greaterThan(.5).and(storm.greaterThan(.01)).and(r2.lessThan(260*260)),()=>{
      const glints=float(0).toVar()
      for(const [i,{x,y,z}] of emitters.entries()){
        // The recessed loading lamp has a smaller aperture than the open
        // corner door. Leave a dark step between the bench and low route.
        const band=i===0 ? reflected(x,y,z,11.4,23,75).mul(.77)
          : reflected(x,y,z,17,36,143)
        const apronGlints=wetSlate(x,y,z,i===0 ? 103 : 125).mul(i===0 ? 1.12 : 1.61)
        glints.assign(max(glints,band.add(apronGlints)))
      }
      // The low panes face the loading apron. They can show on nearby
      // wet chips even when the higher lamp is hidden behind a step.
      If(p.x.greaterThan(-66).and(r2.lessThan(128*128)),()=>{
        for(const {centre,heat} of panes){
          const returnLight=wetSlate(centre.x,centre.y,centre.z,61)
          glints.addAssign(returnLight.mul(heat*.54))
        }
      })
      const decay=smoothstep(214,260,r2.sqrt()).oneMinus()
      warmGlint(glints.mul(decay))
    })

    const offset=world.xz.sub(vec2(bulb.x,bulb.z))
    If(enabled.greaterThan(.5).and(postHeight.greaterThan(-100)).and(dot(offset,offset).lessThan(218*218)),()=>{
      const d=world.xz.sub(vec2(pole.x,pole.z))
      const foot=max(abs(d.x),abs(d.y))
      const grit=wetNoise(world.xz.mul(.43))
      const base=smoothstep(5,14,foot.add(grit.mul(3))).oneMinus()
      const drain=smoothstep(6,26,foot.add(grit.mul(13))).oneMinus()
      const tint=mix(colour,vec3(.25,.157,.093),drain.mul(.41))
      colour.assign(tint.mul(float(1).sub(base.mul(.54))))
      If(storm.greaterThan(.01),()=>{
        const lensY=postHeight.add(bulb.height)
        const shine=reflected(bulb.x,lensY,bulb.z,17.8,48,138)
        const bed=offset.sub(vec2(1,17)).div(vec2(34,48))
        const broken=wetNoise(world.xz.mul(vec2(.092,.17))).add(.34)
        const light=exp(dot(bed,bed).negate()).mul(broken).mul(up).mul(storm)
          .mul(mix(1,joints.mul(.72).add(.28),film.mul(pool.oneMinus())))
        const faded=smoothstep(181,218,dot(offset,offset).sqrt()).oneMinus()
        const wetStone=wetSlate(bulb.x,lensY,bulb.z,153)
        colour.addAssign(vec3(1,.55,.2).mul(light.mul(.21)).mul(faded))
        warmGlint(shine.add(wetStone.mul(.89)).mul(faded))
      })
    })
  }
  return {enabled,postHeight,shade}
}

// The terrain has already been fitted to the unchanged blocked outcrop.
// Sample that fitted surface rather than the pre-fit rock or the lab's y=0.
export function buildFooting(mount,region,relief) {
  const rng=seeded(28637576)
  const kit=steelBuilder('foundry.approach',-4)
  const {bar,rod,add,pipe}=kit
  const pt=new T.Vector3()
  const m=mount.matrixWorld
  const sy=new T.Vector3().setFromMatrixScale(m).y
  const sample=(x,z,margin=0)=>{
    pt.set(x,0,z).applyMatrix4(m)
    if(region.walkable({x:pt.x,y:pt.z})||region.fieldAt(pt.x,pt.z).ramp)return null
    for(let i=0;i<8&&margin;i++){
      const a=i*Math.PI/4
      if(region.walkable({x:pt.x+Math.cos(a)*margin,y:pt.z+Math.sin(a)*margin}))return null
    }
    const h=(relief.heightAt(pt.x,pt.z)-pt.y)/sy
    return Math.abs(h+3)<2?h:null
  }
  const steel=0x50606a, oxide=0x8e4826, lip=0xa39374, black=0x2b3336
  // Two small threshold flights. Their widths fit behind the existing crest.
  function stairs(x,z,angle,w){
    const c=Math.cos(angle),s=Math.sin(angle)
    const at=(u,v,h)=>[x+u*c+v*s,h,z-u*s+v*c]
    const h=sample(x+8*s,z+8*c,12)
    if(h===null)return
    const block=(u,v,top,width,depth,base,color)=>{
      const g=new T.BoxGeometry(width,top-base,depth).rotateY(angle)
      add(g.translate(...at(u,v,(top+base)*.5)),color)
    }
    for(let i=0;i<5;i++){
      const y=T.MathUtils.lerp(-.35,h,(i+.06)/5)
      block(0,1.34+i*1.69,y,w,1.72,h-1.8,i%2?steel:0x525253)
      block(0,2.12+i*1.69,y+.07,w+.1,.24,y-.18,lip)
      if(i===0||i===4)for(let j=0;j<7;j++)block((j-3)*1.86,1.5+i*1.69,y+.09,1.03,.4,y-.06,0xce8637)
    }
    for(const sign of [-1,1]){
      const u=sign*(w*.5-.43)
      for(const v of [1.8,7.9]){
        const base=v<4?-.4:h+.3
        rod(at(u,v,base),at(u,v,base+4.7),.29,steel)
        rod(at(u,v,base),at(u,v,base+.71),.57,oxide)
      }
      rod(at(u,1.8,4.3),at(u,7.9,h+5),.235,lip)
    }
  }
  stairs(-74.35,31.65,Math.PI/4,16.5)
  stairs(-64.59,-43.125,Math.PI/2,17.8)
  // Low outwash accumulates irregularly beside walls, leaving doors clear.
  const tones=[0x635347,0x857360,0x443c38,0x3d4750,0x766555,0x4c4d45]
  for(const [x,z,dx,dz] of [[-161,45,66,0],[-60,-30,0,48],[-60,-74,0,19],[-170,-53,0,75],[-145,-87,65,0]]){
    const n=Math.floor(Math.hypot(dx,dz)*.28)
    for(let i=0;i<n;i++){
      const f=rng(),r=2.5+rng()*6.5
      for(let j=0;j<9;j++){
        const u=x+dx*f+(rng()-.5)*r*2,v=z+dz*f+(rng()-.5)*r*2
        if(u< -62&&u> -167&&v> -86&&v<43)continue
        const h=sample(u,v,5)
        if(h===null)continue
        const size=.35+rng()**2*1.83
        const rock=new T.IcosahedronGeometry(size,0)
        const g=rock.index?rock:rock.setIndex(Array.from({length:rock.attributes.position.count},(_,k)=>k))
        g.scale(1,.47+rng()*.24,.43+rng()*.54).rotateY(rng()*6.28)
        add(g.translate(u,h-.03,v),tones[Math.floor(rng()*tones.length)])
      }
    }
  }
  // A condensate return at the broken riser. Both ends are wall mounted.
  for(const z of [-27,-25.4]){
    pipe([[-66,7,z],[-62,6.7,z],[-60,4,z],[-60,1,z],[-58,-1,z],[-56,-4.7,z]],.51,oxide)
    rod([-60,1.51,z],[-60,2.3,z],.82,black)
    bar(-60,2,z,1.55,.33,1.61,lip)
  }
  for(const x of [-130,-113]){
    bar(x,2.36,41.2,6,.86,1.4,black)
    bar(x,2.37,41.96,4.4,.34,.15,0xff903f,0,1.3)
  }
  // Below the two return pipes, seat a short slotted sump on the terrace.
  // Its channels and rusty retaining lip die out before either staircase.
  const sump=sample(-55.5,-25.9,10)
  if(sump!==null){
    bar(-55.5,sump-.45,-25.9,6.35,1.49,13.7,0x1e2427)
    for(const x of [-58.6,-52.4])bar(x,sump+.36,-25.9,.48,.63,13.8,oxide)
    for(let i=0;i<11;i++){
      const z=-32.24+1.27*i
      if(i===4||i===5)continue
      bar(-55.5,sump+.39,z,6.1,.37,.46,i%3?steel:lip)
    }
    for(const x of [-58.54,-52.48])for(const z of [-32.1,-19.64]){
      rod([x,sump+.54,z],[x,sump+.83,z],.32,lip,6)
    }
  }
  // Chocked spare intake sleeves and an open flange against the river wall.
  // The fixture's visible ends face the same direction as the main manifold.
  const rack=sample(-134,49.3,11)
  if(rack!==null){
    for(const x of [-139,-129]){
      bar(x,rack+.11,49.3,1.64,1.88,10.37,black)
      for(const z of [44.51,54.09])bar(x,rack+1.28,z,1.47,1.82,1.45,lip)
    }
    const h=rack+3.41
    for(const [i,z] of [46.87,51.73].entries()){
      const x0=-142.12+i*1.36,x1=-126.12+i*1.14
      rod([x0,h,z],[x1,h,z],2.13,i?oxide:steel,12)
      for(const x of [x0+.46,x1-.46]){
        rod([x-.38,h,z],[x+.38,h,z],2.54,0x764332,12)
        rod([x-.14,h,z],[x+.14,h,z],2.59,lip,12)
      }
      rod([x1,h,z],[x1+.06,h,z],1.7,0x1d2021,12)
    }
    const ring=sample(-118,49,4.9)
    if(ring!==null) {
      add(new T.TorusGeometry(3.29,.67,6,18).rotateX(-Math.PI/2).translate(-118,ring+.54,49),oxide)
      for(let i=0;i<6;i++){
        const u=-118+Math.cos(i*Math.PI/3)*3.24,v=49+Math.sin(i*Math.PI/3)*3.24
        rod([u,ring+.97,v],[u,ring+1.48,v],.32,i===2?black:lip,6)
      }
    }
  }
  return kit.assemble()
}
