import {Vector3,MathUtils} from 'three'
import {DeathSurface} from '../firebat/death-surface.mjs'

const cleanup=new Set(['timeout','salvage','under_construction','remove'])
const cues={silentkill:'sc2:death_silent',eat:'sc2:death_eat',eviscerate:'sc2:death_eviscerate',
  disintegrate:'sc2:death_acid',electrocute:'sc2:emp',squish:'sc2:death_blood'}

// PLACEHOLDER_SC2. Death has a separate Dummy01 parent. Its body disappears
// at .5 seconds. The longer on-body take supports the common surface effects.
export class ReaperFall {
  constructor(view,event,style){
    this.view=view
    this.skin=view.local
    this.scale=this.skin.scale.x
    if(cleanup.has(event.deathType)){
      this.duration=0;this.noRupture=true
      return
    }
    const type=this.type=style==='char'?'fire':style==='explode'?'blast':event.deathType??'normal'
    const burst=type==='blast'
    this.name=burst?'Death':'Death Silentkill'
    this.failureSound=burst?'sc2:explode':cues[type]
    this.rate=type==='squish'?3.5:type==='eat'?1.9:1.4
    this.fullSequence=true
    this.noRupture=!burst&&type!=='fire'
    this.origin=new Vector3().setFromMatrixPosition(view.skin.getBoneByName('Live_Bone_Chest_Top').matrixWorld)
    const flight=view.flight
    if(flight){
      const root=flight.root
      this.drop=view.root.position.y
      this.startHeight=root.position.y
      this.tilt=root.rotation.z
      this.origin.set(0,1.7+this.startHeight+this.drop/this.scale,0)
      this.pods=flight.deploy>.32?flight.pods.map(o=>({o,start:o.position.clone()})):[]
      this.descent=burst?.34:.48
    }else if(event.subject.flying)view.root.position.y=0
    this.impact=burst?0:1.65/this.rate
    this.contact=new Vector3(0,.055,.65)
    this.endPoseTime=burst?.25:2.45/this.rate
    this.duration=burst?1.5:type==='fire'?6.4:3.45
    if(type==='disintegrate'||type==='eat'){
      this.surface=new DeathSurface(type,event.subject.id)
      this.duration=2.9
    }
    if(this.descent&&!burst){
      this.impact+=this.descent
      this.duration+=this.descent
      this.endPoseTime+=this.descent
    }
    if(type==='electrocute'||type==='disintegrate'){
      const nodes=['Bone_Chest_Top','Pod_L','Bone_Arm_R','Bone_HEAD'].map(n=>view.skin.getBoneByName('Live_'+n))
      const parts=flight&&[flight.pods[0],flight.pods[1],flight.hands[0],flight.hands[1]]
      this.anchor=(target,i)=>parts&&flight.root.visible
        ? view.root.worldToLocal(parts[i%parts.length].getWorldPosition(target))
        : target.setFromMatrixPosition(nodes[i%nodes.length].matrixWorld).multiplyScalar(this.scale)
    }
  }
  update(age){
    if(!this.name)return
    if(this.descent){
      const flight=this.view.flight,burst=this.name==='Death'
      const u=Math.min(1,age/this.descent)
      // Stop the rotors at the actual last pose. Detached pods have their
      // own loss of lift; never queue the live recall animation after death.
      for(const {o,start} of this.pods){
        o.position.copy(start)
        o.position.x+=u*145
        o.position.y-=u*u*430
        o.scale.setScalar(1-MathUtils.smoothstep(u,.35,.95))
      }
      this.view.root.position.y=this.drop*(1-u*u)
      flight.root.rotation.z=this.tilt+u*(burst?1.1:.48)
      flight.root.position.y=this.startHeight*(1-u)-.22*u
      flight.root.visible=u<1
      if(burst){
        flight.root.scale.setScalar(1-MathUtils.smoothstep(u,.18,1))
        return
      }
      if(u<1)return
      this.view.mesh.visible=true
      age-=this.descent
    }
    const seconds=age*this.rate
    if(this.name==='Death'&&seconds>=.5){
      this.view.mesh.visible=false
      return
    }
    if(this.type==='squish'){
      const press=MathUtils.smoothstep(age,.08,this.impact)
      this.skin.scale.set(this.scale*(1+.12*press),this.scale*(1-.82*press),this.scale*(1+.12*press))
    }
    this.view.sample(this.name,Math.min(seconds,3.3),true)
  }
}
