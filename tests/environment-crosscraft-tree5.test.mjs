import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import test from 'node:test'
import * as T from 'three'
import {treePack} from '../src/presentation/stage/wc3-tree-pack.mjs'
import {
  indexTreePlacements,loadTreeKit,treeGeometry,treePlacement,treePickScore,
} from '../src/presentation/stage/wc3-harvest-trees.mjs'

// The classic fallback is a binary import. These tests exercise the HD path.
const hooks=registerHooks({
  load(url,context,next) {
    if (url.endsWith('/dood_tree.glb')) return {format:'module',shortCircuit:true,source:'export default new Uint8Array()'}
    return next(url,context)
  },
})
const {HarvestForest}=await import('../src/presentation/stage/harvest-forest.mjs')
hooks.deregister()

const encode=array=>Buffer.from(array.buffer).toString('base64')
function encoded(shape=1) {
  // Small geometry fixture. Shared origin, buried trunk, foliage above it.
  return {
    position:encode(new Float32Array([0,-20,0, 5,36,0, -5,36,0, -29*shape,34,-28, 28*shape,34,28, 0,138,0])),
    normal:encode(new Float32Array(18).fill(.6)), uv:encode(new Float32Array(12)),
    index:encode(new Uint16Array([0,1,2,3,4,5])),crownStart:3,
  }
}
const tree=(id,x,y)=>({id,kind:'sc2_mineral',hp:100,x,y,resource:{appearance:'tree',radius:12}})
function seasonalPack() {
  const view=diffuse=>({diffuse,normal:0,orm:1})
  const season=diffuse=>({normal:view(diffuse),blight:view(2)})
  return {version:2,variants:[encoded(),encoded(.9)],textures:['normal','orm','blight','summer','fall','snow'],
    skins:{LTlt:season(3),FTtw:season(4),WTst:season(5)}}
}
const camera={
  scale:1,bounds:()=>({x:0,y:0,w:960,h:630}),
  project:(x,y,h)=>({x,y:y*Math.sin(.7)-h*Math.cos(.7)}),
}

test('a single shared tree origin retains the trunk underground and the crown at the authored height',()=>{
  const {geo,middle,half}=treeGeometry(encoded())
  assert.equal(geo.boundingBox.min.y,-20)
  assert.equal(geo.boundingBox.max.y,138)
  assert.equal(middle.y,86)
  assert.equal(half.y,52)
  assert.equal(geo.index.count,6)
  geo.dispose()
})

test('DOO transforms bind by coordinate despite actor ID and array order changes',()=>{
  const variants=Array.from({length:10},()=>({middle:new T.Vector3(0,88,0),half:new T.Vector3(29,50,25)}))
  const record={x:360,y:480,variant:7,angle:Math.PI*1.5,scaleX:.85,scaleY:.9,scaleZ:1.13}
  const index=indexTreePlacements([{x:1,y:2,variant:0},record])
  const pose=treePlacement(tree(9,360,480),index,variants)
  assert.deepEqual([pose.variant,pose.sx,pose.sy,pose.sz],[7,.9,1.13,.85])
  assert.ok(Math.abs(Math.sin(pose.yaw))<1e-8)
  assert.deepEqual(treePlacement(tree(450,360,480),index,variants),pose)
  const fallback=treePlacement(tree(8,81,232),index,variants)
  assert.deepEqual(treePlacement(tree(20,81,232),index,variants),fallback)
  assert.ok(fallback.variant>=0 && fallback.variant<10)
  assert.ok(fallback.sy>=.8 && fallback.sy<=1.2)
})

test('an exact root wins over aligned overlapping trunks and its actual crown is selectable',()=>{
  const a=tree(1,330,240), b=tree(2,330,288)
  const profile={height:88,width:30,radius:40,offsetX:1,offsetZ:0}
  const p=camera.project(a.x,a.y,1)
  assert.ok(treePickScore(p,camera,a,profile)<treePickScore(p,camera,b,profile))
  assert.ok(treePickScore(camera.project(331,240,88),camera,a,profile)<1)
  assert.ok(treePickScore(camera.project(400,240,88),camera,a,profile)>1)
})

