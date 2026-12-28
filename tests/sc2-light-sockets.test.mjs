import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Sc2ModelFactory} from '../src/presentation/models/sc2/index.mjs'
import {LightSockets, barrelOrder} from '../src/presentation/models/sc2/light-sockets.mjs'
import {BODY_LIGHTS, MORPH_LIGHTS, WEAPON_SOCKETS} from '../src/presentation/effects/field-light-catalog.mjs'

// Keep the actual GLB nodes, triangles, skin, animations and loader
// associations. This Node test only needs the texture-independent geometry.
async function actor(t, key, entity) {
  const bytes = readFileSync(new URL('../assets/placeholder-sc2/terran/models/'+key+'.glb',import.meta.url))
  const loader = new GLTFLoader().register(parser=>({
    name:'GeometryOnly', beforeRoot(){
      for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
    },
  }))
  const source = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  const factory = new Sc2ModelFactory()
  factory.setDeferPrewarm(true)
  factory.getResolvedGltf = k=>k===key ? source : null
  factory.loadGltf = async k=>factory.getResolvedGltf(k)
  const views = new Set()
  const create=id=>{
    const view=factory.create(key,entity?.kind??'sc2_'+key,0,id,entity)
    views.add(view)
    view.root.position.set(762,13,-120)
    view.root.rotation.y=.73
    return view
  }
  t.after(()=>{
    for(const view of views)view.hardDispose()
    factory.dispose()
    source.scene.traverse(n=>{
      n.geometry?.dispose()
      n.material?.dispose()
      n.skeleton?.dispose()
    })
  })
  return {view:create(1),create,source}
}

const close=(a,b)=>assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<1e-5,JSON.stringify({a,b}))
function weapon(view,time,event,name){
  const node=view.root.getObjectByName(name)
  assert.ok(node,name)
  view.fire(time,event)
  const expected=node.getWorldPosition(new T.Vector3())
  close(view.muzzleWorld(),expected)
  close(view.muzzleWorld(),expected)
}

test('Thor alternates the two pairs of cannons independently of the upper launchers',async t=>{
  const {view,create}=await actor(t,'thor')
  const cannon={weaponEffect:'ThorsHammer',style:'cannon'}
  const missile={weaponEffect:'JavelinMissileLaunchersPersistent',style:'missile'}
  const second=create(2)
  for(const [i,name] of ['07','05','08','06','07'].entries()){
    weapon(view,i*2,cannon,'Ref_Weapon_'+name)
    weapon(view,i*2+1,missile,'Ref_Weapon_'+['01','03','02','04','01'][i])
  }
  weapon(second,0,cannon,'Ref_Weapon_07')
  weapon(view,10,{style:'missile'},'Ref_Weapon_03')
  weapon(view,11,{...cannon,style:'missile'},'Ref_Weapon_05')
  view.dispose()
  const next=create(3)
  assert.equal(next,view)
  weapon(next,0,missile,'Ref_Weapon_01')
  weapon(next,1,cannon,'Ref_Weapon_07')
})

test('assault Vikings fire right and left only, including glTF original and sanitized names',async t=>{
  const {view}=await actor(t,'viking_assault')
  const shot={weaponEffect:'TwinGatlingCannons',style:'gauss'}
  for(const [i,side] of ['Right','Left','Right'].entries())weapon(view,i,shot,'Ref_Weapon_'+side)
  const nodes=['Ref_Weapon_02','Ref_Weapon Left','Ref_Weapon_Right','Ref_Weapon'].map(name=>({name,userData:{}}))
  assert.deepEqual(barrelOrder(WEAPON_SOCKETS.viking_assault.ground,nodes),[nodes[2],nodes[1]])
})

test('carrier engine requires its animated parent, visibility and a live view',async t=>{
  const {view,source}=await actor(t,'carrier')
  const anchor=BODY_LIGHTS.sc2_carrier.anchor, out=new T.Vector3()
  const parent=view.root.getObjectByName('DummyEnginesVisibility')
  const socket=view.root.getObjectByName('Star2Ribbon05engine')
  assert.equal(view.lightAnchor(anchor,out),false)
  parent.scale.setScalar(1)
  assert.equal(view.lightAnchor(anchor,out),true)
  close(out,socket.getWorldPosition(new T.Vector3()))
  assert.equal(source.scene.getObjectByName('DummyEnginesVisibility').scale.x,0)
  parent.visible=false
  assert.equal(view.lightAnchor(anchor,out),false)
  parent.visible=true
  assert.equal(view.lightAnchor([99999],out),false)
  assert.equal(view.lightAnchor([],out),false)
  view.dispose()
  assert.equal(view.lightAnchor(anchor,out),false)
})

test('a paired centroid follows its clone and ignores a folded engine',async t=>{
  const {view,source}=await actor(t,'viking_fighter')
  const anchor=BODY_LIGHTS.sc2_viking_fighter.anchor, out=new T.Vector3()
  const nodes=anchor.map(i=>view.root.getObjectByName(source.parser.json.nodes[i].name))
  for(const node of nodes)node.scale.setScalar(1)
  assert.equal(view.lightAnchor(anchor,out),true)
  close(out,nodes[0].getWorldPosition(new T.Vector3()).lerp(nodes[1].getWorldPosition(new T.Vector3()),.5))
  nodes[1].scale.setScalar(0)
  view.root.position.x+=86
  assert.equal(view.lightAnchor(anchor,out),true)
  close(out,nodes[0].getWorldPosition(new T.Vector3()))
})

