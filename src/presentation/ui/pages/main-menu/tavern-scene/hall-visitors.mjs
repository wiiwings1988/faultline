// A line member has exactly one body, even when they are also in a room.
// A table can introduce a visitor from another line, but never a floor pose.
import * as T from 'three'
import {storedAppearance} from '../tavern-avatars.ts'
import {physicalTable} from './camera.mjs'
import {specs} from './guest-rig.mjs'
import {exhibits,festival,tables} from './venue.mjs'
import {shadowLayer} from './inn-light.mjs'

const {PI,sin,cos,atan2,hypot}=Math
const {clamp,lerp}=T.MathUtils
const starcraft=new Set(['Marine','Zealot','zergling','reaver','high_templar'])

// Chairs are part of the room's static batches. Face the board from the
// gaps first, then from behind the chair backs in larger (up to 4v4) rooms.
const four=[1,5,3,7,0,4,2,6],two=[2,6,1,5,3,7,0,4]
const displays=[festival,...exhibits]
export function tablePose(index,seat,model){
  const table=tables[index],duel=table.kind==='duel'
  const step=(duel?two:four)[seat]
  const angle=table.turn+step*PI/4
  const behind=step%(duel?4:2)===0
  const gap=specs[model].tableGap??.85
  const r=table.r+gap+(behind?1.07:0)
  // Leave the edge of the gallery and the central exhibition clear even
  // for a large mount in the outer row. The gallery is in local coordinates.
  let x=clamp(table.x+r*sin(angle),-18.65,18.65)
  let z=clamp(table.z+r*cos(angle),-12.38,table.storey?-4.88:11.32)
  if(!table.storey)for(const item of displays){
    const dx=x-item.x,dz=z-item.z,d=hypot(dx,dz)
    const clearance=item.r+specs[model].radius+.15
    if(d>0&&d<clearance){
      x=item.x+dx*clearance/d
      z=item.z+dz*clearance/d
    }
  }
  return {x,z,yaw:atan2(table.x-x,table.z-z)}
}

// All projection finishes are private to this scene. Keep the source maps,
// cutouts, skinning and equipment, but cast no solid shadow into either pass.
function projections(){
  const cache=new Map(),clock={value:0}
  function finish(src,sc){
    const key=src.uuid+'/'+sc
    if(cache.has(key))return cache.get(key)
    const mat=src.clone()
    mat.transparent=true
    mat.depthWrite=false
    mat.forceSinglePass=true
    // Keep the original alpha test on cutouts. Opaque SC maps also use
    // the alpha channel as a dye mask, not as actual transparency.
    mat.customProgramCacheKey=()=>(sc?'hall-hologram':'hall-apparition')+'/'+src.transparent
    mat.onBeforeCompile=shader=>{
      shader.uniforms.hallTime=clock
      shader.vertexShader='varying vec3 hallWorld;\n'+shader.vertexShader.replace(
        '#include <project_vertex>','#include <project_vertex>\nhallWorld=(modelMatrix*vec4(transformed,1.)).xyz;')
      const tint=sc?`
        float scan=smoothstep(.5,.99,cos(hallWorld.y*98.-hallTime*3.2));
        float sweep=pow(max(0.,sin(hallWorld.y*3.4-hallTime*2.1)),13.);
        vec3 ink=mix(vec3(.025,.29,.92),vec3(.24,1.1,1.44),edge);
        outgoingLight=ink*(.37+1.22*tone+.41*scan+.49*sweep);
        diffuseColor.a*=.79+.21*scan;`:`
        float spell=sin(hallWorld.y*4.8+hallWorld.x*3.+hallWorld.z*2.3-hallTime*2.);
        float gold=smoothstep(.22,.93,edge+.18*spell+.28*tone);
        vec3 ink=mix(vec3(.53,.13,1.08),vec3(1.67,.85,.18),gold);
        outgoingLight=ink*(.56+1.23*tone+.32*edge+.085*spell);`
      shader.fragmentShader='varying vec3 hallWorld; uniform float hallTime;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
          diffuseColor.a=${src.transparent?'min(diffuseColor.a,.76)':'.76'};
          float tone=dot(diffuseColor.rgb,vec3(.24,.64,.12));
          float edge=pow(1.-clamp(abs(normal.z),0.,1.),1.65);
          ${tint}
          #include <opaque_fragment>`)
    }
    cache.set(key,mat)
    return mat
  }
  return {
    clock,
    apply(actor,model){
      const sc=starcraft.has(model)
      if(!cache.has(sc)){
        const halo=actor.contact.material.clone()
        halo.color.setHex(sc?0x309aff:0xc67aff)
        halo.blending=T.AdditiveBlending
        cache.set(sc,halo)
      }
      actor.contact.material=cache.get(sc)
      actor.anchor.traverse(o=>{
        if(!o.isMesh||!o.visible||o===actor.contact)return
        o.castShadow=o.receiveShadow=false
        o.layers.disable(shadowLayer)
        const convert=m=>m.isMeshStandardMaterial?finish(m,sc):m
        o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material)
      })
    },
    dispose(){for(const mat of cache.values())mat.dispose();cache.clear()}
  }
}

