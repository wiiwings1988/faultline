import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {Sc2ModelFactory} from '../src/presentation/models/sc2/index.mjs'

function source(t) {
  const scene = new T.Group(), bone = new T.Bone()
  scene.name = 'warp.source'
  bone.name = 'driver'
  const mesh = new T.SkinnedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial())
  mesh.name = 'warp.shell'
  mesh.bind(new T.Skeleton([bone]))
  scene.add(mesh, bone)
  const animations = ['Stand Build Start', 'Stand Build', 'Stand Build End', 'GLstand'].map((name, i) => {
    const path = i === 3 ? 'driver.position[y]' : 'driver.position[x]'
    return new T.AnimationClip(name, 4, [new T.NumberKeyframeTrack(path, [0, 4], [0, 10 * (i+1)])])
  })
  t.after(() => {mesh.geometry.dispose();mesh.material.dispose();mesh.skeleton.dispose()})
  return {scene, animations}
}

function site(ctrl, x) {
  const scene = new T.Scene(), base = new T.Group(), root = new T.Group()
  scene.add(base)
  base.position.x = x
  base.add(root)
  root.add(ctrl.holder)
  const lights = [], arcs = []
  const vfx = {
    pulseProtossWarpLight(...values) {lights.push(values)},
    emitProtossWarpPulse(...values) {arcs.push(values)},
  }
  return {
    lights, arcs,
    update(build, timeSeconds = 1, dt = .04) {
      ctrl.update({build, timeSeconds, dt, entityId:x, root, radius:28, vfx})
    },
  }
}

test('concurrent warp sites retain separate materials, animation, pulse timing and light coordinates', t => {
  const gltf = source(t), factory = new Sc2ModelFactory()
  t.after(() => factory.dispose())
  const a = factory.acquireProtossWarp(gltf), b = factory.acquireProtossWarp(gltf)
  const one = site(a, 91), two = site(b, 272)
  const shell = ctrl => ctrl.holder.getObjectByName('warp.shell')
  const fade = ctrl => shell(ctrl).material.opacityNode.value
  const driver = ctrl => shell(ctrl).skeleton.bones[0]
  assert.notEqual(a.mixer,b.mixer)
  assert.notEqual(driver(a),driver(b))
  assert.notEqual(shell(a).material,shell(b).material)
  assert.equal(shell(a).geometry,shell(b).geometry)
  one.update(.94, 20)
  const opacity = fade(a)
  const pose = driver(a).position.clone()
  two.update(.1, 20)
  assert.deepEqual(driver(a).position,pose)
  assert.notDeepEqual(driver(b).position,pose)
  assert.notEqual(fade(b),opacity)
  assert.equal(fade(a),opacity)
  assert.equal(one.lights[0][0],91)
  assert.equal(two.lights[0][0],272)
  assert.equal(one.arcs[0][1],91)
  assert.equal(two.arcs[0][1],272)
  two.update(.1, 20.01, 0)
  assert.equal(two.arcs.length,1)
  const mat = shell(a).material
  a.holder.scale.setScalar(.05)
  a.holder.position.y = -11
  mat.opacity = .2
  factory.releaseProtossWarp(a)
  assert.equal(a.holder.parent,null)
  const reused = factory.acquireProtossWarp(gltf)
  assert.equal(reused,a)
  assert.equal(shell(reused).material,mat)
  assert.equal(mat.opacity,1)
  assert.equal(reused.holder.scale.x,1)
  assert.equal(reused.holder.position.y,0)
  const next = site(reused,430)
  next.update(.1, .01)
  assert.equal(next.arcs.length,1)
  assert.equal(next.lights[0][0],430)
  assert.deepEqual(driver(a).position,driver(b).position)
  assert.equal(fade(a),fade(b))
})

