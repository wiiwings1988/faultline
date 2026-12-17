import {Vector3} from 'three'

const Z = new Vector3(0,0,1), Y = new Vector3(0,1,0)

const smooth = t=>t*t*(3-2*t)
const clamp = x=>Math.min(1,Math.max(0,x))

// Model-space centres of the hip ball, knee axle and ankle bearing from
// the lower suit builder. The two greaves have different toe-out angles.
function joint(side,x,y,z) {
  const p = new Vector3(x,y,z).applyAxisAngle(Z,.049*side)
  p.applyAxisAngle(Y,side<0 ? -.095 : .321)
  p.x += side*.463
  p.z += side<0 ? .112 : -.114
  return p
}

// The packed skeleton has identity inverse binds. Each rigid part gets
// a rotation about the same physical knee centre, in suit coordinates.
export class Leg {
  hip = new Vector3()
  ankle = new Vector3()
  knee = new Vector3()
  axis = new Vector3()
  pole = new Vector3()
  direction = new Vector3()

  constructor(rig,side) {
    const suffix = side<0 ? '_R' : '_L'
    this.boot = rig.getObjectByName('Boot'+suffix)
    // Fore/aft sole edges in the suit's common bind space.
    const soleZ = side<0 ? .112 : -.114
    this.toe = soleZ+.50
    this.heel = soleZ-.34
    this.shin = rig.getObjectByName('Shin'+suffix)
    this.cap = rig.getObjectByName('Knee'+suffix)
    this.thigh = rig.getObjectByName('Thigh'+suffix)
    this.bindHip = joint(side,-.141*side,1.28,-.051)
    this.bindKnee = joint(side,0,.817,.037)
    this.bindAnkle = joint(side,0,.324,-.063)
    this.up = new Vector3().subVectors(this.bindHip,this.bindKnee)
    this.down = new Vector3().subVectors(this.bindAnkle,this.bindKnee)
    this.upperSq = this.up.lengthSq()
    this.lowerSq = this.down.lengthSq()
    this.up.normalize()
    this.down.normalize()
    this.axis.subVectors(this.bindHip,this.bindAnkle).normalize()
    this.restPole = new Vector3().subVectors(this.bindKnee,this.bindAnkle)
      .projectOnPlane(this.axis).normalize()
    this.walkPole = new Vector3(side*.16,0,1).normalize()
  }

  step(f,stance,cycle,walking,forward,lateral,impact) {
    // Locked strafes use a shorter, flatter step. Forward motion rolls
    // over the toe until the other heel lands, then swings the leg through.
    const u = Math.max(0,(f-stance)/(1-stance))
    const slide = u>0 ? (smooth(u)-.5)*stance : stance*.5-f
    const lift = Math.sin(Math.PI*u)**2
    const off = .42, land = off+.5
    const swing = clamp((f-off)/.5)
    const advance = stance*.5-f+smooth(swing)
    const heelUp = smooth(clamp((f-stance)/(off-stance)))*(1-smooth(clamp(2*swing)))
    const toeUp = smooth(clamp(2*swing-1))*smooth(clamp((1-f)/(1-land)))
    const roll = Math.max(0,forward)
    const pitch = walking*(roll*(.76*heelUp-.40*toeUp)+(1-roll)*.18*forward*lift*Math.sin(2*Math.PI*u))
    const pivot = pitch>0 ? this.toe : this.heel
    const clearance = walking*(.215-.075*impact)*(roll*Math.sin(Math.PI*swing)**2+(1-roll)*lift)
    const distance = cycle*walking
    this.boot.rotation.x = pitch
    this.boot.position.set(
      slide*distance*lateral*.43,
      clearance+pivot*Math.sin(pitch),
      (slide+(advance-slide)*roll)*distance*forward+pivot*(1-Math.cos(pitch))
    )
  }

  pivot(bone) {
    bone.position.copy(this.bindKnee).applyQuaternion(bone.quaternion).negate().add(this.knee)
  }

  solve(pelvis,walking) {
    const {boot,hip,ankle,knee,axis,pole,thigh,shin,cap,direction} = this
    hip.copy(this.bindHip).applyQuaternion(pelvis.quaternion).add(pelvis.position)
    ankle.copy(this.bindAnkle).applyQuaternion(boot.quaternion).add(boot.position)
    axis.subVectors(hip,ankle)
    const span = axis.length()
    axis.normalize()

    // Two-link IK from the planted ankle. Ease into extension to avoid a
    // locked knee. The recessed hip ball takes up the last bit of reach.
    let along = (span*span+this.lowerSq-this.upperSq)/(2*span)
    const limit = Math.sqrt(this.lowerSq)-.005
    const ease = .026*walking
    if(ease>0 && along>limit-ease) along = limit-ease*Math.exp((limit-ease-along)/ease)
    else along = Math.min(along,limit)
    const bend = Math.sqrt(Math.max(0,this.lowerSq-along*along))
    pole.lerpVectors(this.restPole,this.walkPole,walking).projectOnPlane(axis).normalize()
    knee.copy(ankle).addScaledVector(axis,along).addScaledVector(pole,bend)

    thigh.quaternion.setFromUnitVectors(this.up,direction.subVectors(hip,knee).normalize())
    shin.quaternion.setFromUnitVectors(this.down,direction.subVectors(ankle,knee).normalize())
    cap.quaternion.slerpQuaternions(thigh.quaternion,shin.quaternion,.5)
    this.pivot(thigh)
    this.pivot(shin)
    this.pivot(cap)
  }
}
