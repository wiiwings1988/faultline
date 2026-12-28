import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {mapLayout,stormRegion} from '../src/domain/shared.ts'
import {SC2_MODEL_PACKS} from '../src/presentation/sc2/manifest.ts'
import {RENDER_ORDER} from '../src/presentation/render-order.mjs'
import {withTerrainImages} from './terrain-images.mjs'
import {aftermathItems,aftermathById} from '../src/presentation/stage/environment/aftermath-items.mjs'
import {deathPose} from '../src/presentation/stage/environment/aftermath-models.mjs'
import {aftermathSites} from '../src/presentation/stage/environment/aftermath-sites.mjs'
const {Aftermath}=await withTerrainImages(()=>import('../src/presentation/stage/environment/aftermath.mjs'))

test('passing and stopped units leave wrecks, stains and emitters in place',t=>{
  const layer=new Aftermath(new T.Group(),null,RENDER_ORDER)
  t.after(()=>layer.dispose())
  const root=new T.Group(),stain=new T.Mesh(),body=new T.Object3D()
  root.add(stain,body)
  layer.root.add(root)
  const emitter={kind:'fire',x:100,y:4,z:100,size:18,seed:7}
  layer.items.push({x:100,z:100,radius:30,root,stain,pieces:[stain,body],emitters:[emitter]})
  layer.ready=true
  const camera={factor:1,bounds:()=>({x:0,y:0,w:300,h:300})}
  const env={map:'training',puddles:{level:0},liveCreep:{hasData:false,isCoveredAt:()=>true}}
  function draw(poses,visible=true){
    layer.update(env,1,{weather:'clear'},poses,camera)
    assert.equal(root.visible,visible)
    assert.equal(body.userData.burial,visible?0:1)
    assert.equal(stain.userData.burial,body.userData.burial)
    assert.deepEqual(layer.emitting,visible?[emitter]:[])
  }
  const unit={kind:'marine',x:100,y:100,hp:40}
  for(const x of [30,50,100,150,170])draw([{...unit,x,moving:true}])
  draw([unit,{...unit,kind:'sc2_siege_tank_sieged'},{...unit,kind:'sc2_spine_crawler',uprooted:true}])
  const barracks={...unit,kind:'sc2_barracks'}
  draw([{...barracks,started:false}])
  draw([unit,barracks],false)
  draw([{...barracks,flying:true}])
  env.liveCreep.hasData=true
  draw([unit],false)
  env.liveCreep.hasData=false
  draw([unit])
})

test('war relics reference unique catalogue entries and existing death clips',()=>{
  assert.equal(aftermathItems.length,aftermathById.size)
  for(const item of aftermathItems){
    assert.ok(SC2_MODEL_PACKS[item.key]?.animations.includes(item.clip),item.id+' '+item.key+' '+item.clip)
    assert.ok(item.span>0&&item.at>=0&&item.sink>=0&&item.sink<1,item.id)
  }
  for(const group of ['W02','W03','W05','W06']){
    const first=group==='W02'||group==='W03'?4:1
    for(let i=first;i<first+3;i++)assert.ok(aftermathById.has(group+'-0'+i))
  }
})

