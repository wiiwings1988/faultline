import {Vector3} from 'three'
import {Collapse,IMPACT} from './collapse.mjs'
import {UNITS_PER_METRE} from './exhaust.mjs'
import {NativeCollapse} from './native-collapse.mjs'
import {FirebatBlast} from './blast.mjs'
import {FirebatSever} from './sever.mjs'
import {DeathSurface} from './death-surface.mjs'

// PLACEHOLDER_SC2. One cue owner per death. The shared voice channel still
// handles the unit's voiced line and its silent-kill suppression.
const cues={
  blast:'sc2:firebat_explode',disintegrate:'sc2:death_acid',
  eviscerate:'sc2:death_eviscerate',silentkill:'sc2:death_silent',
  electrocute:'sc2:emp',eat:'sc2:death_eat',squish:'sc2:death_blood'
}
const quiet=new Set(['timeout','under_construction','salvage','remove'])

export class Fall {
  scale=UNITS_PER_METRE
  previous=-1
  constructor(suit,exhaust,event,start,style='collapse'){
    this.start=start
    this.exhaust=exhaust
    const {id,angle}=event.subject
    this.off={id,angle,x:event.x,y:event.y,firebat:{mode:'idle',heat:0,timer:0,yaw:angle}}
    if(suit.lastMode===undefined)suit.update(this.off,start)
    const type=this.type=style==='char'?'fire':style==='explode'?'blast':event.deathType??'normal'
    this.skin=suit.mesh
    if(quiet.has(type)){
      // This permanent infantry has no timed life or construction phase.
      // A cleanup notification cannot become an extra combat casualty.
      this.noRupture=true
      this.duration=0
      return
    }
    if(type==='fire'){
      // Keep the 07 charcoal finish, loss pose, sounds and ash unchanged.
      this.pose=new Collapse(suit,id)
      this.impact=IMPACT
      this.contact=new Vector3(this.pose.side*1.05,.055,1.65)
    }else if(type==='blast'){
      this.pose=new FirebatBlast(suit,id)
      this.fullSequence=true
      this.duration=this.pose.duration
      this.impact=0
      this.endPoseTime=1.5
    }else{
      this.pose=type==='eviscerate'?new FirebatSever(suit,id):new NativeCollapse(suit,type,id)
      this.impact=this.pose.impact
      this.contact=this.pose.contact
      this.endPoseTime=this.pose.endPoseTime
      this.duration=this.pose.duration
      this.noRupture=type!=='normal'&&type!=='electrocute'&&type!=='squish'
      if(type==='disintegrate'||type==='eat')this.surface=new DeathSurface(type,id)
      if(type==='eat')this.duration=2.8
      if(type==='disintegrate')this.duration=2.9
    }
    if(type==='squish')this.landingSound=cues.squish
    else{
      this.failureSound=cues[type]??'firebatFail'
      if(type==='normal'||type==='fire'||type==='electrocute'||type==='eviscerate')this.landingSound='firebatFall'
    }
    const vent=suit.rig.getObjectByName(this.pose.side<0?'Vent_R':'Vent_L')
    this.origin=new Vector3().setFromMatrixPosition(vent.matrixWorld)
    if(type==='electrocute'||type==='disintegrate'){
      const mounts=['Cobalt_shell','Cast_iron_shell','Chassis','Helmet'].map(name=>suit.rig.getObjectByName(name))
      this.anchor=(target,i)=>target.setFromMatrixPosition(mounts[i%mounts.length].matrixWorld).multiplyScalar(this.scale)
    }
    // Secondary blood events are timed to the actual separation or crush.
    if(type==='eviscerate')this.splatter={at:1.4,count:9,bone:suit.march.chest}
    if(type==='eat')this.splatter={at:.33,count:7,bone:suit.march.chest}
    if(type==='squish')this.splatter={at:this.impact,count:10,bone:suit.march.chest}
  }

  update(age,wind){
    this.pose.update(age)
    // Release the plume at the loss tick even when the next draw is late.
    if(this.previous<0)this.exhaust.update(this.off,this.start,0,undefined,wind)
    if(age>0&&(this.previous<.35||this.exhaust.drifting)){
      this.exhaust.update(this.off,this.start+age,age,undefined,wind)
    }
    this.previous=age
  }

  dispose(){this.pose?.dispose?.()}
}