// Interpolate between the last displayed pose and the newest sample, never
// dead-reckon across a stop. Joining a table or changing floors is a cut.
function retarget(v,pose,time,cut){
  const {x,z,yaw}=pose
  if(!cut&&v.to.x===x&&v.to.z===z&&v.rawYaw===yaw)return
  const snap=cut||hypot(v.x-x,v.z-z)>3
  v.span=snap?0:clamp(time-v.start,.085,.23)
  v.start=time
  if(snap){v.x=x;v.z=z;v.yaw=yaw}
  v.from={x:v.x,z:v.z,yaw:v.yaw}
  const turn=yaw-v.yaw
  v.to={x,z,yaw:v.yaw+atan2(sin(turn),cos(turn))}
  // Compare the original angle on future snapshots, including wraparound.
  v.rawYaw=yaw
}

function advance(v,time,dt,onScreen){
  const u=v.span?Math.min(1,(time-v.start)/v.span):1
  const x=lerp(v.from.x,v.to.x,u),z=lerp(v.from.z,v.to.z,u)
  const travel=hypot(x-v.x,z-v.z)
  v.distance+=travel
  v.x=x
  v.z=z
  v.yaw=lerp(v.from.yaw,v.to.yaw,u)
  if(!v.actor)return
  v.actor.anchor.position.set(x,0,z)
  v.actor.anchor.rotation.y=v.yaw
  // Keep remote shadows moving when the camera looks elsewhere. The
  // actor's accumulated stride still uses every interpolated metre.
  if(time-v.lastPose<.135&&!onScreen(v.actor)){
    v.actor.anchor.fresh=travel>0
    return
  }
  v.lastPose=time
  v.actor.pose(time,dt?travel/dt:0,v.distance)
}

// Only the per-instance skeleton and the contact plane belong to a visitor.
// Guest paint, rig geometry, clips and image maps are shared with the hall.
function remove(v){
  if(!v.actor)return
  const {anchor,mixer,contact}=v.actor
  anchor.removeFromParent()
  mixer.stopAllAction()
  mixer.uncacheRoot(mixer.getRoot())
  anchor.traverse(o=>o.skeleton?.dispose())
  contact.geometry.dispose()
}

