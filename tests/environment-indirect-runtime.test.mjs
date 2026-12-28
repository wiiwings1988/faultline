import assert from 'node:assert/strict'
import test from 'node:test'
import {Color, DirectionalLight, PointLight} from 'three'
import {bakeIndirect} from '../src/presentation/stage/environment/indirect-bake.mjs'
import {LocalBounce} from '../src/presentation/stage/environment/indirect-local.mjs'
import {createIndirectUniforms, syncIndirectUniforms} from '../src/presentation/stage/environment/indirect-material.mjs'
import {withTerrainImages} from './terrain-images.mjs'

const [{IndirectLighting},{indirectSurvey},{surfaceIds}] = await withTerrainImages(()=>Promise.all([
  import('../src/presentation/stage/environment/indirect-lighting.mjs'),
  import('../src/presentation/stage/environment/indirect-survey.mjs'),
  import('../src/presentation/stage/environment/atlas-materials.mjs'),
]))

const bounds={x:128,y:128,w:512,h:360}
const camera={fit:false,bounds:()=>bounds}
const white=[1,1,1]
const dark=[0,0,0]

function field(rgb=white,step=8){
  const cols=768/step,rows=cols
  const heights=new Float32Array(cols*rows),albedo=new Uint8Array(3*cols*rows)
  const encoded=rgb.map(v=>Math.round(255*v))
  for(let i=0;i<cols*rows;i++)albedo.set(encoded,3*i)
  return {width:768,height:768,step,cols,rows,heights,albedo}
}

function point(x=384,z=384,power=1){
  const source=new PointLight(new Color(1,1,1),power,120,0)
  source.position.set(x,32,z)
  return source
}

// Sum the actual uploaded texels in a world-space strip, excluding the
// independent alpha channel (receiver height, not light energy).
function energy(grid,left=-Infinity,right=Infinity){
  const {data,width,height}=grid.local.image
  const total=[0,0,0]
  for(let i=0;i<width;i++){
    const x=grid.window.x+(i+.5)/(grid.window.z*width)
    if(x<left||x>=right)continue
    for(let j=0;j<height;j++){
      const k=4*(j*width+i)
      for(let c=0;c<3;c++)total[c]+=data[k+c]
    }
  }
  return total
}

test('dynamic return follows incident colour and linear surface albedo',()=>{
  const warm=new LocalBounce(field([.52,.25,0]),2)
  const source=point()
  warm.update(0,bounds,[source],[])
  const [red,green,blue]=energy(warm)
  assert.ok(red>1.9*green&&green>0)
  assert.equal(blue,0)
  source.color.setRGB(0,1,1)
  warm.update(1,bounds,[source],[])
  assert.deepEqual(energy(warm),[0,green,0])
  const black=new LocalBounce(field(dark),2)
  black.update(0,bounds,[source],[])
  assert.deepEqual(energy(black),dark)
  const submerged=field()
  submerged.heights.fill(-48)
  const water=new LocalBounce(submerged,2)
  water.update(0,bounds,[source],[])
  assert.deepEqual(energy(water),dark)
  for(const grid of [warm,black,water])grid.dispose()
})

test('moving, dimming and expiring lights leave no trails in the snapped window',()=>{
  const grid=new LocalBounce(field(),3)
  const source=point(216,384)
  grid.update(1,bounds,[source],[])
  const first=energy(grid)[0],version=grid.local.version
  assert.ok(first>0)
  assert.deepEqual(energy(grid,384),dark)
  grid.update(1,bounds,[source],[])
  assert.equal(grid.local.version,version)
  source.intensity=.25
  grid.update(1.1,bounds,[source],[])
  assert.ok(Math.abs(energy(grid)[0]/first-.25)<.02)
  source.position.x=552
  grid.update(1.2,bounds,[source],[])
  assert.deepEqual(energy(grid,0,384),dark)
  assert.ok(energy(grid,384)[0]>0)
  source.visible=false
  grid.update(1.3,bounds,[source,new DirectionalLight()],[])
  assert.deepEqual(energy(grid),dark)
  const clean=grid.local.version
  grid.update(1.4,bounds,[],[])
  assert.equal(grid.local.version,clean)
  source.visible=true
  grid.update(.1,bounds,[source],[])
  assert.ok(energy(grid)[0]>0,'a rewound clock must not wait for the old timestamp')
  grid.update(.1,{...bounds,x:1800},[source],[])
  assert.deepEqual(energy(grid),dark,'camera movement while paused must invalidate the window')
  grid.dispose()
})

