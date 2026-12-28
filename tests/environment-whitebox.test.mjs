import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {stormRegion} from '../src/domain/shared.ts'
import {Range} from '../src/presentation/stage/range.mjs'
import {withTerrainImages} from './terrain-images.mjs'

const {Environment}=await withTerrainImages(()=>import('../src/presentation/stage/environment/index.mjs'))

function fixture(t){
  const previous=globalThis.document
  globalThis.document={createElement:()=>({getContext(){return {canvas:this,fillText(){}}}})}
  const range=new Range(new T.Scene())
  range.root.visible=false
  t.after(()=>{
    range.dispose()
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  })
  return range
}

// Reference the original three.js plane, normals and palette independently
// so a fast survey cannot silently change ramps, borders or the waterline.
function reference(region){
  const {width,height}=region.size
  const w=width+512,h=height+512
  const plane=new T.PlaneGeometry(w,h,w/16,h/16)
  const p=plane.attributes.position,colors=new Float32Array(p.count*3)
  const low=new T.Color(0xb8c3c2),high=new T.Color(0xe1e4e6),ramp=new T.Color(0xe3bd76),blocked=new T.Color(0x697987)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)+width/2,z=height/2-p.getY(i)
    const v=region.fieldAt(T.MathUtils.clamp(x,0,width),T.MathUtils.clamp(z,0,height))
    p.setZ(i,v.bed)
    const inside=x>=0&&x<=width&&z>=0&&z<=height
    const shade=!inside?(!v.walk?blocked:v.bed>44?high:low):!v.walk?blocked:v.ramp?ramp:v.bed>44?high:low
    shade.toArray(colors,3*i)
  }
  plane.setAttribute('color',new T.BufferAttribute(colors,3))
  plane.computeVertexNormals()
  return plane
}

test('live Storm whitebox builds offstage in slices and preserves every survey attribute',async t=>{
  const range=fixture(t),region=stormRegion('storm')
  let frames=0,rows=0,uploads=0,compiled=0
  const prep={
    shouldYield:()=>++rows%64===0,
    yieldFrame:async()=>{
      frames++
      assert.equal(range.root.visible,false)
      assert.equal(range.storm,undefined)
    },
    uploadTexture(texture){assert.ok(texture.isCanvasTexture);uploads++},
    async compile(group){
      assert.equal(group.parent,null)
      assert.equal(uploads,1)
      assert.ok(group.getObjectByName('whitebox.plinth'))
      compiled++
    },
  }
  assert.equal(await range.prepareSurvey(region,prep,()=>true),true)
  assert.ok(frames>10)
  assert.equal(range.root.visible,false)
  const survey=range.storm
  range.root.visible=true
  range.setMap('storm')
  const [bed,water]=survey.children
  assert.equal(water.position.y,region.fieldAt(0,0).water)
  assert.equal(water.material,bed.material)
  assert.ok(bed.castShadow&&bed.receiveShadow&&water.receiveShadow)
  const expected=reference(region)
  assert.deepEqual(bed.geometry.index.array,expected.index.array)
  for(const [name,attr] of Object.entries(expected.attributes))
    assert.deepEqual(bed.geometry.attributes[name].array,attr.array,name)
  expected.dispose()
  range.root.visible=false
  assert.equal(await range.prepareSurvey(region,prep,()=>true),true)
  assert.equal(range.storm,survey)
  assert.equal(compiled,1)
})

test('abandoned or rejected survey releases detached GPU resources without replacing the last map',async t=>{
  const range=fixture(t)
  range.root.visible=true
  range.setMap('ashes')
  range.root.visible=false
  const old=range.storm
  const region={...stormRegion('storm'),size:{width:256,height:192}}
  for(const reason of ['superseded','compile failure']){
    let active=true,disposed=0
    const job=range.prepareSurvey(region,{
      shouldYield:()=>false,yieldFrame:async()=>{},uploadTexture(){},
      async compile(root){
        const bed=root.children[0]
        for(const resource of [bed.geometry,bed.material,bed.material.map]){
          resource.addEventListener('dispose',()=>disposed++)
        }
        if(reason==='compile failure')throw Error(reason)
        active=false
      },
    },()=>active)
    if(reason==='compile failure')await assert.rejects(job,/compile failure/)
    else assert.equal(await job,false)
    assert.equal(disposed,3)
    assert.equal(range.storm,old)
    assert.equal(old.parent,range.root)
    assert.equal(range.root.visible,false)
  }
})

test('Storm keeps the same light slots dark on whitebox, excludes them on flat maps and releases them on exit',async t=>{
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const scene=new T.Scene(),root=new T.Group()
  scene.add(root)
  const env=new Environment(root,{scene,map:'storm'})
  t.after(()=>env.dispose())
  await env.sharedCoastalMaps.ready
  function lights(){
    const result=[]
    scene.traverseVisible(n=>{if(n.isPointLight)result.push(n)})
    return result
  }
  const slots=Object.values(env.storm.siteLights)
  assert.equal(slots.length,3)
  for(let i=0;i<3;i++){
    env.configure({scene:'terrain'})
    for(const lamp of slots)lamp.intensity=42
    env.select()
    assert.ok(slots.every(lamp=>lights().includes(lamp)&&lamp.intensity===42))
    env.configure({scene:'whitebox'})
    assert.equal(root.visible,false)
    assert.equal(lights().length,3)
    assert.ok(slots.every(lamp=>lights().includes(lamp)&&lamp.intensity===0))
  }
  env.setMap('training')
  env.configure({scene:'terrain'})
  assert.equal(lights().length,0)
  env.setMap('storm')
  assert.ok(slots.every(lamp=>lights().includes(lamp)&&lamp.intensity===0))
  env.setMap('ashes')
  assert.ok(slots.every(lamp=>lamp.parent===null))
  assert.equal(lights().length,0)
  env.setMap('storm')
  assert.equal(lights().length,3)
  env.dispose()
  assert.equal(lights().length,0)
})
