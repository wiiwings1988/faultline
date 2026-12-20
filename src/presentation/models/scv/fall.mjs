// PLACEHOLDER_SC2: Death 03 is the upper skeleton take. Death 01/02/04
// instead carry static pieces of the old vehicle along independent tracks.
import {Vector3,MathUtils} from 'three'
import {ScvBlast} from './blast.mjs'
import {DeathSurface} from '../firebat/death-surface.mjs'

const sounds={normal:'sc2:scv_explode',blast:'sc2:scv_explode',silentkill:'sc2:death_silent',
  electrocute:'sc2:emp',eviscerate:'sc2:death_eviscerate',disintegrate:'sc2:death_acid',eat:'sc2:death_eat'}
const quiet=new Set(['timeout','under_construction','salvage','remove'])
const {smoothstep}=MathUtils

export class ScvFall {
  constructor(view,event,style){
    const id=event.subject.id
    const type=this.type=style==='char'?'fire':style==='explode'?'blast':event.deathType??'normal'
    this.view=view
    this.skin=view.local
    this.scale=view.local.scale.x
    view.capture()
    view.cargo('')
    view.rig.updateMatrixWorld(true)
    if(quiet.has(type)){this.duration=0;this.noRupture=true;return}
    this.failureSound=sounds[type]
    this.origin=new Vector3().setFromMatrixPosition(view.turret.matrixWorld)
    this.contact=new Vector3(0,.055,.84)
    if(type==='blast'||type==='eviscerate'){
      this.parts=new ScvBlast(view.mesh,id,type==='eviscerate')
      view.window.skeleton=view.mesh.skeleton
      this.fullSequence=true
      this.duration=this.parts.duration
      this.endPoseTime=this.parts.endPoseTime
      this.impact=0
      this.noRupture=type==='eviscerate'
      return
    }
    this.speed=type==='squish'?3.2:type==='eat'?1.9:type==='silentkill'?.85:1
    this.noRupture=['disintegrate','silentkill','eat'].includes(type)
    this.impact=1.47/this.speed
    this.endPoseTime=1.93/this.speed
    if(type==='normal'||type==='electrocute')this.landingSound='hit'
    if(type==='squish')this.landingSound='sc2:death_blood'
    if(type==='disintegrate'||type==='eat'){
      this.surface=new DeathSurface(type,id)
      this.duration=2.9
    }
    if(type==='electrocute'||type==='disintegrate'){
      const sockets=['Shoulder_R','Shoulder_L','Turret','ServicePack'].map(k=>view.bones.get(k))
      this.anchor=(pt,i)=>pt.setFromMatrixPosition(sockets[i%4].matrixWorld).multiplyScalar(this.scale)
    }
  }
  update(age){
    if(this.parts){this.parts.update(age);return}
    const {view,type}=this,seconds=age*this.speed
    view.rig.scale.setScalar(1)
    view.pose('Death 03',seconds,'',smoothstep(age,0,.14))
    if(type==='squish'){
      const compression=smoothstep(seconds,.88,1.47)
      view.rig.scale.set(1+.12*compression,1-.78*compression,1+.09*compression)
    }else if(type==='electrocute'){
      const jolt=Math.sin(63*age)*(1-smoothstep(age,.36,.88))
      view.turret.rotateZ(jolt*.067)
    }
    view.rig.updateMatrixWorld(true)
  }
  dispose(){
    this.parts?.dispose()
    this.view.window.skeleton=this.view.skin
  }
}