export function createHallVisitors(library,floors,spawn){
  const visitors=new Map(),projection=projections(),failed=new Set(),pending=new Set()
  let time=0,disposed=false,line=null
  function request(model){
    if(library.people.has(model)||pending.has(model)||failed.has(model))return
    pending.add(model)
    // The only input to library.avatar is the canonical model from the
    // installed appearance list (including previously equipped characters).
    library.avatar(model).then(()=>{
      if(!library.people.has(model))failed.add(model)
    }).catch(error=>{
      if(!disposed)console.warn('酒馆来客载入失败',model,error)
      failed.add(model)
    }).finally(()=>pending.delete(model))
  }
  function sync(person,table,seat,projected,changingLine){
    const id=person.id
    const model=storedAppearance(person.avatar)?.model??'Marine'
    let v=visitors.get(id)
    if(v&&(v.model!==model||v.projected!==projected)){
      remove(v)
      visitors.delete(id)
      v=undefined
    }
    if(!v){
      request(model)
      v={id,model,projected,distance:0,lastPose:-1}
      visitors.set(id,v)
    }
    const cut=changingLine||v.table!==table||v.seat!==seat||!v.to
    v.table=table
    v.seat=seat
    const pose=table===null?person:tablePose(table,seat,model)
    retarget(v,pose,time,cut)
    if(v.actor&&cut)mount(v)
  }
  function mount(v){
    v.lastPose=-1
    const floor=floors[tables[v.table]?.storey??0]
    if(v.actor.anchor.parent!==floor)floor.add(v.actor.anchor)
    v.actor.anchor.position.set(v.x,0,v.z)
    v.actor.anchor.rotation.y=v.yaw
    v.actor.anchor.fresh=true
  }
  return {
    /** @param {import('../../../../../application/contracts.ts').TavernSnapshot|null} state */
    set(state){
      const self=state?.self.id
      const people=new Map(state?.people.map(p=>[p.id,p]))
      const seated=new Set(),occupied=new Map(),displays=new Map()
      const changingLine=line!==state?.line
      line=state?.line
      for(const room of state?.tables??[]){
        const table=physicalTable(room.slot)
        if(!Number.isInteger(table)||(!room.seats.length&&!room.proposalId))continue
        const seats=room.seats.slice(0,8)
        occupied.set(table,room)
        // A proposal lights the selected map even before anyone is admitted.
        // Only confirmed seats may move an actual character to the table.
        if(room.proposalId)displays.set(table,room)
        seats.forEach((person,seat)=>{
          if(person.id===self||seated.has(person.id))return
          // The room outlives its members' visit to the actual hall. A
          // teammate in setup has no free-walking pose on either line.
          const here=people.get(person.id)
          if(here?.roaming||person.roaming)return
          seated.add(person.id)
          displays.set(table,room)
          const projected=!here&&Number.isInteger(person.line)&&person.line>0&&person.line!==line
          sync(here??person,table,seat,projected,changingLine)
        })
      }
      for(const p of people.values()){
        if(p.id===self||seated.has(p.id))continue
        if(![p.x,p.z,p.yaw].every(Number.isFinite)){people.delete(p.id);continue}
        sync(p,null,null,false,changingLine)
      }
      for(const [id,v] of visitors){
        if(id!==self&&(seated.has(id)||people.has(id)))continue
        remove(v)
        visitors.delete(id)
      }
      return {self,occupied,displays,count:visitors.size}
    },
    update(t,onScreen){
      const dt=t-time
      time=projection.clock.value=t
      // Spread a busy line's skeleton clones over consecutive menu frames.
      let budget=2
      for(const v of visitors.values()){
        const model=failed.has(v.model)?'Marine':v.model
        if(!v.actor&&budget&&library.people.has(model)){
          budget--
          v.actor=spawn(model,v.projected)
          if(v.projected)projection.apply(v.actor,v.model)
          mount(v)
        }
        advance(v,time,dt,onScreen)
      }
    },
    forEachPerson(fn){
      for(const v of visitors.values())if(v.actor)fn(v.id,v.actor,specs[v.model].radius,v.projected)
    },
    dispose(){
      disposed=true
      for(const v of visitors.values())remove(v)
      visitors.clear()
      projection.dispose()
    }
  }
}
