import {BoxGeometry,Group,IcosahedronGeometry,InstancedMesh,MathUtils,MeshStandardMaterial,
  Object3D,Vector3,DynamicDrawUsage} from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

// These are local accents for real fatal events. Native Death/Decay/Dissipate
// still supplies the model's skeleton and determines the settled silhouette.
const themes = {
  wc_human:{plate:0xa9b5c5,spirit:0xffdc98},
  wc_orc:{plate:0xb18a56,spirit:0xf0a462},
  wc_undead:{plate:0x667476,spirit:0x79eaba},
  wc_nightelf:{plate:0x749454,spirit:0xac93ef},
}
const {clamp,smoothstep}=MathUtils
const seed=(id,i)=>((Math.sin(id*1.723+i*42.391)*23451.919)%1+1)%1

// Several magical and artificial models carry the game's Biological
// attribute. Their contact and death visuals still need their actual material.
export function wcDeathMaterial(spec) {
  if (spec.attributes.includes('Mechanical')) return 'metal'
  const code=spec.rawcode
  if (['ewsp','hwat','hwt2','hwt3','npn1','npn2','npn3','ntor','even','ospm'].includes(code)) return 'spirit'
  if (['emtg','nggr','ngrk','ngst','ninf'].includes(code)) return 'stone'
  if (['efon','nwad','oeye','ohwd','osp1','osp2','osp3','osp4'].includes(code)) return 'wood'
  if (['ufro','uske','uskm'].includes(code)) return 'bone'
  return spec.undead?'ichor':'blood'
}

export function deathArtProfile(spec,reason,air,hasDeath=true) {
  const surface=wcDeathMaterial(spec)
  const mechanical=surface==='metal'
  const ethereal=!hasDeath || surface==='spirit'
  const rigid=['metal','stone','wood','bone'].includes(surface)
  const theme=themes[spec.race] ?? themes.wc_human
  const wound={metal:theme.plate,stone:0x8b8983,wood:0x695037,bone:0xabb0a0,
    ichor:0x536d37,blood:0x75251d,spirit:theme.spirit}[surface]
  // Construction has its own partially-built shell, materials and debris.
  if (spec.building || reason==='remove' || reason==='under_construction') return {mechanical,ethereal,rigid}
  let accent
  switch (reason) {
    case 'blast': accent={kind:'burst',color:wound,life:1.25,count:8}; break
    case 'squish': accent={kind:'spread',color:wound,life:.82,count:6}; break
    case 'eviscerate': accent={kind:'cut',color:wound,life:.9,count:6}; break
    case 'silentkill': accent={kind:'cut',color:wound,life:.42,count:3}; break
    case 'fire': accent={kind:'embers',color:0xe97925,life:1.25,count:7}; break
    case 'disintegrate': accent={kind:'erosion',color:0x98cd59,life:1.15,count:8}; break
    case 'timeout': accent={kind:'ascend',color:theme.spirit,life:.96,count:6}; break
    case 'salvage': accent={kind:'recover',color:theme.plate,life:.96,count:6}; break
    case 'normal':
      if (ethereal) accent={kind:'ascend',color:theme.spirit,life:.96,count:6}
      else if (rigid) accent={kind:'burst',color:wound,life:1.25,count:7}
      else if (air) accent={kind:'spread',color:wound,life:1.2,count:5}
      break
  }
  if (ethereal && accent && ['burst','cut','spread'].includes(accent.kind)) {
    accent={kind:'ascend',color:theme.spirit,life:.84,count:6}
  }
  return {mechanical,ethereal,rigid,accent}
}

const noFall = new Set(['timeout','salvage','remove','eat','disintegrate'])
const retreat = new Set(['timeout','salvage','eat','remove'])
const _rigidShardGeo = new BoxGeometry(1,1,1)
const _organicShardGeo = new IcosahedronGeometry(.7,0)
const _accentMatPool = [[],[]]
const _groundProbe = new Vector3()

function acquireAccentMaterial(color,luminous) {
  const bucket=_accentMatPool[luminous?1:0]
  const mat=bucket.pop()
  if (mat) {
    mat.color.setHex(color)
    mat.emissive.setHex(luminous?color:0x000000)
    mat.emissiveIntensity=luminous?.9:0
    mat.opacity=1
    return mat
  }
  return new MeshStandardMaterial({color,roughness:.85,transparent:true,depthWrite:false,
    emissive:luminous?color:0x000000,emissiveIntensity:luminous?.9:0})
}

