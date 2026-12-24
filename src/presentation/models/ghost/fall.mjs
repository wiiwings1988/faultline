import {MathUtils,Quaternion,Vector3} from 'three'
import {DeathSurface} from '../firebat/death-surface.mjs'
import {collapse} from './takes.mjs'

const quiet=new Set(['remove','salvage','timeout','under_construction'])
const cues={silentkill:'sc2:death_silent',eviscerate:'sc2:death_eviscerate',disintegrate:'sc2:death_acid',
  electrocute:'sc2:emp',eat:'sc2:death_eat',squish:'sc2:death_blood',blast:'sc2:explode'}
const X=new Vector3(1,0,0),Y=new Vector3(0,1,0)
const delta=new Quaternion(),q=new Quaternion(),p=new Vector3()
const forward=new Vector3(),across=new Vector3()
const gunPosition=new Vector3(),inverse=new Quaternion()
const {clamp,smoothstep:smooth,lerp}=MathUtils
const speedFor=type=>type==='silentkill'?1.14:type==='squish'?1.7:1

// The blast begins at t=0. Its preview key shows the first distinct pieces.
export const impactTime=(clip,type)=>type==='blast'?.18:clip.impact/speedFor(type)

function lowest(b,points){
  b.updateMatrix()
  let y=Infinity
  for(const point of points)y=Math.min(y,p.copy(point).applyMatrix4(b.matrix).y)
  return y
}

// A running or crouching ghost can already be below the first frame of the
// stand clip. Enter on its descending portion instead of pulling the hips up.
function entryTime(clip,height){
  const track=clip.tracks.find(t=>t.name==='B2_Chest.position')
  if(!track||height>=track.values[1]-.01)return 0
  for(let i=1;i<track.times.length;i++){
    const y=track.values[3*i+1]
    if(y>height)continue
    const prev=track.values[3*i-2]
    return lerp(track.times[i-1],track.times[i],(prev-height)/(prev-y))
  }
  return 0
}

// Store the support links relative to the carrier. A simple world-space
// crossfade between two gun angles would pull the folding feet out of the hub.
function capture(view){
  inverse.copy(view.gun.quaternion).invert()
  return view.joints.map((b,i)=>{
    const child=b.name.startsWith('G2_')
    const pos=b.position.clone(),rot=b.quaternion.clone()
    if(child){
      pos.sub(view.gun.position).applyQuaternion(inverse)
      rot.premultiply(inverse)
    }
    return {b,pos,rot,child,scale:b.scale.clone(),points:view.asset.supports[i]}
  })
}

export class GhostFall {
  constructor(view,event,style,{preview=false,clip=collapse}={}){
    const type=this.type=style==='char'?'fire':style==='explode'?'blast':event.deathType??'normal'
    this.view=view
    this.clip=clip
    this.preview=preview
    this.skin=view.local
    this.scale=view.scale
    this.initialHeight=this.skin.scale.y
    this.fullSequence=true
    this.noRupture=type!=='blast'&&type!=='fire'
    this.duration=quiet.has(type)?0:type==='fire'?6.4:type==='blast'?2.25:3.45
    this.failureSound=cues[type]
    this.origin=view.chest.position.clone()
    this.contact=new Vector3(0,.06,.04)
    this.id=event.subject.id
    this.side=this.id%2?1:-1
    this.speed=speedFor(type)
    this.initial=capture(view)
    this.palm=view.mesh.morphTargetInfluences[0]

    // A torso already committed to the floor settles forward in its own
    // direction. A partial deployment/pack can finish dropping from mid-air.
    const low=this.low=!preview&&(view.phase==='prone'||this.origin.y<1.03)
    this.dropTime=low ? .28*smooth(this.origin.y,.32,1.03) : 0
    this.heading=view.yaw??0
    this.hub=view.joints[view.asset.slots.get('G2_Pivot')]
    this.entry=low||preview?0:entryTime(clip,this.origin.y)
    this.impact=type==='blast'?0:(low?this.dropTime+.25:clip.impact-this.entry)/this.speed
    this.endPoseTime=type==='blast' ? .5 : low?this.impact+.32:(clip.duration-this.entry)/this.speed
    if(type==='fire'){
      // Rupture samples this once when creating the ash and ground smoke.
      if(low)this.contact.copy(this.origin)
      else{
        const track=clip.tracks.find(t=>t.name==='B2_Chest.position')
        const index=track.times.findIndex(time=>time>=clip.impact)
        this.contact.fromArray(track.values,index*3)
      }
      this.contact.y=.06
    }
    if(type==='disintegrate'||type==='eat')this.surface=new DeathSurface(type,event.subject.id)
    this.anchor=(out,i)=>out.copy([view.head,view.chest,view.gun][i%3].position).multiplyScalar(this.scale)
  }

