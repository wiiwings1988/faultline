import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {armature,grips,lengths} from '../tools/art/marine/09/model/rig.mjs'
import {pose} from '../tools/art/marine/09/model/pose.mjs'
import {readAnatomy} from '../tools/showcase/units/marine-rig.mjs'
import {Marine09Stage} from '../tools/showcase/units/marine09.mjs'
import {Vector3} from 'three'

const location=bone=>bone.getWorldPosition(new Vector3())
test('09 keeps a low rifle, locked grips and a separate upper-body chain',()=>{
  const {root,n}=armature()
  assert.equal(readAnatomy(root).BoneArmR,n.BoneArmR)
  for(const [clip,t] of [['Idle',0],['Walk',.18],['Basic',.167],['Fall',1.55]]){
    pose(n,clip,t)
    for(const side of ['R','L']){
      const wrist=location(n['BoneHand'+side])
      assert.ok(wrist.distanceTo(n.Rifle.localToWorld(grips[side].clone()))<.001)
      assert.ok(Math.abs(wrist.distanceTo(location(n['BoneForeArm'+side]))-lengths.lower)<1e-6)
    }
    if(clip==='Basic')assert.ok(location(n.Shoulder_R).y-location(n.Muzzle).y>.3)
  }
})
test('09 high and field editions are self-contained skins with matching joint names and soft seals',async()=>{
  let names
  for(const level of ['High','Low']){
    const bytes=await readFile(new URL('../assets/units/marine/09/Marine-09-'+level+'.glb',import.meta.url))
    const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    const order=gltf.skins[0].joints.map(i=>gltf.nodes[i].name)
    assert.deepEqual(order,names??=order)
    assert.ok(order.includes('Muzzle')&&order.includes('Shield_L'))
    assert.ok(gltf.images.every(image=>image.bufferView!==undefined))
    assert.deepEqual(gltf.animations.map(a=>a.name),['Idle','Walk','Basic','Fall'])
    const data=28+bytes.readUInt32LE(12)
    const pairs=new Set()
    for(const m of gltf.meshes)for(const {attributes:a} of m.primitives){
      const weights=gltf.accessors[a.WEIGHTS_0],joints=gltf.accessors[a.JOINTS_0]
      assert.equal(weights.count,joints.count)
      const offset=acc=>data+(gltf.bufferViews[acc.bufferView].byteOffset??0)+(acc.byteOffset??0)
      for(let i=0;i<weights.count;i++){
        const ids=[]
        let sum=0
        for(let j=4*i;j<4*i+4;j++){
          const w=bytes.readFloatLE(offset(weights)+4*j)
          if(w>0)ids.push(order[bytes.readUInt16LE(offset(joints)+2*j)])
          sum+=w
        }
        assert.ok(Math.abs(sum-1)<1e-5)
        if(ids.length>1)pairs.add(ids.join('/'))
      }
    }
    for(const s of ['L','R']){
      for(const [a,b] of [['Arm','ForeArm'],['ForeArm','Hand'],['Hip','Leg'],['Leg','Calf'],['Calf','Foot']])
        assert.ok(pairs.has('Bone'+a+s+'/Bone'+b+s))
    }
  }
})
test('09 declines an incomplete clip set instead of silently using 08',()=>{
  assert.throws(()=>new Marine09Stage({scene:null,animations:[{name:'Idle'}]}),/缺少动作 Walk/)
})