test('harvesting, withering, recovery and reset do not leave duplicate or pickable ghost trees',async t=>{
  // Avoid browser image decoding. Actual DDS transit is checked separately on the maps.
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  Object.assign(treePack,seasonalPack())
  const scene=new T.Scene()
  const forest=new HarvestForest(scene,()=>18)
  t.after(()=>{
    forest.dispose()
    for(const key of Object.keys(treePack)) delete treePack[key]
  })
  const a=tree(9,301,260), b=tree(30,301,308), c=tree(41,800,500)
  const placements=[a,b,c].map(e=>({kindId:'LTlt',x:e.x,y:e.y,variant:e===c?1:0,scale:1}))
  const count=()=>scene.children.reduce((total,batch)=>total+batch.count,0)
  forest.sync([b,a,c],undefined,placements)
  await forest.loading
  assert.equal(count(),3)
  assert.equal(forest.pick(camera.project(a.x,a.y,1),camera).id,a.id)
  const first=scene.children[0],matrix=new T.Matrix4()
  first.getMatrixAt(0,matrix)
  assert.equal(matrix.elements[13],18)
  forest.sync([b,a,c],undefined,placements)
  assert.equal(scene.children[0],first)
  assert.equal(forest.revision,1)
  forest.sync([b,{...a,hp:0},c],{hasBlightAt:(_,y)=>y===308},placements)
  assert.equal(count(),2)
  assert.equal(forest.at(a.id),undefined)
  assert.ok(scene.children.some(m=>m.name.includes('.blight.')))
  forest.sync([b,c],undefined,placements)
  assert.equal(count(),2)
  assert.ok(scene.children.every(m=>m.name.includes('LTlt.') && m.name.includes('.normal.')))
  forest.reset()
  assert.equal(count(),0)
  assert.equal(forest.pick(camera.project(b.x,b.y,1),camera),undefined)
})

test('Lordaeron variants share geometry while each tree uses its own seasonal surface',async t=>{
  const requested=[]
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async url=>{
    requested.push(url)
    const map=new T.Texture()
    map.name=url
    return map
  })
  const kit=await loadTreeKit(seasonalPack(),new Set(['LTlt','FTtw','ATtr']))
  t.after(()=>kit.dispose())
  const summer=kit.profiles.get('LTlt'), fall=kit.profiles.get('FTtw')
  assert.equal(summer.normal[0][0].geometry,fall.normal[0][0].geometry)
  assert.equal(summer.normal[0][0].material.map.name,'summer')
  assert.equal(fall.normal[0][0].material.map.name,'fall')
  assert.equal(summer.blight[1][0].material,fall.blight[1][0].material)
  assert.deepEqual(requested.sort(),['blight','fall','normal','orm','summer'])
  assert.ok(!kit.profiles.has('ATtr'))
})

test('mixed LTlt and FTtw keep their assigned variants across clearing, blight and map changes',async t=>{
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  Object.assign(treePack,seasonalPack())
  const scene=new T.Scene(), forest=new HarvestForest(scene,()=>0)
  t.after(()=>{
    forest.dispose()
    for (const key of Object.keys(treePack)) delete treePack[key]
  })
  const a=tree(1,400,350),b=tree(2,450,350)
  const placements=[{...b,kindId:'FTtw',variant:1},{...a,kindId:'LTlt',variant:1}]
  forest.sync([a,b],null,placements)
  await forest.loading
  assert.equal(scene.children.length,2)
  assert.ok(scene.children.some(n=>n.name.includes('FTtw.1.normal.')))
  assert.ok(scene.children.some(n=>n.name.includes('LTlt.1.normal.')))
  forest.sync([b],{hasBlightAt:()=>true},placements)
  assert.equal(scene.children.length,1)
  assert.ok(scene.children[0].name.includes('FTtw.1.blight.'))
  forest.reset()
  forest.sync([b],null,[{...b,kindId:'WTst',variant:0}])
  await forest.loading
  assert.equal(scene.children.length,1)
  assert.ok(scene.children[0].name.includes('WTst.0.normal.'))
})

