import {MathUtils, Quaternion, Vector3} from 'three'

const knees=.37
export const IMPACT=.66
const settle=IMPACT+.27
const ease=MathUtils.smoothstep
const up=new Vector3(0,1,0)
const down=new Vector3(0,-1,0)
const hipCentre=new Vector3(0,1.272,-.009)
const sleeveOverlap=1.034 // Exported sleeve length / distance between joints.

const capture=b=>({p:b.position.clone(),q:b.quaternion.clone()})

// Follow the actual pose, including an arm still raised at the moment of
// impact. Keep both ends of the segmented hose on their existing sockets.
class LooseArm {
  v=new Vector3()
  offset=new Vector3()
  start=new Vector3()
  end=new Vector3()

  constructor(arm,side) {
    this.arm=arm
    this.side=side
    this.upper=capture(arm.upper)
    this.pad=capture(arm.pad)
    this.elbow=capture(arm.elbow)
    this.socketOffset=arm.elbow.position.clone().sub(arm.upper.position)
      .applyQuaternion(this.upper.q.clone().invert())
    const direction=new Vector3(side*.235,-.405,.088).normalize()
    this.rest=new Quaternion().setFromUnitVectors(down,direction)
    this.points=arm.hose.map(link=>new Vector3(0,link.scale.y*.5/sleeveOverlap,0)
      .applyQuaternion(link.quaternion).add(link.position))
    this.anchor=arm.hose[0].position.clone().multiplyScalar(2).sub(this.points[0])
    this.socket=this.points.at(-1).clone().sub(arm.elbow.position)
      .applyQuaternion(arm.elbow.quaternion.clone().invert())
    this.petals=[]
    // The seven spring-loaded plates are only present on the large cuff.
    // Preserve their mounting angles around the rim while closing them.
    arm.elbow.traverse(b=>{
      if(!/^Petal_[0-6]$/.test(b.name))return
      const angle=(Number(b.name.slice(6))+.5)*2*Math.PI/7
      this.petals.push({b,from:b.quaternion.clone(),to:new Quaternion().setFromAxisAngle(up,angle)})
    })
  }

  update(release,fall,low,shock) {
    const {upper,elbow,pad,hose}=this.arm
    upper.quaternion.slerpQuaternions(this.upper.q,this.rest,release)
    elbow.position.copy(this.socketOffset).applyQuaternion(upper.quaternion).add(upper.position)
    // The low cuff skids out. The other arm trails the weight of the pack.
    const pitch=.49-(low ? .368 : .81)*fall+shock*.11
    elbow.rotation.set(pitch,0,this.side*(low ? .64 : .39)*release,'XYZ')
    elbow.quaternion.slerp(this.elbow.q,1-release)
    for(const {b,from,to} of this.petals)b.quaternion.slerpQuaternions(from,to,release)
    pad.rotation.set(-.07*fall,0,this.side*.07*fall)
    pad.quaternion.slerp(this.pad.q,1-release)
    pad.position.y=this.pad.p.y-.044*release-.036*shock

    this.offset.copy(this.socket).applyQuaternion(elbow.quaternion)
      .add(elbow.position).sub(this.points.at(-1))
    this.start.copy(this.anchor)
    for(let i=0;i<hose.length;i++) {
      const link=hose[i]
      this.end.copy(this.points[i]).addScaledVector(this.offset,ease((i+1)/hose.length,0,1))
      this.v.subVectors(this.end,this.start)
      link.position.lerpVectors(this.start,this.end,.5)
      link.scale.y=this.v.length()*sleeveOverlap
      link.quaternion.setFromUnitVectors(up,this.v.normalize())
      this.start.copy(this.end)
    }
  }
}

