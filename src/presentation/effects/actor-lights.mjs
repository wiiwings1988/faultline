import {BuildingPower,hidden} from './building-power.mjs'
import {Vector3,MathUtils} from 'three'
import {D} from '../../domain/shared.ts'
import {BODY_LIGHTS,MORPH_LIGHTS,TOOL_LIGHTS} from './field-light-catalog.mjs'

const point=new Vector3()
const TAU=Math.PI*2
const active=e=>!!(e.research||e.queue?.length||e.progress>0)

export class ActorLights {
  constructor(pool,ports=null){
    this.pool=pool
    this.ports=ports
    this.power=ports?.power??new BuildingPower()
  }
  reset(){this.power.reset();this.ports?.reset()}
  sync(actors,frame){
    if(this.pool.enabled)this.power.sync(actors,frame)
  }
  tool(event,actor,muzzle,time,height){
    const spec=TOOL_LIGHTS[event.style]
    if(!this.pool.enabled||!spec||!actor||actor.modelTag!=='native:scv'||!muzzle)return
    const e=actor.e
    if(hidden(e)||e.moving||!e.gathering||event.tx==null||event.ty==null)return
    const tip=actor.body.workLightPoint?.(spec.tip)
    if(!tip)return
    const dx=event.tx-event.x,dz=event.ty-event.y,d=Math.hypot(dx,dz)||1
    this.pool.flash(tip.x+5*dx/d,Math.max(tip.y,height(event.tx,event.ty)+12),tip.z+5*dz/d,
      spec.color,spec.peak,spec.radius,time,spec.durationMs/1000)
  }

  sample(a,e,time){
    const spec=BODY_LIGHTS[e.kind]
    const tag=a.modelTag
    // A supported grounded structure owns its lamps even if the generic
    // catalogue has no body light. Airborne structures retain their jets.
    if(this.ports&&!e.flying&&D[e.kind]?.building&&this.ports.collect(a,e))return
    if(!spec&&!e.morphTarget&&tag!=='native:reaper')return
    if(hidden(e)||!a.base.visible||!a.body.root.visible||!this.pool.near(e.x,a.base.position.y,e.y,160))return
    if(e.morphTarget){
      // Do not borrow either endpoint's joints while the morph rig streams.
      const morph=MORPH_LIGHTS[tag],p=e.morphProgress
      if(!morph?.anchor||!(p>=0&&p<1))return
      for(const route of morph.directions){
        if(route.from!==e.kind||route.to!==e.morphTarget)continue
        const {edges,invert}=route.gain
        const k=MathUtils.smoothstep(p,edges[0],edges[1])
        if(a.body.lightAnchor?.(morph.anchor,point))this.pool.offer(point.x,point.y,point.z,morph.color,1.25*(invert?1-k:k),60,'motion',a)
        return
      }
      return
    }
    if(tag==='native:reaper'){
      const drive=a.body.thrustLight?.(point)
      if(drive>0)this.pool.offer(point.x,point.y,point.z,BODY_LIGHTS[tag].color,1.25*drive,52,'motion',a)
      return
    }
    if(!spec||spec.tag!==tag||e.powered===false)return
    const {anchor,template,color}=spec
    const radius=D[e.kind]?.r??24
    let intensity=0,range=radius*(spec.radiusScale??1),priority='base'
    const phase=(e.id*.618033989%1)*TAU
    switch(template){
      case 'crystal': {
        const working=active(e)
        const cycle=.5+.5*Math.sin(phase+time*(working?4.3:1.95))
        intensity=(working?4.3:3.1)*(.78+.38*cycle)
        range=Math.max(102,radius*2.55)*(working?1.13:1)
        break
      }
      case 'restored':{
        intensity=4.6*this.power.pulse(a,time)
        if(!intensity)return
        range=Math.max(80,radius*1.8)
        break
      }
      case 'chamber':
        if(!active(e))return
        intensity=3+.55*Math.sin(phase+time*5)
        range=Math.max(86,range)
        break
      case 'spirit':case 'prism':
        intensity=(template==='prism'?2.65:1.65)*(.88+.12*Math.sin(time*3+phase))
        range=Math.max(template==='prism'?104:61,range)
        priority='accent'
        break
      case 'engine':case 'thruster':case 'jet':
        if(!e.flying||(!e.moving&&!spec.hover&&template!=='jet'))return
        intensity=spec.hover ? .62 : template==='jet'?2.25:1.9
        range=Math.max(74,range*1.45)
        priority='motion'
        break
      case 'signal':
        intensity=.42+.76*Math.max(0,Math.sin(time*4+phase))**4
        range=Math.max(44,range)
        priority='accent'
        break
      case 'socket':
        intensity=1.7
        range=Math.max(68,range)
        break
      case 'surface':
        intensity=D[e.kind]?.building?1.25:.74
        range=Math.max(D[e.kind]?.building?52:30,range)
        priority='accent'
        break
      default:return
    }
    const ok=template==='surface'?a.body.lightSurface?.(anchor,point):a.body.lightAnchor?.(anchor,point)
    if(!ok)return
    // Sample the socket itself; never use the ground projection of an aircraft.
    this.pool.offer(point.x,Math.max(a.base.position.y+3,point.y),point.z,color,intensity,range,priority,a)
  }
}