function familyPack() {
  const old=seasonalPack()
  const profile=(family,minScale=.8,maxScale=1.2)=>({family,minScale,maxScale,yaw:Math.PI*1.5})
  // Test equal variant numbers across unrelated mesh families. Use the
  // same materials to make sure texture sharing cannot swap the geometry.
  return {
    version:3,textures:old.textures,
    families:{
      lordaerontree:old.variants,ashentree:[encoded(1.3)],
      barrenstree:[encoded(.65)],ruinstree:[encoded(1.6)],
    },
    profiles:{
      LTlt:profile('lordaerontree'),FTtw:profile('lordaerontree'),
      ITtw:profile('ashentree',.8,1),BTtw:profile('barrenstree'),ZTtw:profile('ruinstree',.65,1.05),
    },
    skins:{...old.skins,ITtw:old.skins.WTst,BTtw:old.skins.FTtw,ZTtw:old.skins.LTlt},
  }
}

test('ice, desert and ruins variant zero each have distinct bounds and preserve the buried roots',async t=>{
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const kit=await loadTreeKit(familyPack(),new Set(['ITtw','BTtw','ZTtw','FTtw','LTlt']))
  t.after(()=>kit.dispose())
  const [ice,desert,ruins,fall,summer]=['ITtw','BTtw','ZTtw','FTtw','LTlt'].map(id=>kit.profiles.get(id))
  assert.equal(fall.variants,summer.variants)
  assert.ok(desert.variants[0].half.x < ice.variants[0].half.x)
  assert.ok(ice.variants[0].half.x < ruins.variants[0].half.x)
  for(const profile of [ice,desert,ruins]) {
    const model=profile.variants[0].geo
    assert.equal(model.boundingBox.min.y,-20)
    assert.equal(profile.normal[0][0].geometry,model)
    assert.equal(profile.blight[0][0].geometry,model)
    const pose=treePlacement(tree(1,23,75),new Map(),profile.variants,profile)
    assert.ok(pose.sy>=profile.minScale && pose.sy<=profile.maxScale)
  }
})

test('a mixed desert forest switches only the affected material and cuts one exact instance',async t=>{
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  Object.assign(treePack,familyPack())
  const scene=new T.Scene(),forest=new HarvestForest(scene,(x,y)=>x*.05+y*.01)
  t.after(()=>{
    forest.dispose()
    for(const key of Object.keys(treePack)) delete treePack[key]
  })
  const a=tree(11,125,150),b=tree(24,178,150)
  const placements=[{...a,kindId:'BTtw',variant:0,scale:1},{...b,kindId:'FTtw',variant:0,scale:1}]
  forest.sync([a,b],undefined,placements)
  await forest.loading
  const find=id=>scene.children.find(mesh=>mesh.name.startsWith('resource.tree.'+id))
  const fall=find('FTtw'),desert=find('BTtw')
  assert.notEqual(fall.geometry,desert.geometry)
  assert.equal(desert.castShadow,true)
  const matrix=new T.Matrix4()
  desert.getMatrixAt(0,matrix)
  assert.equal(matrix.elements[13],7.75)
  forest.sync([a,b],{hasBlightAt:x=>x===a.x},placements)
  assert.equal(find('FTtw'),fall)
  assert.equal(find('BTtw').geometry,desert.geometry)
  assert.notEqual(find('BTtw').material,desert.material)
  forest.sync([b],undefined,placements)
  assert.equal(scene.children.length,1)
  assert.equal(find('FTtw'),fall)
  assert.equal(forest.at(a.id),undefined)
})