  // Restore the incoming pose at weight 1. All samples start from either the
  // baked clip or this snapshot, even on backwards scrubs and repeated frames.
  inherit(weight){
    const {view,initial}=this
    const gun=view.gun
    inverse.copy(gun.quaternion).invert()
    gunPosition.copy(gun.position)
    for(const {b,pos,rot,scale,child} of initial){
      if(child)continue
      b.position.lerp(pos,weight)
      b.quaternion.slerp(rot,weight)
      b.scale.lerp(scale,weight)
    }
    for(const {b,pos,rot,scale,child} of initial){
      if(!child)continue
      b.position.sub(gunPosition).applyQuaternion(inverse).lerp(pos,weight)
        .applyQuaternion(gun.quaternion).add(gun.position)
      b.quaternion.premultiply(inverse).slerp(rot,weight).premultiply(gun.quaternion)
      b.scale.lerp(scale,weight)
    }
    const palm=view.mesh.morphTargetInfluences
    palm[0]=lerp(palm[0],this.palm,weight)
  }

  settle(seconds){
    const {view,dropTime}=this
    if(dropTime>0){
      view.pose('Prone',0)
      if(this.heading)view.rotateUpper(this.heading)
      this.inherit(1-smooth(seconds,0,dropTime))
    }else this.inherit(1)
    const t=seconds-dropTime
    if(t<=0)return
    const sink=smooth(t,0,.25)-.12*Math.sin(Math.PI*clamp((t-.25)/.15,0,1))
    const slack=smooth(t,.065,.36)
    const nod=smooth(t,.09,.30)-.15*Math.sin(Math.PI*clamp((t-.30)/.13,0,1))
    const pelvis=view.pelvis.position
    forward.subVectors(view.chest.position,pelvis).setY(0).normalize()
    across.crossVectors(Y,forward)
    delta.setFromAxisAngle(across,.15*sink).multiply(q.setFromAxisAngle(forward,this.side*.105*sink))

    // The lower body stays planted. Elbows slide out as weight transfers to
    // the plate; the helmet drops later. Open the support hand without firing.
    for(const {b,points} of this.initial){
      if(b.name.startsWith('G')||b.name.startsWith('C'))continue
      b.position.sub(pelvis).applyQuaternion(delta).add(pelvis)
      b.quaternion.premultiply(delta)
      if(b===view.head){
        b.position.y-=.062*nod
        b.rotateX(.26*nod)
        b.rotateY(this.side*.18*slack)
      }else if(b.name.startsWith('B3_')){
        const sign=b.name.endsWith('_L')?1:-1
        const glove=b.name.startsWith('B3_Glove')
        b.position.addScaledVector(across,sign*(glove?.060:.024)*slack)
        if(glove)b.position.y-=.11*slack
      }
      b.position.y-=Math.min(0,lowest(b,points))
    }
    view.mesh.morphTargetInfluences[0]=lerp(view.mesh.morphTargetInfluences[0],.72,slack)
    // The bipod bears the front end. Rotate the carrier at the actual saddle,
    // keeping both pads, including terrain-fitted leg lengths, where they were.
    const pivot=this.hub.position
    q.setFromAxisAngle(across,-.105*slack)
    view.gun.position.sub(pivot).applyQuaternion(q).add(pivot)
    view.gun.quaternion.premultiply(q)
  }

  scatter(age){
    this.inherit(1)
    if(age<=0)return
    const t=Math.min(age,1.04)
    for(let i=0;i<this.initial.length;i++){
      const {b,points}=this.initial[i]
      const angle=2.39996*(i+this.id),speed=1+(i*7%11)*.115
      b.position.x+=Math.cos(angle)*speed*t*.66
      b.position.z+=Math.sin(angle)*speed*t*.66
      b.position.y+=t*(2*speed-5.4*t)
      b.quaternion.premultiply(q.setFromAxisAngle(X,speed*t*4))
      b.quaternion.premultiply(q.setFromAxisAngle(Y,t*angle%(2*Math.PI)))
      b.position.y-=Math.min(0,lowest(b,points))
    }
  }

  update(age){
    if(!this.duration)return
    const {view,type,clip}=this
    const seconds=Math.max(0,age)*this.speed
    const localTime=seconds+this.entry
    if(type==='blast'){
      this.scatter(seconds)
    }else{
      if(this.low){
        this.settle(seconds)
      }else{
        view.pose(clip.name,Math.min(1,localTime/clip.duration))
        if(!this.preview&&seconds<.16)this.inherit(1-smooth(seconds,0,.16))
      }
      const impact=this.impact*this.speed
      if(type==='electrocute'){
        const shake=Math.sin(age*58)*smooth(age,0,.04)*(1-smooth(seconds,.11,impact))
        // Do not shake the grounded bipod or the free prop after release.
        if(!this.low&&localTime<clip.release)
          view.rotateUpper(.069*shake*(1-smooth(localTime,clip.release*.6,clip.release)))
        view.head.rotateX(.11*shake)
      }else if(type==='squish'){
        const begin=this.low?impact*.44:clip.hipImpact-this.entry
        this.skin.scale.y=this.initialHeight*(1-.58*smooth(seconds,begin,impact+.16))
      }else if(type==='eviscerate'){
        const slide=smooth(seconds,.12,impact+.14)
        for(const b of view.joints){
          if(!b.name.startsWith('C'))continue
          b.position.x+=slide*.22
          b.position.z+=slide*.36
        }
      }
    }
    view.sync()
    // Casualty owns the match's Remains and clock. The turntable has its own
    // single cape sampling pass after all clip types, including this one.
    if(!this.preview)view.updateFallCape(age,type)
  }

  dispose(){
    this.skin.scale.y=this.initialHeight
  }
}