// Roll each boot onto the toe. As the hip passes in front of the ankle the
// bend pole must turn downward, or the knees will flip up through the armour.
class BucklingLeg {
  constructor(leg,side) {
    this.leg=leg
    this.boot=capture(leg.boot)
    this.side=side
    this.pole=leg.restPole.clone()
    this.fold=new Vector3(side*.33,-.95,.34)
  }
  update(pelvis,t,stride) {
    const leg=this.leg,boot=leg.boot
    boot.rotation.set(1.55,0,0)
    boot.quaternion.slerp(this.boot.q,1-t)
    boot.position.set(this.side*.018,leg.toe,.074-leg.bindAnkle.y)
    boot.position.lerp(this.boot.p,1-t)
    // A rolling sole would clip the floor if its height were simply lerped.
    const pitch=boot.rotation.x
    const edge=pitch>0 ? leg.toe : leg.heel
    boot.position.y=Math.max(boot.position.y,edge*Math.sin(pitch))
    leg.restPole.lerpVectors(this.pole,this.fold,t)
    leg.solve(pelvis,stride*(1-t))
  }
}

// All times are seconds from the casualty event. These are absolute poses,
// independent of render cadence. The detached skeleton stays in model metres.
export class Collapse {
  centre=new Vector3()
  inverse=new Quaternion()

  constructor(suit,seed) {
    this.side=seed%2 ? -1 : 1
    this.rig=suit.rig
    this.march=suit.march
    const {pelvis,chest,head,left,right,legs}=this.march
    this.hip=hipCentre.clone().applyQuaternion(pelvis.quaternion).add(pelvis.position)
    this.pelvis=capture(pelvis)
    this.chest=capture(chest)
    this.head=capture(head)
    this.arms=[new LooseArm(right,-1),new LooseArm(left,1)]
    this.legs=[new BucklingLeg(legs[0],-1),new BucklingLeg(legs[1],1)]
    // The prone pose extends farther ahead of the boot origin.
    suit.mesh.boundingSphere.radius=3.55
  }

  update(age) {
    if(this.settled && age>=settle) return
    this.settled=age>=settle
    const {pelvis,chest,head,strength}=this.march
    const s=this.side
    const load=ease(age,.046,knees)
    const recoil=Math.sin(Math.PI*ease(age,0,.17))
    const shock=Math.sin(Math.PI*ease(age,knees,knees+.104))
    const bounce=Math.sin(Math.PI*ease(age,IMPACT,settle))*(1-ease(age,IMPACT,settle))
    // Accelerate into the second contact. The far shoulder lifts briefly
    // off the ground as the near one takes the weight of the pack.
    const spin=MathUtils.clamp((age-.31)/(IMPACT-.31),0,1)
    const fall=spin*spin-.108*bounce
    const thigh=fall*1.27
    this.centre.set(s*(.039+.044*fall),.314+.458*Math.cos(thigh)+.05*Math.sin(thigh)-.02*shock,
      .407+.47*Math.sin(thigh)).lerp(this.hip,1-load)
    pelvis.rotation.set(.12+1.11*fall,-.331,0,'XYZ')
    pelvis.quaternion.slerp(this.pelvis.q,1-load)
    pelvis.position.copy(hipCentre).applyQuaternion(pelvis.quaternion).negate().add(this.centre)
    for(const leg of this.legs) {
      const tuck=ease(age,leg.side===s ? .04 : .074,knees)
      leg.update(pelvis,tuck,strength)
    }

    const slump=ease(age,.035,.41)
    chest.position.set(0,1.455,0).lerp(this.chest.p,1-slump)
    chest.position.y-=.034*shock
    chest.rotation.set(.38+1.005*fall+.05*shock,s*(.05+.1*fall),-s*(.09+.018*fall),'YZX')
    chest.quaternion.premultiply(this.inverse.copy(pelvis.quaternion).invert())
      .slerp(this.chest.q,1-slump)
    chest.rotateX(-.13*recoil)
    head.rotation.set(.24-.16*fall,-s*.37,.08*s)
    head.quaternion.slerp(this.head.q,1-ease(age,.056,.31))
    for(const arm of this.arms) {
      const low=arm.side===s
      arm.update(ease(age,low ? .045 : .08,low ? .30 : .34),fall,low,shock)
    }
    this.rig.updateMatrixWorld(true)
  }
}
