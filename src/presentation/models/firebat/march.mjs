import {Quaternion,Vector3} from 'three'
import {Leg} from './leg.mjs'
import {UNITS_PER_METRE} from './exhaust.mjs'

const X=new Vector3(1,0,0),Y=new Vector3(0,1,0)
const cycleDistance=50 // World units for two steps, independent of simulation speed.
// Flat contact at full speed lasts 0.16 s. Keep each ankle within reach
// of the hip while preserving the existing two-step travel and impact beat.
const stance=.28
const smooth=t=>t*t*(3-2*t)
// The sole plants at phase zero. Take the load quickly, then extend much
// more slowly. Delayed samples transmit the same impulse up through the suit.
function compression(phase,delay){
  const t=(phase+1-delay)%1
  if(t<.18)return smooth(t/.18)
  return 1-smooth(Math.min(1,(t-.18)/.57))
}
const overlap=1.034 // Segment length / joint spacing in the exported sleeve.

// The GLB stores separate rigid pieces in one common space. Pivot the whole arm
// at its shoulder, then reconnect the sleeve from the fixed pack to the moving cuff.
class Arm {
  turn=new Quaternion()
  start=new Vector3()
  end=new Vector3()
  span=new Vector3()
  constructor(bone,side) {
    this.upper=bone('Upper_'+side)
    this.elbow=bone('Elbow_'+side)
    this.pad=bone(side==='R'?'Cobalt_shell':'Cast_iron_shell')
    this.hose=Array.from({length:19},(_,i)=>bone('Flex_'+side+'_'+i))
  }
  swing(angle,lift) {
    this.pad.position.y+=lift
    this.pad.rotateX(angle*.75)
    if(!angle)return
    const {upper,elbow,turn,start,end,span,hose}=this
    const pivot=upper.position
    turn.setFromAxisAngle(X,angle)
    upper.quaternion.premultiply(turn)
    elbow.position.sub(pivot).applyQuaternion(turn).add(pivot)
    elbow.quaternion.premultiply(turn)
    for(let i=0;i<hose.length;i++){
      const link=hose[i],u=(i+1)/hose.length
      span.set(0,link.scale.y*.5/overlap,0).applyQuaternion(link.quaternion)
      if(!i)start.copy(link.position).sub(span)
      const bend=angle*u*u*(3-2*u)
      end.copy(link.position).add(span).sub(pivot).applyAxisAngle(X,bend).add(pivot)
      span.subVectors(end,start)
      link.position.lerpVectors(start,end,.5)
      link.scale.y=span.length()*overlap
      link.quaternion.setFromUnitVectors(Y,span.normalize())
      start.copy(end)
    }
  }
}

// Add the gait after sampling the action clip. All bones are local to this unit.
// Restore the unmodified sample before the next mixer update, including on pause:
// a constant clip channel is not necessarily written twice by AnimationMixer.
export class March {
  phase=0
  strength=0
  forward=1
  lateral=0
  braking=0
  pose=[]
  constructor(rig) {
    const bone=name=>{
      const b=rig.getObjectByName(name)
      if(!b)throw Error('Missing firebat joint '+name)
      this.pose.push({b,p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()})
      return b
    }
    this.legs=[new Leg(rig,-1),new Leg(rig,1)]
    this.pelvis=rig.getObjectByName('F07')
    this.chest=bone('Chassis')
    this.head=bone('Helmet')
    this.right=new Arm(bone,'R')
    this.left=new Arm(bone,'L')
  }
  restore() {
    for(const {b,p,q,s} of this.pose){
      b.position.copy(p)
      b.quaternion.copy(q)
      b.scale.copy(s)
    }
  }
  capture() {
    for(const {b,p,q,s} of this.pose){
      p.copy(b.position)
      q.copy(b.quaternion)
      s.copy(b.scale)
    }
  }
  update({x,y,angle,moving,firebat,id},time,age,returning) {
    this.capture()
    const dx=x-(this.x??x),dy=y-(this.y??y),distance=Math.hypot(dx,dy)
    const dt=Math.max(0,time-(this.time??time))
    this.x=x
    this.y=y
    this.time=time
    if(this.moving&&!moving){
      this.stoppedAt=time
      this.braking=this.strength
    }
    this.moving=moving
    this.strength+=(Number(Boolean(moving))-this.strength)*(1-Math.exp(-dt*(moving?17:16)))
    if(moving && distance>.0001 && distance<20){
      this.forward=(dx*Math.cos(angle)+dy*Math.sin(angle))/distance
      this.lateral=(dx*Math.sin(angle)-dy*Math.cos(angle))/distance
      this.phase+=distance*2*Math.PI/cycleDistance
    }
    const {phase,forward,lateral,pelvis,chest,head}=this
    const basic=firebat.mode==='basic',push=firebat.mode==='push'
    const walking=this.strength
    const free=firebat.mode==='idle'&&!returning
    const swing=free?walking:0
    const beat=(phase/Math.PI)%1
    const impact=walking*compression(beat,0)
    const armour=walking*compression(beat,.10)
    const pad=walking*compression(beat,.19)
    const stopTime=Math.min(1,(time-(this.stoppedAt??time))/.32)
    const brake=free&&!moving ? this.braking*Math.sin(Math.PI*stopTime)*(1-stopTime)**2 : 0
    const weight=Math.sin(phase+.32)*walking
    const twist=forward*Math.cos(phase)*walking
    pelvis.position.set(-.114*weight,-.095*walking-.158*impact-.168*brake,0)
    pelvis.rotation.set(0,.065*twist,.028*weight)
    for(let i=0;i<2;i++){
      const leg=this.legs[i],f=(phase/(2*Math.PI)+i*.5)%1
      leg.step(f,stance,cycleDistance/UNITS_PER_METRE,walking,forward,lateral,impact)
      leg.solve(pelvis,walking)
    }
    const breath=Math.sin(time*2.6+id*1.7)*(1-walking)
    const shift=free ? Math.sin(1.63*time+id*2.8)*(1-walking) : 0
    const load=push ? .07+.045*firebat.heat : basic ? .064 : 0
    const brace=(basic||push)?Math.sin(6.6*age)*Math.exp(-3.2*age):0
    chest.position.x+=.032*shift
    chest.position.y+=.033*breath-.074*brace-.38*load-.055*armour-.068*brake
    const rock=.058*armour+.14*brake
    const lean=(.103*walking+rock)*forward+load+.052*brace
    chest.rotation.x+=lean+.014*breath
    chest.rotation.y+=-(free ? .23 : .079)*twist+(basic ? .056 : 0)+.018*breath+.046*shift
    chest.rotation.z+=.051*weight-.075*walking*lateral+(basic ? .045 : 0)-.019*shift
    head.rotation.y+=.107*twist
    head.rotation.x-=(.069*walking+.76*rock)*forward+.61*load
    const sweep=Math.cos(phase-.46)*forward*swing+.16*shift
    const shrug=.062*Math.cos(phase-.34)*swing
    const lift=.024*breath-.028*brace-.044*pad
    // Brace the torso into a push without pitching the two raised arms downward.
    const counter=push ? -lean : -.18*brake*forward
    this.right.swing(counter+.19*sweep,lift-shrug)
    this.left.swing(counter-.205*sweep,lift+shrug)
  }
}