test('live buildings return rigs after cancellation or completion and never replay a completion burst',t=>{
  const factory = new Sc2ModelFactory(), warp = source(t)
  const structure = {scene:new T.Group(),animations:[]}
  const finished = []
  factory.setDeferPrewarm(true)
  factory.getResolvedGltf = key => key==='protoss_build' ? warp : structure
  factory.loadGltf = async key => factory.getResolvedGltf(key)
  factory.vfx.emitProtossWarpComplete = (...args) => finished.push(args[5])
  factory.vfx.emitProtossWarpPulse = factory.vfx.pulseProtossWarpLight = () => {}
  t.after(()=>factory.dispose())
  function create(id,kind){
    const entity={id,kind,team:0,build:.24,started:true,hp:200}
    const actor=factory.create(kind.slice(4),kind,0,id,entity)
    const parent=new T.Group()
    parent.add(actor.root)
    new T.Scene().add(parent)
    t.after(()=>actor.dispose())
    const rig=actor.root.getObjectByName('warp.source')
    assert.ok(rig)
    actor.update(entity,0)
    return {actor,rig,entity}
  }
  const first=create(11,'sc2_pylon'), second=create(12,'sc2_pylon')
  assert.notEqual(first.rig,second.rig)
  first.actor.dispose()
  assert.equal(first.rig.parent,null)
  const replacement=create(13,'sc2_gateway')
  assert.equal(replacement.rig,first.rig)
  assert.notEqual(replacement.rig.scale.x,second.rig.scale.x)
  for(const time of [.1,.2])second.actor.update({...second.entity,build:1},time)
  assert.deepEqual(finished,[12])
  assert.equal(second.rig.parent,null)
  assert.equal(replacement.rig.parent,replacement.actor.root)
  const next=create(14,'sc2_pylon')
  assert.equal(next.rig,second.rig)
})

test('a live start cannot borrow the loading batch until compilation releases both independent rigs', async t => {
  const factory = new Sc2ModelFactory({
    async loadBinary() {
      return new TextEncoder().encode(JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[]}]}))
    },
  })
  t.after(() => factory.dispose())
  const model = await factory.loadGltf('protoss_build')
  const gltf = source(t)
  model.scene.add(gltf.scene)
  model.animations = gltf.animations
  const compiling = Promise.withResolvers()
  let warmed
  const renderer = {compile(holder) {
    warmed = holder.children.filter(node => node.getObjectByName('warp.source'))
    return compiling.promise
  }}
  factory.pumpGpuPrewarm(renderer,new T.Scene(),new T.OrthographicCamera(),0,null,true)
  assert.equal(warmed.length,2)
  const live = factory.acquireProtossWarp(model)
  assert.ok(!warmed.includes(live.holder))
  assert.ok(warmed.every(node => node.parent))
  compiling.resolve()
  await compiling.promise
  const first = factory.acquireProtossWarp(model), second = factory.acquireProtossWarp(model)
  assert.notEqual(first.holder,second.holder)
  assert.ok(warmed.includes(first.holder))
  assert.ok(warmed.includes(second.holder))
  assert.ok(warmed.every(node => !node.parent))
})

test('overflow, late release and teardown dispose each owned rig once without freeing borrowed geometry', t => {
  const gltf = source(t), factory = new Sc2ModelFactory()
  let skeletons = 0, materials = 0, shared = 0
  const rigs = Array.from({length:7}, () => factory.acquireProtossWarp(gltf))
  gltf.scene.getObjectByName('warp.shell').geometry.addEventListener('dispose',()=>shared++)
  const total = rigs.reduce((n, ctrl) => n+ctrl.ownedMats.length,0)
  for (const ctrl of rigs) {
    site(ctrl, 1)
    for (const mat of ctrl.ownedMats) mat.addEventListener('dispose', () => materials++)
    ctrl.holder.getObjectByName('warp.shell').skeleton.dispose = () => skeletons++
  }
  for (const ctrl of rigs.slice(0,6)) factory.releaseProtossWarp(ctrl)
  assert.equal(skeletons,2)
  assert.equal(shared,0)
  factory.dispose()
  factory.releaseProtossWarp(rigs[6])
  assert.equal(skeletons,7)
  assert.equal(materials,total)
  assert.equal(shared,0)
  assert.ok(rigs.every(ctrl => !ctrl.holder.parent))
})

