import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshStandardMaterial,ShaderLib} from 'three'
import {Remains} from '../src/presentation/effects/remains.mjs'
import {attachMirrorPlate} from '../src/presentation/models/marauder/mirror-plate.mjs'

// Inspect the material hooks and state without creating a renderer. The
// appearance and live WebGL compilation still require the battlefield.
function surface(material){
  const shader={...ShaderLib.standard,uniforms:{}}
  material.onBeforeCompile(shader)
  return shader
}

test('02D toggles reflective plates per instance without replacing paint, geometry or shader programs',()=>{
  const a=new MeshStandardMaterial(),b=new MeshStandardMaterial()
  const paint={value:.5}
  a.onBeforeCompile=b.onBeforeCompile=shader=>{shader.uniforms.paint=paint}
  const left=attachMirrorPlate(a,5),right=attachMirrorPlate(b,6)
  const first=surface(a),second=surface(b)
  const version=a.version,key=a.customProgramCacheKey()
  assert.equal(first.uniforms.paint,paint)
  assert.equal(first.uniforms.plateEquipped.value,0)
  left.equip(true)
  left.update(2)
  right.update(2)
  assert.equal(first.uniforms.plateEquipped.value,1)
  assert.equal(second.uniforms.plateEquipped.value,0)
  assert.notEqual(first.uniforms.plateClock.value,second.uniforms.plateClock.value)
  assert.equal(a.customProgramCacheKey(),key)
  assert.equal(b.customProgramCacheKey(),key)
  assert.equal(a.version,version)
  assert.match(first.vertexShader,/attribute vec4 mirrorPanel/)
  assert.match(first.fragmentShader,/plateHorizon\(ray,/)
  a.dispose()
  b.dispose()
})

test('02D only a successful event can start a ripple; lateral hits and paused clocks stay independent',()=>{
  const material=new MeshStandardMaterial()
  const plate=attachMirrorPlate(material)
  const {plateAge,plateClock}=surface(material).uniforms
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
  const material=new MeshStandardMaterial()
  const plate=attachMirrorPlate(material)
  plate.equip(true)
  plate.absorb(4,'front')
  plate.update(4.1)
  const {plateAge}=surface(material).uniforms
  assert(plateAge.value.x>0 && plateAge.value.x<1)
  assert.equal(plateAge.value.y,1)
  plate.absorb(4.1,'back')
  assert.equal(plateAge.value.y,0)
  assert.equal(surface(material).uniforms.plateAge,plateAge)
  plate.equip(false)
  plate.equip(true)
  plate.update(4.15)
  assert.deepEqual(plateAge.value.toArray(),[1,1])
  material.dispose()
})

test('02D the ordinary casualty finish and char pass still run after the mirror hook',()=>{
  const mesh=new Mesh(),live=new MeshStandardMaterial()
  mesh.material=live
  const plate=attachMirrorPlate(live)
  plate.equip(true)
  const remains=new Remains(mesh,true)
  const {fragmentShader,uniforms}=surface(mesh.material)
  assert.equal(uniforms.plateEquipped.value,1)
  assert.equal(uniforms.wreckState.value.z,1)
  assert.match(fragmentShader,/plateHeat;[\s\S]*float wreckAge[\s\S]*#include <opaque_fragment>/)
  remains.dispose()
  assert.equal(mesh.material,live)
  live.dispose()
})