test('live mineral and gas sources spill distinct colours and disappear with their public entities',()=>{
  const grid=new LocalBounce(field(),3)
  const mineral={kind:'sc2_mineral',x:216,y:384,hp:1500}
  const vent={kind:'sc2_geyser',x:552,y:384,hp:500}
  grid.update(0,bounds,[],[mineral,vent])
  const [r,g,b]=energy(grid,0,384),[vr,vg,vb]=energy(grid,384)
  assert.ok(b>g&&g>r&&r>0)
  assert.ok(vg>vb&&vg>vr&&vr>0)
  grid.update(1,bounds,[],[{...mineral,hp:0},{...vent,started:false}])
  assert.deepEqual(energy(grid),dark)
  grid.update(2,bounds,[],[{...mineral,kind:'ore'}])
  assert.ok(energy(grid)[2]>0)
  grid.update(3,bounds,[],[])
  assert.deepEqual(energy(grid),dark)
  grid.dispose()
})

// Isolate each leg of light -> patch -> receiver with a black wall and
// only one reflective side. The full-width wall reaches the light's height.
function acrossWall(height,reflectFarSide){
  const base=field(dark,4)
  for(let i=0;i<base.heights.length;i++){
    const x=(i%base.cols+.5)*base.step
    if(x>=344&&x<376)base.heights[i]=height
    if(reflectFarSide?x>=376:x<344)base.albedo.fill(255,3*i,3*i+3)
  }
  const grid=new LocalBounce(base,4)
  grid.update(0,bounds,[point(320,384)],[])
  const total=energy(grid,385)
  grid.dispose()
  return total
}

test('a ledge between the lamp and the reflecting patch blocks incoming flux',()=>{
  assert.ok(acrossWall(0,true)[0]>0)
  assert.deepEqual(acrossWall(32,true),dark)
})

test('a ledge between the patch and the receiver blocks outgoing flux',()=>{
  assert.ok(acrossWall(0,false)[0]>0)
  assert.deepEqual(acrossWall(32,false),dark)
})

test('the original survey uses authored brushes, fitted relief and only active occluders',()=>{
  const layout={width:2,height:1,slots:Uint8Array.of(surfaceIds.indexOf('G01-01'),surfaceIds.indexOf('G18-01'))}
  const item={x:84,z:32,k:1,height:42,id:'D14-01'}
  const layer={layout,relief:{heightAt:(x,z)=>x+z},decor:{items:[
    item,{...item,x:95,plant:true,id:'D02-01'},{...item,bridge:true},{...item,wall:true},
  ]}}
  const env={map:'storm',storm:{ground:{region:{heightAt:()=>-28}}},
    themes:{style:'jungle',active:layer,atlas:{has:()=>true,extent:()=>({size:{x:42,z:34}})}}}
  const on=indirectSurvey(env,16,true),off=indirectSurvey(env,16,false)
  assert.equal(on.heightAt(16,32),48)
  assert.notDeepEqual(on.surfaceAt(16,32),on.surfaceAt(80,32))
  assert.equal(on.obstacles.length,2)
  assert.equal(off.obstacles.length,1)
  assert.deepEqual(off.obstacles[0],on.obstacles[0])
  const [r,g,b]=on.obstacles[1].color
  assert.ok(g>r&&g>b)
})

