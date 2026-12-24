import {LoopOnce,MathUtils,Vector3} from 'three'
import {GlideTurn} from './glide.mjs'
import {D,REAPER_VAULT_SPEED_SCALE} from '../../../domain/shared.ts'

const {clamp,smoothstep,damp}=MathUtils
export const liftThrust=phase=>smoothstep(phase,.04,.26)*(1-smoothstep(phase,.62,1))
const riseTime=.58
// A stationary GM sample has no route. Use one representative ledge only
// for scrubbing; the real crossing never consumes this value.
export const previewSpan=208
export const previewSeconds=previewSpan/(D.sc2_reaper.speed*REAPER_VAULT_SPEED_SCALE)

// The stage owns the flying layer. Here only the first visible climb, body
// attitude and the mechanically linked lower cartridges are animated.
export class ReaperFlight {
  steering=new GlideTurn()
  deploy=0
  recall=0
  dive=0
  speed=0
  trailSpeed=0
  lastShot=-Infinity
  constructor(view,e,time){
    this.rig=view.settings.air.create(e.team)
    const {root,mixer,clips}=this.rig
    this.root=root
    this.chest=root.getObjectByName('R001_Thorax')
    this.pilot=root.getObjectByName('R000_Pilot')
    view.local.add(root)
    this.start=time-(view.previous==null&&e.team!==0?riseTime:0)
    this.initialHeight=view.height
    this.wingOffset=((e.id*.618034)%1)*2.4
    this.steering.reset(e)
    this.actions=new Map()
    for(const [key,clip]of clips){
      const action=mixer.clipAction(clip).setLoop(LoopOnce,1)
      action.clampWhenFinished=true
      this.actions.set(key,action.setEffectiveWeight(0).play())
    }
    this.hands=['R012_Pistol_R','R074_Pistol_L'].map(name=>root.getObjectByName(name))
    this.pods=['R057_Cartridge_R','R119_Cartridge_L'].map(name=>root.getObjectByName(name))
    this.barrels=this.pods.map(pod=>pod.children.find(o=>o.name.includes('R4_Barrel_')))
  }
  set(key,weight,phase){
    const a=this.actions.get(key)
    a.time=clamp(phase,0,1)*a.getClip().duration
    a.setEffectiveWeight(weight)
  }
  // Brief cliff traverse. The crossing clock owns both ends, even if a
  // render frame is skipped. Reverse lift to fold, never deploy the guns.
  cross(progress,age){
    const spread=smoothstep(progress,0,.26)*(1-smoothstep(progress,.74,1))
    const cruise=smoothstep(spread,.46,1)
    const drive=smoothstep(progress,.02,.24)*(1-smoothstep(progress,.76,.99))
    this.set('lift',1-cruise,spread)
    this.set('hover',cruise,(age%2.4)/2.4)
    this.rig.wings.restore()
    this.rig.mixer.update(0)
    this.rig.wings.apply(age+this.wingOffset,cruise,drive,0,progress>.65?1-drive:0,0)
    // The map supplies the entire path height. Cancel the lift take's
    // built-in climb and pivot about the hips, not the foot of the rig.
    const pitch=.34*drive
    const hip=this.pilot.position.y*.002
    this.root.rotation.set(pitch,0,0,'ZXY')
    this.root.position.set(0,1-hip*Math.cos(pitch),-hip*Math.sin(pitch))
    this.rig.thrust(age,drive,liftThrust(progress),0)
    this.speed=this.trailSpeed=drive
    this.spread=spread
  }
  promote(time,height){
    // Upgrade in mid-crossing: continue from this wing pose and altitude.
    this.start=time-this.spread*riseTime
    this.handoff={time,height:height+this.root.position.y}
  }
  fire(time,air){
    this.lastShot=time
    this.shotAir=air
  }
  muzzle(air,side=0){
    // Original rig offsets in thousandths of suit height. The two rails
    // on each pod share a centreline, at 44 + 66 units when extended.
    if(air)return this.barrels[side].localToWorld(new Vector3(0,44,-18))
    return this.hands[side].localToWorld(new Vector3(0,-153,-51))
  }
  update(e,time,dt,elevation){
    const age=Math.max(0,time-this.start),up=smoothstep(age,0,riseTime)
    const firing=time-this.lastShot<.82
    const retreat=e.order==='move'||(e.moving&&!e.aimAir&&!e.combatReady)
    const antiAir=!retreat&&e.spell!=='Spell'&&e.aimAir
    const attack=!antiAir&&!retreat&&(e.spell==='Spell'||(!this.shotAir||!firing)&&
      (e.firing||e.combatReady||firing))
    if(e.moving)this.steering.advance(e,dt)
    else this.steering.reset(e)
    this.speed=damp(this.speed,e.moving?1:0,12,dt)
    this.trailSpeed=damp(this.trailSpeed,e.moving?1:0,4,dt)
    this.dive=damp(this.dive,attack?1:0,18,dt)
    // Keep one reversible progress value. Changing orders mid-recall
    // cannot spawn another pair or block the next legitimate shot.
    this.deploy=clamp(this.deploy+(antiAir?dt/.24:-dt/.32),0,1)
    this.recall=this.deploy===0?0:damp(this.recall,antiAir?0:1,27,dt)
    const pods=smoothstep(this.deploy,0,.18)
    const open=up*pods
    const strafe=(up-open)*this.dive
    this.set('lift',1-up,age/riseTime)
    this.set('hover',up-open-strafe,(age%2.4)/2.4)
    this.set('strafe',strafe,(age%1.6)/1.6)
    this.set('intercept',open*(1-this.recall),this.deploy)
    this.set('recall',open*this.recall,1-this.deploy)
    this.rig.wings.restore()
    this.rig.mixer.update(0)
    const brake=clamp((this.trailSpeed-this.speed)*2.6,0,1)
    this.rig.wings.apply(age+this.wingOffset,smoothstep(up,.35,1),this.speed,this.steering.value,brake,this.dive)
    this.label=up<1?'升空':antiAir?'浮游炮对空':attack?'双枪俯射':
      this.deploy>0?'回收翼炮':e.moving?'飞行':'悬停'
    // The take includes its own 0.71 m of elevation. Keep feet around the
    // common air altitude so picking, shots and the selected hull agree.
    const pitch=.32*this.speed*(1-pods)*(1-this.dive)*up
    this.root.position.set(0,(this.initialHeight-elevation)*(1-up)-.71*up,-1.65*Math.sin(pitch))
    if(this.handoff){
      const blend=smoothstep(time-this.handoff.time,0,.24)
      this.root.position.y=MathUtils.lerp(this.handoff.height-elevation,-.71,blend)
      if(blend===1)this.handoff=null
    }
    this.root.rotation.set(pitch,0,-.29*this.steering.value*up,'ZXY')
    // Drive jets from travel, independent of which weapon animation wins.
    // Short range-boundary pauses spool down without a hard off/on flash.
    const drive=e.moving?.62+.38*this.speed:smoothstep(this.speed,.19,1)
    this.rig.thrust(time,drive*smoothstep(up,0,.14),liftThrust(age/riseTime),this.steering.value)
  }
  dispose(){this.rig.dispose()}
}
