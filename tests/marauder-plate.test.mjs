import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh} from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {Remains} from '../src/presentation/effects/remains.mjs'
import {attachMirrorPlate} from '../src/presentation/models/marauder/mirror-plate.mjs'
import {getTslMeta,setTslMeta} from '../src/presentation/models/tsl-node-material.mjs'

// Inspect the TSL NodeMaterial hooks and uniform state without creating a renderer.
// The appearance and live WebGPU/WebGL2 compilation still require the battlefield.
function plateUniforms(material){
  const meta=getTslMeta(material)
  assert.equal(material.isNodeMaterial,true)
  assert(meta.mirrorPlate,'expected mirrorPlate TSL metadata')
  return meta.mirrorPlate
}

test('02D toggles reflective plates per instance without replacing paint, geometry or shader programs',()=>{
  const a=new MeshStandardNodeMaterial(),b=new MeshStandardNodeMaterial()
  const paint={value:.5}
  setTslMeta(a,{paint});setTslMeta(b,{paint})
  const left=attachMirrorPlate(a,5),right=attachMirrorPlate(b,6)
  const first=plateUniforms(a),second=plateUniforms(b)
  const version=a.version
  assert.equal(getTslMeta(a).paint,paint)
  assert.equal(first.plateEquipped.value,0)
  left.equip(true)
  left.update(2)
  right.update(2)
  assert.equal(first.plateEquipped.value,1)
  assert.equal(second.plateEquipped.value,0)
  assert.notEqual(first.plateClock.value,second.plateClock.value)
  assert.equal(a.version,version)
  assert(a.colorNode && a.normalNode && a.outputNode)
  a.dispose()
  b.dispose()
})

test('02D only a successful event can start a ripple; lateral hits and paused clocks stay independent',()=>{
  const material=new MeshStandardNodeMaterial()
  const plate=attachMirrorPlate(material)
  const {plateAge,plateClock}=plateUniforms(material)
  const ages=()=>plateAge.value.toArray()
  plate.absorb(1,'left')
  plate.update(1)
  assert.deepEqual(ages(),[1,1])
  plate.equip(true)
  plate.absorb(2,'right')
  plate.update(1.95)
  assert.deepEqual(ages(),[0,1])
  plate.update(2.11)
  const phase=plateClock.value,frame=ages()
  assert(Math.abs(frame[0]-.25)<1e-6)
  plate.equip(true)
  plate.update(2.11)
  assert.deepEqual(ages(),frame)
  assert.equal(plateClock.value,phase)
  plate.absorb(2.11,'left')
  assert.deepEqual(ages(),[frame[0],0])
  plate.update(2.46)
  assert.equal(ages()[0],1)
  assert(ages()[1]>0 && ages()[1]<1)
  plate.update(2.6)
  assert.deepEqual(ages(),[1,1])
  material.dispose()
})

test('02D axial shots choose one shoulder each, survive a recompile and clear on unequip',()=>{
  const material=new MeshStandardNodeMaterial()
  const plate=attachMirrorPlate(material)
  plate.equip(true)
  plate.absorb(4,'front')
  plate.update(4.1)
  const {plateAge}=plateUniforms(material)
  assert(plateAge.value.x>0 && plateAge.value.x<1)
  assert.equal(plateAge.value.y,1)
  plate.absorb(4.1,'back')
  assert.equal(plateAge.value.y,0)
  assert.equal(plateUniforms(material).plateAge,plateAge)
  plate.equip(false)
  plate.equip(true)
  plate.update(4.15)
  assert.deepEqual(plateAge.value.toArray(),[1,1])
  material.dispose()
})

test('02D the ordinary casualty finish and char pass still run after the mirror hook',()=>{
  const mesh=new Mesh(),live=new MeshStandardNodeMaterial()
  mesh.material=live
  const plate=attachMirrorPlate(live)
  plate.equip(true)
  const remains=new Remains(mesh,true)
  const meta=getTslMeta(mesh.material)
  assert.equal(meta.mirrorPlate.plateEquipped.value,1)
  assert.equal(meta.wreck.params,mesh.material.wreckParams)
  assert.equal(meta.wreck.params.z,1)
  remains.update(.35,.75)
  assert.equal(mesh.material.wreckParams.x,.35)
  assert.equal(mesh.material.wreckParams.w,.75)
  assert.equal(mesh.material.wreckParams.z,1)
  assert.equal(meta.wreck.prevOutputStage,'mirrorPlate')
  assert.equal(meta.outputStage,'remains')
  assert.notEqual(mesh.material.outputNode,live.outputNode)
  remains.dispose()
  assert.equal(mesh.material,live)
  live.dispose()
})
