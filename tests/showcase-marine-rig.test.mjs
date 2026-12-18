import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {defineRig,readAnatomy,bindSuit,grip} from '../tools/showcase/units/marine-rig.mjs'
import {aimedGrip} from '../tools/showcase/units/marine-rebind.mjs'

test('A3 forms two independent branches above the hips and both wrists inherit elbow motion',()=>{
  const {rig,bones:b}=defineRig()
  assert.equal(b.BoneSpine01.parent,rig)
  assert.equal(b.BoneWaist.parent,rig)
  for(const side of ['R','L']){
    const chain=names=>names.map(name=>b['Bone'+name+side])
    const [arm,forearm,hand]=chain(['Arm','ForeArm','Hand'])
    assert.equal(hand.parent,forearm)
    assert.equal(forearm.parent,arm)
    assert.equal(arm.parent.parent,b.BoneSpine02)
    const [hip,leg,calf,foot]=chain(['Hip','Leg','Calf','Foot'])
    assert.equal(hip.parent,b.BoneWaist)
    assert.equal(leg.parent,hip)
    assert.equal(calf.parent,leg)
    assert.equal(foot.parent,calf)
    assert.equal(calf.position.length(),.45)
    assert.equal(foot.position.length(),.385)
    const end=()=>hand.getWorldPosition(new T.Vector3())
    const before=end()
    forearm.rotation.x=.5
    assert.ok(before.distanceTo(end())>.2)
  }
  assert.equal(b.Rifle.parent,b.BoneHandR)
  assert.equal(b.Shield_L.parent,b.BoneForeArmL)
  assert.equal(b.Muzzle.parent,b.Rifle)
})

test('incomplete or incorrectly parented reference rig is rejected before playback',()=>{
  const {rig,bones}=defineRig()
  assert.equal(readAnatomy(rig).BoneHandL,bones.BoneHandL)
  bones.BoneHandL.removeFromParent()
  assert.throws(()=>readAnatomy(rig),/BoneHandL/)
  bones.BoneSpine02.add(bones.BoneHandL)
  assert.throws(()=>readAnatomy(rig),/BoneHandL/)
})

test('the A3 stock follows the shoulder and recoil leaves the handguard rigid',()=>{
  const shoulder=new T.Vector3(-.32,1.52,-.12)
  const gun=new T.Quaternion().setFromEuler(new T.Euler(-.06,.09,-.02))
  const forward=new T.Vector3(0,0,1).applyQuaternion(gun)
  const wrist=aimedGrip(shoulder,gun,0)
  const kicked=aimedGrip(shoulder,gun,-.04)
  assert.ok(kicked.distanceTo(wrist.clone().addScaledVector(forward,-.04))<1e-6)
  const offset=new T.Vector3(.02,-.01,-.05)
  assert.ok(aimedGrip(shoulder.clone().add(offset),gun,0).distanceTo(wrist.clone().add(offset))<1e-6)
  const {bones:b}=defineRig()
  b.BoneHandR.quaternion.copy(gun)
  b.BoneHandR.position.copy(kicked).sub(b.BoneForeArmR.getWorldPosition(new T.Vector3()))
  const target=b.Rifle.localToWorld(grip.L.clone())
  assert.ok(Math.abs(target.distanceTo(kicked)-grip.L.distanceTo(grip.R))<1e-6)
  assert.ok(b.Muzzle.getWorldDirection(new T.Vector3()).distanceTo(forward)<1e-6)
  assert.ok(aimedGrip(shoulder,gun,-5).distanceTo(wrist)<.07)
})

test('new rigid weights split the support glove, leaving the original rifle batch untouched',()=>{
  const {bones}=defineRig()
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    -.05,-.04,.41, .02,-.03,.46, .01,-.08,.45,
    -.07,.01,.38, .07,.01,.38, .07,.18,.9
  ],3))
  geometry.setIndex([0,1,2,3,4,5])
  geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(new Uint16Array(24),4))
  const rig=new T.Bone()
  rig.name='Rifle'
  const bound=bindSuit({rig,geometry},bones)
  const joint=i=>bound.joints[bound.geometry.attributes.skinIndex.getX(i)]
  for(const i of [0,1,2])assert.equal(joint(i),bones.Glove_L)
  for(const i of [3,4,5])assert.equal(joint(i),bones.Rifle)
  assert.deepEqual([...geometry.attributes.skinIndex.array],Array(24).fill(0))
  assert.notEqual(bound.geometry,geometry)
  bound.geometry.dispose()
  geometry.dispose()
})
