import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import test from 'node:test'
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture, LinearMipmapLinearFilter, RepeatWrapping} from 'three'
import {wrapShore,fitOutcrop} from '../src/presentation/stage/environment/rooted-cliff.mjs'

// Runtime image imports resolve to URLs. The detached meshes here do not
// decode those images or need a canvas.
const assets=registerHooks({
  load(url,context,next){
    if(/\.(png|jpg|webp)$/.test(url))return {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(url)}
    return next(url,context)
  }
})
const {MapThemes}=await import('../src/presentation/stage/environment/map-themes.mjs')
const {AtlasAssets}=await import('../src/presentation/stage/environment/atlas-assets.mjs')
assets.deregister()

function fixture(t){
  const root=new Group(),base=new Group(),rocks=new Group()
  const geo=new BoxGeometry(),make=()=>new Mesh(geo,new MeshStandardMaterial())
  const floor=make(),wall=make(),water=make(),landmark=make()
  root.add(base,rocks)
  base.add(floor,water)
  rocks.add(wall)
  const props={
    rock:wall.material,blocks:new Map([[0,{rocks,blades:[]}]]),factor:1,
    setSourceCover(){},setIndustrial(){},setBiome(style,material){this.biome={style,material}},
    clearPrepared(){this.invalidated=true},
  }
  const ground={root:base,soilMaterial:floor.material,rockMaterial:wall.material,river:{material:water.material}}
  const surface={root,props,ground,uniforms:{terrainWet:{value:0}}}
  const themes=new MapThemes({surface,map:'storm'})
  const textures={color:new Texture(),normal:new Texture(),mask:new Texture()}
  themes.atlas={textures,dispose(){for(const tex of Object.values(textures))tex.dispose()}}
  for(const name of ['glacier','badlands','original']){
    const layer=new Group()
    layer.visible=false
    layer.add(landmark.clone(),landmark.clone())
    root.add(layer)
    themes.layers.set(name,{root:layer,contact:{map:new Texture(),width:32,height:32}})
  }
  t.after(()=>{
    themes.dispose()
    geo.dispose()
    for(const mesh of [floor,water,wall,landmark])mesh.material.dispose()
  })
  return {themes,wall,water,floor,props,ground,landmark}
}

test('offscreen biome warmup retains the live floor and primes only one mesh per material layout',async t=>{
  const {themes,floor,water,wall,ground,landmark}=fixture(t)
  const layer=themes.layers.get('glacier')
  const uploads=new Set()
  let frames=0,compiled=0,holder
  const warm=()=>themes.warm('glacier',false,group=>{
    holder=group
    compiled++
    assert.equal(group.parent,null)
    assert.ok(group.children.every(mesh=>!mesh.frustumCulled))
    const materials=group.children.map(m=>m.material)
    assert.equal(materials.filter(m=>m===landmark.material).length,1)
    for(const mat of Object.values(themes.ground.atlas.applied))assert.ok(materials.includes(mat))
    assert.equal(layer.root.visible,false)
    assert.equal(floor.material,ground.soilMaterial)
    assert.equal(water.material,ground.river.material)
    assert.equal(wall.material,ground.rockMaterial)
  },tex=>uploads.add(tex),async()=>{frames++})
  await warm()
  assert.ok(frames>1)
  assert.equal(uploads.size,4)
  assert.equal(holder.children.length,0)
  assert.equal(layer.root.children.length,2)
  await warm()
  assert.equal(compiled,1)
  themes.set('glacier')
  assert.equal(water.material,themes.ground.atlas.applied.liquid)
  assert.equal(floor.material,themes.ground.atlas.applied.soil)
})

