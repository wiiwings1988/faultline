import test from 'node:test'
import assert from 'node:assert/strict'
import {Bone, BoxGeometry, Group, MeshStandardMaterial, PerspectiveCamera, Scene, Skeleton, SkinnedMesh} from 'three'
import {CrispCombatVfx} from '../src/presentation/effects/crisp-combat-vfx.mjs'
import {Sc2ModelFactory} from '../src/presentation/models/sc2/index.mjs'

test('the first explosion retains the same offscreen shader inputs until battle teardown',async()=>{
  const scene=new Scene()
  const vfx=new CrispCombatVfx(scene)
  const live=[...scene.children]
  let calls=0,disposed=0,geometryFreed=0
  const renderer={compile(holder){
    calls++
    assert.equal(holder.parent,null)
    assert.equal(holder.children.length,2)
    for(const proxy of holder.children){
      const source=live.find(mesh=>mesh.material===proxy.material)
      assert.ok(source)
      assert.equal(proxy.geometry,source.geometry)
      assert.equal(proxy.frustumCulled,false)
      assert.equal(source.visible,false)
      proxy.addEventListener('dispose',()=>disposed++)
      proxy.geometry.addEventListener('dispose',()=>geometryFreed++)
    }
  }}
  try{
    const camera=new PerspectiveCamera()
    await vfx.prewarm(renderer,camera,scene)
    await vfx.prewarm(renderer,camera,scene)
    assert.equal(calls,1)
    assert.equal(scene.children.length,live.length)
    assert.equal(disposed,0)
    assert.equal(geometryFreed,0)
  }finally{vfx.dispose()}
  assert.equal(disposed,2)
  assert.equal(geometryFreed,2)
  assert.equal(scene.children.length,0)
})

test('idle projectile prewarm retains the flight rig, original paint and shadow flags',async t=>{
  const factory=new Sc2ModelFactory({
    async loadLowPriorityBinary(){
      return new TextEncoder().encode(JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[]}]}))
    }
  })
  t.after(()=>factory.dispose())
  const model=await factory.loadGltf('missile_marauder','idle')
  const shell=new SkinnedMesh(new BoxGeometry(),new MeshStandardMaterial())
  const root=new Group(),joint=new Bone()
  shell.name='projectile'
  shell.bind(new Skeleton([joint]))
  shell.castShadow=shell.receiveShadow=true
  root.add(shell,joint)
  model.scene.add(root)
  const camera=new PerspectiveCamera(),scene=new Scene()
  let proxy
  const renderer={compile(holder){proxy=holder.getObjectByName(shell.name)}}
  for(let i=0;i<3&&!proxy;i++){
    factory.pumpGpuPrewarm(renderer,scene,camera,1)
    await Promise.resolve()
  }
  assert.ok(proxy)
  assert.notEqual(proxy,shell)
  assert.equal(proxy.material,shell.material)
  assert.equal(proxy.skeleton.bones.length,1)
  assert.equal(proxy.castShadow,false)
  assert.equal(proxy.receiveShadow,false)
  assert.equal(proxy.frustumCulled,false)
  assert.ok(shell.castShadow&&shell.receiveShadow&&shell.frustumCulled)
})