test('a compound gateway morph keeps its crystal attached to the current pose',async t=>{
  const {view}=await actor(t,'gateway')
  const out=new T.Vector3()
  assert.equal(view.lightAnchor(BODY_LIGHTS.sc2_gateway.anchor,out),true)
  const before=out.clone()
  assert.ok(view.retargetMorph('warpgate','sc2_warpgate'))
  view.root.position.z+=29
  assert.ok(view.lightAnchor(BODY_LIGHTS.sc2_warpgate.anchor,out))
  close(out,before.add(new T.Vector3(0,0,29)))
})

test('Viking transition ports resolve on the morph rig, not a parked end pose',async t=>{
  const key='viking_morph'
  const {view,source}=await actor(t,key,{
    id:1,kind:'sc2_viking_assault',morphTarget:'sc2_viking_fighter',morphProgress:.65,hp:90,build:1,
  })
  const {anchor}=MORPH_LIGHTS['sc2:'+key],actual=new T.Vector3()
  const expected=new T.Vector3()
  for(const index of anchor){
    const name=T.PropertyBinding.sanitizeNodeName(source.parser.json.nodes[index].name)
    const socket=view.root.getObjectByName(name)
    assert.ok(socket,name)
    expected.add(socket.getWorldPosition(new T.Vector3()))
  }
  assert.ok(view.lightAnchor(anchor,actual))
  close(actual,expected.divideScalar(anchor.length))
})

test('unindexed multi-material surfaces use group-local triangles and morph targets',t=>{
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0, 0,0,1, 0,1,0,
    6,0,0, 6,6,0, 6,0,6,
  ],3))
  geometry.addGroup(0,3,0)
  geometry.addGroup(3,3,1)
  geometry.morphTargetsRelative=true
  geometry.morphAttributes.position=[new T.Float32BufferAttribute([
    0,0,0, 0,0,0, 0,0,0,
    0,0,0, 0,0,0, 3,0,0,
  ],3)]
  const materials=[new T.MeshBasicMaterial(),new T.MeshBasicMaterial()]
  t.after(()=>{geometry.dispose();for(const m of materials)m.dispose()})
  const scene=new T.Group(),mesh=new T.Mesh(geometry,materials)
  scene.add(mesh)
  const parser={associations:new Map([[mesh,{nodes:3,meshes:1}]])}
  const clone=scene.clone(),output=new T.Vector3()
  const sockets=new LightSockets({scene,parser},clone,()=>{})
  const target={kind:'triangle',node:3,mesh:1,primitive:1,triangle:0,corner:2}
  clone.position.set(2,4,6)
  clone.children[0].morphTargetInfluences[0]=.5
  assert.ok(sockets.surface(target,output))
  close(output,new T.Vector3(9,5,10))
  assert.equal(sockets.surface({...target,primitive:0,triangle:1},output),false)
  materials[1].visible=false
  assert.equal(sockets.surface(target,output),false)
})

for(const [kind,light] of Object.entries(BODY_LIGHTS)){
  const anchor=light.anchor
  if(anchor?.kind!=='triangle')continue
  test(kind+' luminous triangle follows skinned geometry, including indexed primitive splits',async t=>{
    const {view,source}=await actor(t,light.tag.slice(4))
    const out=new T.Vector3()
    let part
    source.scene.traverse(node=>{
      const mapping=source.parser.associations.get(node)
      if(node.isMesh&&mapping?.meshes===anchor.mesh&&mapping?.primitives===anchor.primitive){
        part=view.root.getObjectByName(node.name)
      }
    })
    assert.ok(part?.isMesh)
    assert.ok(view.lightSurface(anchor,out))
    const previous=out.clone()
    const index=part.geometry.index
    const vertex=i=>index?index.getX(anchor.triangle*3+i):anchor.triangle*3+i
    if(part.isSkinnedMesh){
      const slot=part.geometry.attributes.skinIndex.getX(vertex(anchor.corner))
      part.skeleton.bones[slot].position.z+=.06
    }
    view.root.position.x+=123
    view.root.rotation.y+=.5
    assert.ok(view.lightSurface(anchor,out))
    assert.notDeepEqual(out,previous)
    view.root.updateMatrixWorld(true)
    const expected=new T.Vector3()
    for(let i=0;i<3;i++){
      const p=part.getVertexPosition(vertex(i),new T.Vector3()).applyMatrix4(part.matrixWorld)
      expected.addScaledVector(p,i===anchor.corner?2/3:1/6)
    }
    close(out,expected)
    part.visible=false
    assert.equal(view.lightSurface(anchor,out),false)
    part.visible=true
    for(const invalid of [{mesh:99},{primitive:9999},{triangle:1e12},{corner:3},{node:9999}]){
      assert.equal(view.lightSurface({...anchor,...invalid},out),false)
    }
    view.hardDispose()
    assert.equal(view.lightSurface(anchor,out),false)
  })
}