const scene=(q=1,map='training')=>({map,qualityProfile:{indirectQuality:q}})
const schedule=queue=>()=>({
  shouldYield:()=>false,
  yieldFrame:()=>new Promise(resolve=>queue.push(resolve)),
})

test('the static atlas contains both complete transport fields and clamps UVs inside each half',async t=>{
  const runtime=new IndirectLighting(undefined,()=>{})
  const uniforms=createIndirectUniforms()
  t.after(()=>{runtime.clear();uniforms.dispose()})
  const environment=scene(1,'coastal')
  runtime.request(environment,true)
  await runtime.pending
  const field=runtime.update(0,camera,[],[],{})
  const expected=await bakeIndirect(indirectSurvey(environment,field.step,true))
  const {cols,rows,data,upward}=expected
  const image=field.baked.image
  assert.equal(image.width,cols)
  assert.equal(image.height,rows*2)
  assert.equal(image.data.length,8*cols*rows)
  assert.deepEqual(image.data.subarray(0,data.length),data)
  assert.deepEqual(image.data.subarray(data.length),upward)
  assert.deepEqual(field.grid.field.heights,expected.heights)
  assert.deepEqual(field.grid.field.albedo,expected.albedo)
  syncIndirectUniforms(uniforms,field)
  assert.deepEqual(uniforms.edge.value.toArray(),[.5/cols,.5/rows])
})

test('weather and local updates never rebake static transport; low quality and overview gate dynamic output',async t=>{
  const runtime=new IndirectLighting(undefined,()=>{})
  const uniforms=createIndirectUniforms()
  t.after(()=>{runtime.clear();uniforms.dispose()})
  runtime.request(scene(2),true)
  assert.equal(runtime.update(0,camera,[point()],[],{}),null)
  await runtime.pending
  const active=runtime.update(0,camera,[point()],[],{})
  assert.equal(active.dynamic,1)
  assert.ok(energy(active.grid)[0]>0)
  const initial=active.illumination.clone(),saved=active.baked.image.data.slice()
  const rain=runtime.update(.2,camera,[],[],{weatherBlend:{rain:1}})
  assert.equal(rain.baked,active.baked)
  assert.deepEqual(rain.baked.image.data,saved)
  assert.ok(rain.illumination.x<initial.x)
  assert.deepEqual(energy(rain.grid),dark)
  syncIndirectUniforms(uniforms,rain)
  assert.equal(uniforms.local.value,rain.local)
  assert.equal(uniforms.baked.value,rain.baked)
  const overview=runtime.update(.3,{...camera,fit:true},[point()],[],{})
  assert.equal(overview,null)
  syncIndirectUniforms(uniforms,overview)
  assert.equal(uniforms.enabled.value,0)
  assert.equal(uniforms.local.value,uniforms.empty)
  runtime.request(scene(0),true)
  await runtime.pending
  const low=runtime.update(.4,camera,[point()],[{kind:'ore',x:384,y:384,hp:100}],{})
  assert.equal(low.dynamic,0)
  assert.deepEqual(energy(low.grid),dark)
  assert.ok(low.baked.image.width<active.baked.image.width)
  syncIndirectUniforms(uniforms,low)
  assert.equal(uniforms.dynamic.value,0)
  assert.equal(uniforms.baked.value,low.baked)
  assert.equal(uniforms.local.value,low.local)
})

