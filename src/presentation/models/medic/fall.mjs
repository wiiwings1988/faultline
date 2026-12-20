import {MathUtils,Vector3} from 'three'
import {DeathSurface} from '../firebat/death-surface.mjs'
import {MedicFragments} from './fragments.mjs'
import profile from '../../../../assets/units/medic/01/Medic-01C-Death.json'

const {clamp,lerp,smoothstep}=MathUtils
const cleanup=new Set(['timeout','salvage','under_construction','remove'])
// PLACEHOLDER_SC2. The voice channel separately suppresses silent kills.
// Charcoal and its burnout cue belong entirely to the shared casualty.
const sounds={
  normal:'sc2:death_blood',blast:'sc2:explode',disintegrate:'sc2:death_acid',
  eviscerate:'sc2:death_eviscerate',silentkill:'sc2:death_silent',
  electrocute:'sc2:emp',eat:'sc2:death_eat'
}

export class MedicFall {
  constructor(view,event,start,style){
    this.view=view
    this.skin=view.local
    this.scale=view.local.scale.x
    if(cleanup.has(event.deathType)){
      this.duration=0
      this.noRupture=true
      return
    }
    const type=this.type=style==='char'?'fire':style==='explode'?'blast':event.deathType??'normal'
    const id=event.subject.id
    const joint=name=>view.skin.getBoneByName(name)
    const chest=joint('Chest')
    view.rig.updateMatrixWorld(true)
    this.origin=new Vector3().setFromMatrixPosition(chest.matrixWorld)
    this.failureSound=sounds[type]
    this.noRupture=!['normal','blast','fire'].includes(type)
    if(type==='blast'||type==='eviscerate'){
      const parts=this.parts=new MedicFragments(view,type,id)
      this.fullSequence=true
      this.impact=type==='blast'?0:parts.hit
      this.endPoseTime=parts.endPoseTime
      this.duration=parts.endPoseTime+1.15
      this.soundTimeline=[[0,this.failureSound],[parts.hit,'hit']]
      this.splatter={at:type==='blast'?0:parts.hit,count:type==='blast'?12:8,bone:chest}
      return
    }

    // Blend from the actual live mixer, including transitions between
    // healing and walking. Calling the live sample() would relight the mesh
    // and replace the private Remains material during the fade.
    const name=type==='silentkill'?'Death Silentkill':'Death'
    const landing=this.landing=profile.landing[name]
    this.action=view.actions.get(name)
    this.initial=Array.from(view.actions.values(),a=>[a,a.getEffectiveWeight()])
    this.speed=type==='squish'?1.95:type==='eat'?1.3:1
    this.contact=new Vector3().fromArray(landing.contact)
    this.impact=landing.impact/this.speed
    this.endPoseTime=landing.endPoseTime/this.speed
    if(type!=='fire')this.duration=Math.max(3.45,this.endPoseTime+.95)
    if(type==='normal'||type==='fire'||type==='electrocute')this.landingSound='hit'
    if(type==='normal')this.splatter={at:0,count:5,bone:chest}
    if(type==='silentkill')this.splatter={at:0,count:2,bone:joint('Head')}
    if(type==='squish'){
      this.landingSound='sc2:death_blood'
      this.splatter={at:this.impact,count:10,bone:chest}
    }
    if(type==='disintegrate'||type==='eat'){
      this.surface=new DeathSurface(type,id)
      this.duration=type==='eat'?2.8:2.9
      // A fatal last tick must still show the wounded body before the
      // dissolve and the casualty fade have removed the silhouette.
      this.endPoseTime=type==='eat'?1.45:1.35
      if(type==='eat')this.splatter={at:.35,count:7,bone:chest}
    }
    if(type==='electrocute'||type==='disintegrate'){
      const sockets=['Shoulder_R','Pack_L','Chest','Elbow_L'].map(joint)
      this.anchor=(target,i)=>target.setFromMatrixPosition(sockets[i%sockets.length].matrixWorld)
        .multiplyScalar(this.scale)
    }
    if(type==='electrocute'){
      this.twitch=[chest,joint('Head')].map(bone=>({bone,base:bone.quaternion.clone()}))
    }
  }

  update(age){
    if(this.parts){this.parts.update(age);return}
    if(!this.action)return
    const {view,type,action,landing}=this
    const seconds=clamp(age*this.speed,0,action.getClip().duration)
    const weight=smoothstep(seconds,0,.12)
    for(const [a,w] of this.initial)a.setEffectiveWeight(w*(1-weight))
    action.time=seconds
    action.setEffectiveWeight(weight)
    // Restore the unmodified local pose even for a held key or a scrub to
    // the same time. AnimationMixer skips writes to unchanged properties.
    if(this.twitch)for(const {bone,base} of this.twitch)bone.quaternion.copy(base)
    view.mixer.update(0)
    const frame=Math.min(seconds*profile.hz,landing.lift.length-1)
    const i=Math.min(Math.floor(frame),landing.lift.length-2)
    const lift=lerp(landing.lift[i],landing.lift[i+1],frame-i)*weight/profile.precision
    if(this.twitch){
      for(const {bone,base} of this.twitch)base.copy(bone.quaternion)
      const pulse=smoothstep(age,0,.035)*(1-smoothstep(age,.19,this.impact))
      const jolt=(Math.sin(age*61)+.42*Math.sin(age*103))*pulse
      this.twitch[0].bone.rotateZ(.06*jolt)
      this.twitch[1].bone.rotateX(-.105*jolt)
    }else if(type==='squish'){
      const press=smoothstep(age,this.impact*.43,this.impact)
      const after=Math.max(0,age-this.impact)
      const rebound=.065*Math.sin(after*26)*Math.exp(-8*after)
      view.rig.scale.set(1+.10*press,1-.81*press+rebound,1+.08*press)
    }
    view.rig.position.y=lift*view.rig.scale.y
    view.rig.updateMatrixWorld(true)
  }
  dispose(){
    this.parts?.dispose()
    if(!this.action)return
    const {rig}=this.view
    if(this.twitch)for(const {bone,base} of this.twitch)bone.quaternion.copy(base)
    rig.position.y=0
    rig.scale.setScalar(1)
    rig.updateMatrixWorld(true)
  }
}
