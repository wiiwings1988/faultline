import * as T from 'three'
import {DeathSurface} from '../firebat/death-surface.mjs'

const quiet=new Set(['remove','salvage','timeout','under_construction'])
const cues={silentkill:'sc2:death_silent',eviscerate:'sc2:death_eviscerate',disintegrate:'sc2:death_acid',
  electrocute:'sc2:emp',eat:'sc2:death_eat',squish:'sc2:death_blood',blast:'sc2:explode'}
const X=new T.Vector3(1,0,0),Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1)
const delta=new T.Quaternion(), q=new T.Quaternion(),p=new T.Vector3()
const smooth=T.MathUtils.smoothstep

// Always inherit the last displayed pose including the open hand and both pads.
// Never bring a prone unit back to standing to play its death.
export class GhostFall {
  constructor(view,event,style){
    const type=this.type=style==='char'?'fire':style==='explode'?'blast':event.deathType??'normal'
    this.view=view
    this.skin=view.local
    this.scale=view.scale
    this.fullSequence=true
    this.noRupture=type!=='blast'&&type!=='fire'
    this.duration=quiet.has(type)?0:type==='fire'?6.4:type==='blast'?2.25:3.45
    this.failureSound=cues[type]
    this.origin=view.chest.position.clone()
    this.contact=new T.Vector3(0,.06,.04)
    this.seated=T.MathUtils.smoothstep(view.chest.position.y,.28,1.16)
    this.impact=type==='blast'?0:type==='squish'?.21:.27+.53*this.seated
    this.endPoseTime=this.impact+.3
    this.side=event.subject.id%2?1:-1
    if(type==='disintegrate'||type==='eat')this.surface=new DeathSurface(type,event.subject.id)
    this.anchor=(out,i)=>out.copy([view.head,view.chest,view.gun][i%3].position).multiplyScalar(this.scale)
    this.initial=view.joints.map((b,i)=>({
      p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone(),points:view.asset.supports[i],
      group:b.name.startsWith('G')?1:b.name.startsWith('C')?2:0,
      angle:2.39996*(i+event.subject.id),speed:1+(i*7%11)*.115
    }))
  }
  update(age){
    if(!this.duration)return
    const {type,view}=this
    const bounce=smooth(age,0,Math.max(.12,this.impact))
    const shock=type==='electrocute'?Math.sin(age*51)*(1-smooth(age,.24,.88))*.16:0
    const lean=type==='silentkill'?1.47:1.61
    delta.setFromAxisAngle(X,lean*bounce*this.seated+shock)
      .multiply(q.setFromAxisAngle(Z,this.side*(.25*bounce+.08*Math.sin(age*12)*(1-bounce))))
    let floor=Infinity
    for(let i=0;i<this.initial.length;i++){
      const a=this.initial[i],b=view.joints[i]
      b.scale.copy(a.s)
      b.position.copy(a.p).applyQuaternion(delta)
      b.quaternion.copy(delta).multiply(a.q)
      if(type==='blast'){
        const u=Math.min(age,1.04)
        b.position.x+=Math.cos(a.angle)*a.speed*u*.66
        b.position.z+=Math.sin(a.angle)*a.speed*u*.66
        b.position.y+=u*(2*a.speed-5.4*u)
        b.quaternion.premultiply(q.setFromAxisAngle(X,a.speed*u*4))
        b.quaternion.premultiply(q.setFromAxisAngle(Y,u*a.angle%6.283))
      }else{
        if(a.group===1){
          b.position.x+=.19*this.side*bounce
          b.position.z+=.11*bounce
          b.position.y-=bounce*.35
        }
        if(type==='eviscerate'&&a.group===2)b.position.z-=.44*bounce
        if(type==='squish')b.scale.y*=1-.32*bounce
        if(this.seated<1)b.position.y-=(1-this.seated)*bounce*(a.group===2?.03:.155)
      }
      b.updateMatrix()
      let bottom=Infinity
      for(const v of a.points)bottom=Math.min(bottom,p.copy(v).applyMatrix4(b.matrix).y)
      if(type==='blast'||a.group===1||this.seated<.5){
        b.position.y-=Math.min(0,bottom)
      }else floor=Math.min(floor,bottom)
    }
    if(Number.isFinite(floor)){
      for(let i=0;i<view.joints.length;i++)if(this.initial[i].group!==1)view.joints[i].position.y-=floor
    }
    view.sync()
  }
}