test('detached wrecks keep all encounter transforms, wet ground masks and emission ports through a switch',async t=>{
  const layer=new Aftermath(new T.Group(),null,RENDER_ORDER)
  t.after(()=>layer.dispose())
  for(const id of ['W06-01','W05-01']){
    const root=new T.Group()
    root.userData.vents=[{position:[1,2,3],kind:'fire',size:18}]
    layer.templates.set(id,{root,bones:[],center:new T.Vector3(1,5,-3),ground:-2,size:new T.Vector3(49,20,34)})
    layer.stamps.set(id,{material:new T.MeshBasicMaterial(),width:74,map:new T.Texture(),crash:id==='W06-01'})
  }
  layer.ready=true
  const relief=stormRegion('storm'),target={root:new T.Group(),relief,snowBed:(x,z)=>x%97+z%73>75}
  let marks
  const env={map:'storm',themes:{active:target,style:'jungle'},surfaceHeightAt:relief.heightAt,
    surface:{props:{setAftermath(p){marks=p}}}}
  let slices=0
  const plan=await layer.prepareLayout('storm','jungle',target,relief,relief.heightAt,
    async()=>{slices++;assert.equal(layer.items.length,0)},()=>true)
  assert.ok(slices>=2)
  assert.equal(plan.items.length,slices)
  const original=plan.items.slice()
  for(const item of original)assert.equal(item.root.parent,null)
  layer.arrange(env,plan)
  plan.dispose()
  assert.equal(layer.items.length,original.length)
  for(const item of original)assert.equal(item.root.parent,layer.root)
  const footprints=marks,locations=layer.locations
  layer.clear()
  layer.arrange(env)
  assert.deepEqual(marks,footprints)
  assert.deepEqual(layer.locations,locations)
  assert.equal(layer.items.length,original.length)
  layer.items.forEach((item,i)=>{
    const other=original[i]
    assert.equal(item.id,other.id)
    assert.deepEqual(item.emitters,other.emitters)
    assert.deepEqual(item.root.matrixWorld.elements,other.root.matrixWorld.elements)
    for(const [key,a] of Object.entries(item.stain.geometry.attributes))
      assert.deepEqual(a.array,other.stain.geometry.attributes[key].array)
  })
})

test('the pose and material visibility use the same numbered clip without looping',()=>{
  const scene=new T.Group(),map=new T.Texture(),geometry=new T.BoxGeometry(2,2,2)
  function part(normal,variant){
    const material=new T.MeshStandardMaterial({map})
    material.userData.sc2Dissolve={seqs:{
      Death:{mid:[[0,normal]]},'Death 04':{mid:[[0,normal],[.1,variant]]},
    }}
    scene.add(new T.Mesh(geometry,material))
    return material
  }
  const live=part(1,-1),wreck=part(-1,1)
  const data={scene,animations:[new T.AnimationClip('Death 04',1,[])]}
  const item={...aftermathById.get('W06-01'),rotation:undefined,sink:.25}
  const pose=deathPose(data,item,1),visible=[]
  pose.root.traverse(n=>{if(n.isMesh)visible.push(n.material)})
  assert.equal(visible.length,1)
  assert.equal(visible[0],wreck)
  assert.equal(pose.ground,-.5)
  assert.equal(scene.children[0].material,live)
  assert.throws(()=>deathPose(data,{...item,at:1},1),/采样时间/)
  for(const resource of [geometry,live,wreck,map])resource.dispose()
})

test('encounters rotate as a set, keep mining sites clear and survive a missing pack',()=>{
  const available=new Set(['W06-01','W05-01'])
  const arrange=()=>aftermathSites('training','original',null,available)
  const sites=arrange()
  assert.ok(sites.length>=2)
  assert.equal(sites.length%2,0)
  assert.deepEqual(arrange(),sites)
  for(let i=0;i<sites.length;i+=2){
    const lead=sites[i],other=sites[i+1]
    assert.deepEqual([lead.id,other.id],['W06-01','W05-01'])
    assert.equal(lead.encounter,other.encounter)
    const dx=other.x-lead.x,dz=other.z-lead.z
    assert.ok(Math.abs(Math.hypot(dx,dz)-lead.radius-other.radius-8)<1e-6)
    assert.ok(Math.abs(Math.cos(lead.yaw)*dz+Math.sin(lead.yaw)*dx-Math.hypot(dx,dz)*Math.cos(1.84))<1e-6)
    for(const q of [lead,other])for(const ore of mapLayout('training').ores){
      assert.ok(Math.hypot(q.x-ore.x,q.z-ore.y)>=q.radius+125)
    }
  }
  available.delete('W05-01')
  assert.deepEqual(arrange(),[])
})
