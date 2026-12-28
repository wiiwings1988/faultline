import {MathUtils,Quaternion,Vector3} from 'three'
import {isFormSpell,stanceSpells} from './animation.mjs'

// Transient additive local pose. Restore the mixer-authored pose before
// every animation sample, including direct attack and death transitions.
// Joint axes differ per imported rig; express the bend in the actor's
// coordinate frame before converting to the joint parent's local frame.
export class Wc3PoseOffsets {
  originals = new Map()
  axis = new Vector3()
  basis = new Quaternion()
  parent = new Quaternion()
  delta = new Quaternion()

  restore() {
    for (const [node,quaternion] of this.originals) node.quaternion.copy(quaternion)
    this.originals.clear()
  }

  bend(body,node,x,z) {
    const amount=Math.hypot(x,z)
    if (!node || !node.parent || amount<1e-5) return
    if (!this.originals.has(node)) this.originals.set(node,node.quaternion.clone())
    body.rig.getWorldQuaternion(this.basis)
    node.parent.getWorldQuaternion(this.parent).invert()
    this.axis.set(x/amount,0,z/amount).applyQuaternion(this.basis).applyQuaternion(this.parent)
    node.quaternion.premultiply(this.delta.setFromAxisAngle(this.axis,amount))
  }
}

const noBodyGesture=new Set(['Auco','Adtn','Aco2','Aco3','Adec','Aeat','Agra','Aave','Amil','Amic','Alam','Asac','Auns'])

// Last-resort anticipation and follow-through for model packs that offer
// neither a usable cast nor attack clip. No geoset or root motion is authored
// here. Stance skills stay in their existing action (including a walk).
export function applyCastGesture(body,e,clock) {
  const id=e.spell?.split(':')[1]
  if (!id || isFormSpell(id) || noBodyGesture.has(id) || e.heroView?.polymorph ||
      body.spec.building || e.burrowed || body.action==='morph' ||
      body.action==='spin' || body.action==='attack' || body.action==='channel') return
  const stance=stanceSpells.has(id)
  const idleStand=body.action==='spell' && /^stand(?!.*(?:channel|spell|work))/i.test(body.active?.name ?? '')
  if (!stance && !idleStand) return
  const point=body.spec.castPointSec
  const prepared=clock.remaining>0
  const progress=prepared ? MathUtils.clamp(1-clock.remaining/Math.max(point,.001),0,1) : 1
  const age=clock.elapsed ?? 0
  // A wind-up draws the weight back, a committed spell pushes forward
  // and decays. No follow-through is produced after a cancelled order.
  const drive=prepared ? -.1*progress : .16*Math.sin(Math.PI*MathUtils.clamp(age/.36,0,1))
  const joint=body.sockets.contactJoint(body) ?? body.rig
  body.poseOffsets.bend(body,joint,drive*(stance ? .65 : 1),0)
}