function releaseAccentMaterial(mat,luminous) {
  if (!mat) return
  const bucket=_accentMatPool[luminous?1:0]
  if (bucket.length<12) {
    mat.opacity=1
    if (!bucket.includes(mat)) bucket.push(mat)
    return
  }
  mat.dispose()
}

/** The secondary pose is relative to the model's original rig transform.
 * It never writes to the entity, root heading or any shared geometry. */
export function deathArtPose(reason,profile,age,fallTime,air,lift,hasDeath,sign) {
  const t=smoothstep(age,0,Math.max(.12,fallTime))
  const strike=Math.sin(Math.PI*smoothstep(age,0,.4))
  const pose={x:0,z:0,drop:0,sx:1,sy:1,sz:1,coverage:1,
    altitude:air && !noFall.has(reason)?Math.max(0,lift-85*age*age):lift}
  if (air && !noFall.has(reason)) {
    // Lose lift and roll gently until the first ground contact. Don't leave
    // a rotated flying hull embedded in the ground once the native clip lands.
    const descending=lift>0 ? Math.sqrt(clamp(1-pose.altitude/lift,0,1))*(pose.altitude/lift) : 0
    pose.z+=sign*descending*(profile.mechanical ? 1.8 : 1.25)
    pose.x-=descending*.75
  }
  switch(reason) {
    case 'blast': pose.z+=sign*strike*.31;pose.x-=strike*.19; break
    case 'squish': {
      const crush=smoothstep(age,0,.18)*(1-smoothstep(age,.25,Math.max(.46,fallTime)))
      pose.sy=1-.7*crush;pose.sx=pose.sz=1+.27*crush;pose.drop=.18*crush
      break
    }
    case 'eviscerate': pose.x=.65*strike;pose.z+=sign*.39*strike;pose.sy=1-.18*strike;break
    case 'silentkill': {
      const buckle=Math.sin(Math.PI*smoothstep(age,0,.62))
      pose.x=.38*buckle;pose.z+=sign*.09*buckle;pose.sy=1-.23*buckle
      break
    }
    case 'electrocute': {
      const shock=(1-smoothstep(age,.12,.82))*Math.sin(age*53)
      pose.x=shock*.21;pose.z+=sign*(shock*.25+.19*strike)
      pose.sy=1+.08*shock; break
    }
    case 'disintegrate': {
      const dissolve=smoothstep(age,.08,Math.min(1.2,Math.max(.45,fallTime)))
      pose.sx=pose.sz=1-.53*dissolve;pose.sy=1-.4*dissolve
      pose.x=.46*dissolve;pose.coverage=1-dissolve;break
    }
    case 'eat': {
      const gulp=smoothstep(age,.04,.55)
      pose.sx=pose.sz=1-.68*gulp;pose.sy=1-.92*gulp;pose.x=.65*gulp
      pose.coverage=1-smoothstep(age,.22,.55);break
    }
    case 'timeout':
      pose.sy=1+.15*Math.sin(t*Math.PI);pose.sx=pose.sz=1-.32*t
      pose.coverage=1-smoothstep(age,.06,.94);break
    case 'salvage':
      pose.sx=pose.sz=1-.57*t;pose.sy=1-.77*t
      pose.coverage=1-smoothstep(age,.34,.96);break
    case 'remove': pose.coverage=0;break
  }
  // Spirits without a native death track taper as their light rises;
  // ordinary deaths retain their native animated body and its decay tracks.
  if (!hasDeath && !retreat.has(reason) && reason!=='disintegrate') {
    const fade=smoothstep(age,.06,.82)
    pose.sy=1-.5*fade;pose.sx=pose.sz=1-.28*fade
    pose.coverage=1-fade
  }
  return pose
}