test('materialization borrows the warmed shell, isolates simultaneous sites and restores the solid caster', async t => {
  const factory = new Sc2ModelFactory({
    async loadModule() { return {} },
    async loadBinary() {
      return new TextEncoder().encode(JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[]}]}))
    },
  })
  const model = await factory.loadGltf('pylon')
  const mesh = new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0xd8c998}))
  mesh.name = 'building.shell'
  model.scene.add(mesh)
  let warmed, solid
  factory.pumpGpuPrewarm({compile(holder) {
    holder.traverse(node => {
      if(node.name!==mesh.name) return
      if(node.material.transparent) warmed = node.material
      else solid = node.material
    })
  }},new T.Scene(),new T.OrthographicCamera(),0,null,true)
  await Promise.resolve()
  assert.ok(warmed && solid)
  assert.notEqual(warmed,solid)
  assert.equal(warmed.depthWrite,false)
  assert.equal(warmed.emissive.getHex(),0x28a8ff)
  const warp = source(t)
  factory.setDeferPrewarm(true)
  factory.getResolvedGltf = key => key==='protoss_build' ? warp : model
  factory.loadGltf = async key => factory.getResolvedGltf(key)
  factory.vfx.emitProtossWarpComplete = factory.vfx.emitProtossWarpPulse = factory.vfx.pulseProtossWarpLight = () => {}
  const actors = []
  t.after(()=>{for(const a of actors) a.dispose();factory.dispose()})
  function siteAt(id,build,team=0){
    const e = {id,kind:'sc2_pylon',team,build,started:true,hp:200}
    const actor = factory.create('pylon',e.kind,team,id,e)
    actors.push(actor)
    let tick = 0
    const update = value => actor.update({...e,build:value},++tick/20)
    update(build)
    return {actor,update,mesh:actor.root.getObjectByName(mesh.name)}
  }
  const a=siteAt(1,.946),b=siteAt(2,.988)
  assert.equal(a.mesh.material,warmed)
  assert.notEqual(a.mesh.material,b.mesh.material)
  assert.equal(a.mesh.castShadow,false)
  const previous=b.mesh.material.opacity
  a.update(.968)
  assert.equal(b.mesh.material.opacity,previous)
  assert.notEqual(warmed.opacity,previous)
  const tint=warmed.color.clone()
  a.update(.995)
  assert.equal(a.mesh.material,solid)
  assert.equal(a.mesh.material.transparent,false)
  assert.equal(a.mesh.castShadow,true)
  const enemy=siteAt(3,.956,1)
  assert.notEqual(enemy.mesh.material,warmed)
  const c=siteAt(4,.945)
  assert.equal(c.mesh.material,warmed)
  assert.equal(warmed.opacity,.76)
  assert.ok(tint.equals(warmed.color))
  c.actor.dispose()
  assert.equal(siteAt(5,.975).mesh.material,warmed)
  assert.equal(b.mesh.material.opacity,previous)
})

test('drawing a paused construction site keeps exactly one continuous light and never replays arcs',t=>{
  const factory=new Sc2ModelFactory(),warp=source(t)
  factory.setDeferPrewarm(true)
  const building={scene:new T.Group(),animations:[]}
  factory.getResolvedGltf=k=>k==='protoss_build'?warp:building
  factory.loadGltf=async k=>factory.getResolvedGltf(k)
  const lights=[],arcs=[]
  factory.vfx.pulseProtossWarpLight=(...args)=>lights.push(args)
  factory.vfx.emitProtossWarpPulse=(...args)=>arcs.push(args)
  const site={id:9,kind:'sc2_pylon',team:0,hp:100,build:.46,started:true}
  const actor=factory.create('pylon',site.kind,0,site.id,site)
  t.after(()=>{actor.dispose();factory.dispose()})
  const base=new T.Group()
  base.position.set(31,2,18)
  new T.Scene().add(base)
  base.add(actor.root)
  actor.update(site,12)
  const n=arcs.length
  assert.equal(lights.length,1)
  for(let i=0;i<3;i++)actor.update(site,12)
  assert.equal(lights.length,4)
  assert.deepEqual(lights[0],lights[3])
  assert.equal(arcs.length,n)
  actor.update({...site,started:false},12)
  assert.equal(lights.length,4)
})