test('stale preparation cannot overwrite a newer field, including across equal-size map resets',async t=>{
  const frames=[]
  let redraws=0
  const runtime=new IndirectLighting(schedule(frames),()=>{redraws++})
  t.after(()=>runtime.clear())
  runtime.request(scene(1),true)
  const old=runtime.pending
  runtime.request(scene(2),true)
  const recent=runtime.pending
  frames.pop()()
  await recent
  const latest=runtime.current
  assert.equal(latest.q,2)
  frames.pop()()
  await old
  assert.equal(runtime.current,latest)
  assert.equal(redraws,1)
  assert.equal(runtime.stats().cache,1)
  runtime.request(scene(1),true)
  const cancelled=runtime.pending
  runtime.clear() // Environment.setMap invalidates even when dimensions match.
  runtime.request(scene(2,'coastal'),true)
  assert.equal(runtime.update(1,camera,[],[],{}),null)
  frames.shift()()
  await cancelled
  assert.equal(runtime.current,null)
  frames.shift()()
  await runtime.pending
  const replacement=runtime.update(1,camera,[],[],{})
  assert.equal(replacement.baked.image.width,latest.baked.image.width)
  assert.equal(replacement.baked.image.height,latest.baked.image.height)
  assert.notEqual(replacement.baked,latest.baked)
  assert.notEqual(replacement.local,latest.local)
  assert.notDeepEqual(replacement.grid.field.heights,latest.grid.field.heights)
  assert.equal(redraws,2)
})

test('two-field cache reuses a complete pair and releases both textures on eviction or clear',async()=>{
  const runtime=new IndirectLighting(undefined,()=>{})
  const load=async (q,plants)=>{
    runtime.request(scene(q),plants)
    await runtime.pending
    return runtime.current
  }
  const first=await load(1,true),second=await load(2,true)
  const disposed=[]
  for(const f of [first,second])for(const texture of [f.baked,f.local]){
    texture.addEventListener('dispose',()=>disposed.push(texture))
  }
  assert.equal(await load(1,true),first)
  runtime.request(scene(1),false)
  assert.equal(runtime.update(0,camera,[],[],{}),null)
  await runtime.pending
  assert.equal(runtime.stats().cache,2)
  assert.equal(disposed.length,2)
  assert.ok(disposed.includes(second.baked)&&disposed.includes(second.local))
  runtime.clear()
  runtime.clear()
  assert.equal(runtime.stats().cache,0)
  assert.equal(runtime.stats().ready,false)
  assert.equal(disposed.length,4)
  assert.ok(disposed.includes(first.baked)&&disposed.includes(first.local))
})

test('stationary resources do not re-upload a constant irradiance grid',()=>{
  const grid=new LocalBounce(field(white),3)
  const mineral={kind:'sc2_mineral',x:300,y:305,hp:600}
  grid.update(0,bounds,[],[mineral])
  assert.equal(grid.uploads,1)
  assert.ok(energy(grid)[2]>0)
  grid.update(1,bounds,[],[mineral])
  assert.equal(grid.uploads,1)
  grid.update(2,bounds,[],[])
  assert.equal(grid.uploads,2)
  assert.deepEqual(energy(grid),dark)
  grid.dispose()
})

test('whitebox interrupts an unfinished survey without losing completed lighting',async t=>{
  const frames=[],runtime=new IndirectLighting(schedule(frames),()=>{})
  t.after(()=>runtime.clear())
  runtime.request(scene(1),true)
  frames.shift()()
  await runtime.pending
  const first=runtime.current
  runtime.request(scene(3),true)
  const pending=runtime.pending
  runtime.suspend()
  frames.shift()()
  await pending
  assert.equal(runtime.current,null)
  assert.equal(runtime.cache.size,1)
  runtime.request(scene(1),true)
  assert.equal(runtime.current,first)
  assert.equal(runtime.ready,true)
})

test('a paused weather change can extinguish indirect light without advancing the simulation',async t=>{
  const runtime=new IndirectLighting(undefined,()=>{})
  t.after(()=>runtime.clear())
  runtime.request(scene(2),true)
  await runtime.pending
  const lit=runtime.update(1,camera,[point()],[],{})
  assert.ok(energy(lit.grid)[0]>0)
  runtime.invalidateLocal()
  const off=runtime.update(1,camera,[],[],{})
  assert.equal(off,lit)
  assert.deepEqual(energy(off.grid),dark)
})