export class DeathAccent {
  constructor(body,event,profile,origin,lift) {
    this.body=body
    this.plan=profile.accent
    this.id=event.subject.id
    this.origin=origin.clone()
    this.lift=lift
    this.extent=clamp(body.bounds?.maxY ?? body.spec.r*2,12,100)
    this.radius=clamp(body.spec.r,7,45)
    this.group=new Group()
    // One short-lived draw per infrequent fatal event, using a single small
    // geometry and material. Fragments are visual and cannot become corpses.
    const {kind,color,count}=this.plan
    const luminous=['embers','erosion','ascend'].includes(kind)
    this.luminous=luminous
    this.geometry=profile.rigid && !luminous ? _rigidShardGeo : _organicShardGeo
    this.material=acquireAccentMaterial(color,luminous)
    this.mesh=new InstancedMesh(this.geometry,this.material,count)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.renderOrder=luminous?RENDER_ORDER.VFX_GLOW:RENDER_ORDER.MODEL_TRANSPARENT
    this.mesh.frustumCulled=false
    this.group.add(this.mesh)
    body.root.add(this.group)
    this.part=new Object3D()
    // Only actual visible hit direction can bias the cut. Radial fragments
    // have a deterministic spread even if that direction is redacted.
    this.bearing=event.hitAngle==null ? this.id*2.39996 : event.hitAngle+body.root.rotation.y
  }

  update(age) {
    if (this.disposed) return
    const {kind,life,count}=this.plan
    if (age>=life) {this.dispose();return}
    const t=clamp(age/life,0,1)
    this.material.opacity=1-smoothstep(t,.58,1)
    const {body,origin,radius,extent,part}=this
    const follow=['embers','erosion','ascend','recover'].includes(kind)
    const currentLift=body.root.position.y
    for (let i=0;i<count;i++) {
      const f=seed(this.id,i), k=seed(this.id,i+13), a=this.id*2.39996+i*2.39996
      let angle=a, reach=0, h=origin.y
      let sx=1, sy=1, sz=1
      if (kind==='burst' || kind==='spread' || kind==='cut') {
        if (kind==='cut') angle=this.bearing+Math.PI/2+(i%2)*Math.PI+(f-.5)*.48
        const travel=clamp(t/.72,0,1)
        reach=radius*(.3+f*.5)+radius*(.7+k)*(1-(1-travel)**2)
        const up=extent*((kind==='spread'?.28:kind==='cut'?.58:1.3)-k*.24)
        const initial=origin.y+this.lift
        // The ballistic arc reaches the ground by the last 28% of its
        // life. Pieces stay there for the remaining short fade.
        const gravity=(initial+up*.72)/(.72*.72)
        h=initial+up*t-gravity*t*t-currentLift
        sy=kind==='spread'?.42:.84;sz=kind==='cut'?2.1:1.2
      } else if (kind==='embers') {
        reach=radius*(.36+k*.55+t*.22);angle+=t*.7
        h=origin.y*(.7+f*.5)+extent*(t*.65)
        sy=1.75
      } else if (kind==='erosion') {
        reach=radius*(.5+f*.65)*(1+.6*t);angle+=t*2.8
        h=origin.y*(.38+k)+extent*(.25*t-.38*t*t)
        sy=1.7
      } else if (kind==='ascend') {
        reach=radius*(.5+f*.46)*(1-t*.88);angle+=t*4.6
        h=origin.y*(.45+k*.7)+extent*t*1.25
        sy=1+2*t
      } else if (kind==='recover') {
        reach=radius*(.55+f*.6)*(1-t);angle+=t*1.1
        h=origin.y*(.4+k*.65)+extent*Math.sin(t*Math.PI)*.44
        sy=.6;sz=1.7
      }
      const x=origin.x+Math.cos(angle)*reach, z=origin.z+Math.sin(angle)*reach
      const size=clamp(radius*(.10+f*.09),.85,4.2)
      // Clamp ballistic fragments to the live unit's terrain sample. Keep
      // the starting altitude after the aircraft itself has descended.
      const ground=follow ? 0 : this.groundAt(x,z)-currentLift
      part.position.set(x,Math.max(ground+size*.48,h),z)
      const spin=follow?t:Math.min(t,.72)
      part.rotation.set(f*4+spin*8,a+spin*2,k*5+spin*6)
      part.scale.set(size*sx,size*sy,size*sz)
      part.updateMatrix()
      this.mesh.setMatrixAt(i,part.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate=true
  }

  groundAt(x,z) {
    const fit=this.body.lastFit
    if (!fit) return 0
    // Query the same terrain as the actor. Convert the sampled ground point
    // back through its own tilt and heading so elevation is applied once.
    const world=this.body.root.localToWorld(_groundProbe.set(x,0,z))
    world.y=fit[4](world.x,world.z)
    return this.body.root.worldToLocal(world).y+this.body.root.position.y
  }

  dispose() {
    if (this.disposed) return
    this.disposed=true
    this.group.removeFromParent()
    this.mesh.dispose()
    releaseAccentMaterial(this.material,this.luminous)
    this.material=null
  }
}
