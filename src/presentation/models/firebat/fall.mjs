import {Vector3} from 'three'
import {Collapse,IMPACT} from './collapse.mjs'
import {UNITS_PER_METRE} from './exhaust.mjs'

// The suit supplies the motion, attachment locations and its two audio beats.
// The battlefield owns all burning, debris, material changes and removal.
export class Fall {
  impact=IMPACT
  scale=UNITS_PER_METRE
  failureSound='firebatFail'
  landingSound='firebatFall'
  previous=-1
  constructor(suit,exhaust,event,start) {
    this.start=start
    this.exhaust=exhaust
    const {id,angle}=event.subject
    this.off={id,angle,x:event.x,y:event.y,firebat:{mode:'idle',heat:0,timer:0,yaw:angle}}
    if(!suit.current) suit.update(this.off,start)
    this.pose=new Collapse(suit,id)
    this.skin=suit.mesh
    const vent=suit.rig.getObjectByName(this.pose.side<0?'Vent_R':'Vent_L')
    this.origin=new Vector3().setFromMatrixPosition(vent.matrixWorld)
    this.contact=new Vector3(this.pose.side*1.05,.055,1.65)
  }

  update(age,wind) {
    this.pose.update(age)
    // Release the plume at the loss tick even when the next draw is late.
    if(this.previous<0) this.exhaust.update(this.off,this.start,0,undefined,wind)
    if(age>0 && (this.previous<.35 || this.exhaust.drifting)) {
      this.exhaust.update(this.off,this.start+age,age,undefined,wind)
    }
    this.previous=age
  }
}