test('new sectors and existing rocks keep the active atlas through switches and base restoration',async t=>{
  const {themes,props,wall,floor,ground}=fixture(t)
  themes.set('badlands')
  const atlas=themes.ground.atlas
  assert.equal(wall.material,atlas.applied.rock)
  assert.equal(props.rock,wall.material)
  assert.equal(props.biome.style,'badlands')
  assert.equal(props.biome.material,wall.material)
  assert.equal(props.invalidated,true)
  const currentContact=atlas.uniforms.propContact.value
  await assert.rejects(themes.warm('glacier',false,async()=>{throw Error('cancelled')},()=>{},async()=>{}),/cancelled/)
  assert.equal(themes.active,themes.layers.get('badlands'))
  assert.equal(atlas.uniforms.propContact.value,currentContact)
  assert.equal(themes.layers.get('glacier').warmed,undefined)
  themes.set('glacier')
  assert.equal(props.rock,wall.material)
  assert.equal(props.biome.style,'glacier')
  themes.set('badlands',true)
  assert.equal(props.biome.style,null)
  assert.equal(props.rock,atlas.applied.rock)
  themes.set(null)
  assert.equal(props.rock,ground.rockMaterial)
  assert.equal(wall.material,props.rock)
  assert.equal(floor.material,ground.soilMaterial)
})

test('landmark survey yields to the stage budget and drops a superseded style before binding',async t=>{
  const {themes,ground,floor}=fixture(t)
  themes.atlas.prepare=async()=>{}
  let budgetReached=false
  const shouldYield=()=>{budgetReached=true;return true}
  const yieldFrame=async()=>{if(budgetReached)throw Error('superseded')}
  await assert.rejects(themes.prepare('jungle',null,null,yieldFrame,shouldYield),/superseded/)
  assert.equal(budgetReached,true)
  assert.equal(themes.layers.has('jungle'),false)
  assert.equal(themes.anchors,undefined)
  assert.equal(floor.material,ground.soilMaterial)
})

test('shore and outcrop slicing preserves every hand-fitted vertex and normal',async t=>{
  const material=new MeshStandardMaterial()
  t.after(()=>material.dispose())
  const left=new Group(),right=new Group()
  const a=new BoxGeometry(320,80,76,48,48,48),b=a.clone()
  t.after(()=>{a.dispose();b.dispose()})
  left.add(new Mesh(a,material))
  right.add(new Mesh(b,material))
  const anchor={x:1310,z:6780,h:18}
  const region={heightAt:(x,z)=>z<anchor.z+8*Math.sin(x/20)?100:15}
  for(const [fit,args] of [[wrapShore,[region,anchor]],[fitOutcrop,[]]]){
    let slices=0
    fit(left,...args)
    await fit(right,...args,async()=>{slices++},()=>true)
    assert.ok(slices>=2)
    for(const [key,attr] of Object.entries(a.attributes))assert.deepEqual(attr.array,b.attributes[key].array)
    assert.deepEqual(a.boundingBox,b.boundingBox)
    assert.deepEqual(a.boundingSphere,b.boundingSphere)
  }
})

test('atlas decodes embedded images directly and delegates sampler and colour setup to GLTFLoader',async t=>{
  const raw=readFileSync(new URL('../assets/environment/atlas/01/nature.glb',import.meta.url))
  const data=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)).toString())
  const before=globalThis.createImageBitmap,images=new Set(),released=new Set()
  globalThis.createImageBitmap=async(blob,options)=>{
    assert.ok(blob instanceof Blob&&blob.size>0)
    assert.match(blob.type,/^image\//)
    assert.equal(options.premultiplyAlpha,'none')
    assert.equal(options.colorSpaceConversion,'none')
    const image={width:4,height:4,close(){released.add(this)}}
    images.add(image)
    return image
  }
  t.after(()=>{
    if(before)globalThis.createImageBitmap=before
    else delete globalThis.createImageBitmap
  })
  const atlas=new AtlasAssets({loadBinary:async()=>new Uint8Array(raw)})
  const bank=await atlas.models('nature')
  assert.equal(images.size,data.images.length)
  assert.equal(await atlas.models('nature'),bank)
  const map=bank.getObjectByProperty('isMesh',true).material.map
  assert.ok(images.has(map.image))
  assert.equal(map.flipY,false)
  assert.equal(map.minFilter,LinearMipmapLinearFilter)
  assert.equal(map.wrapS,RepeatWrapping)
  assert.equal(map.colorSpace,'srgb')
  atlas.dispose()
  assert.deepEqual(released,images)
})
