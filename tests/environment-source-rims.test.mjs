import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Group} from 'three'
import {SourceRims} from '../src/presentation/stage/environment/source-rims.mjs'

const bounds={x:0,y:0,w:860,h:264}
function survey(width=16,era=4){
  const layout={width,height:8,era,elevation:new Uint8Array(width*128),walk:new Uint8Array(width*128),anchors:[]}
  const region={heightAt:(x,z)=>z<96?-36:z<272?72:0,fieldAt:()=>({water:-36})}
  return {layout,region,root:new Group()}
}
test('cut banks are stable across sector boundaries, overview, eviction and return',()=>{
  const {layout,region,root}=survey(256)
  const before=structuredClone(layout)
  const rims=new SourceRims(root,layout,region)
  rims.update(bounds,1)
  const meshes=[...root.children]
  assert.equal(meshes.length,2)
  const {geometry:g,material}=meshes[0]
  assert.equal(material,meshes[1].material)
  assert.ok(meshes.every(m=>m.castShadow&&m.receiveShadow))
  assert.ok(g.index.count>1000&&g.index.count>g.attributes.position.count*3)
  for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
  const y=Array.from({length:g.attributes.position.count},(_,i)=>g.attributes.position.getY(i))
  assert.ok(Math.min(...y)<-36&&Math.max(...y)>72)
  rims.update(bounds,.25)
  assert.ok(meshes.every(m=>!m.visible))
  rims.update(bounds,1)
  assert.equal(root.children[0],meshes[0])
  let releases=0,materials=0
  g.addEventListener('dispose',()=>releases++)
  material.addEventListener('dispose',()=>materials++)
  for(let x=512;x<15500;x+=512)rims.update({...bounds,x},1)
  assert.ok(rims.cache.size<=24)
  assert.equal(releases,1)
  assert.equal(materials,0)
  rims.update(bounds,1)
  const fresh=rims.cache.get('0,0').geometry
  assert.notEqual(fresh,g)
  for(const name of ['position','normal','color'])assert.deepEqual(fresh.attributes[name].array,g.attributes[name].array)
  assert.deepEqual(fresh.index.array,g.index.array)
  rims.dispose()
  assert.equal(materials,1)
  assert.equal(root.children.length,0)
  assert.deepEqual(layout,before)
})

test('ramps, bridge footprints, flat ground and artificial interiors retain their original surfaces',()=>{
  for(const kind of ['ramp','bridge','flat',1,2]){
    const {layout,region,root}=survey(8,typeof kind==='number'?kind:4)
    if(kind==='ramp')layout.walk.fill(1)
    if(kind==='bridge')layout.anchors.push({id:'D23-02',x:256,z:256,w:8,h:8})
    if(kind==='flat')region.heightAt=()=>3
    const rims=new SourceRims(root,layout,region)
    rims.update(bounds,1)
    assert.equal(root.children.length,0)
    rims.dispose()
  }
})

test('detached preparation resumes if cancelled and only guards the actual recessed wall frame',async()=>{
  const {layout,region,root}=survey()
  const a={id:'D25-02',x:256,z:256,w:4,h:4}
  layout.anchors.push(a)
  const rims=new SourceRims(root,layout,region,null,[{...a,yaw:0,wall:{width:52,v:8,mount:{u:0}}}])
  assert.equal(rims.guards[16*64+16],1)
  assert.equal(rims.guards[16*64+10],0)
  await assert.rejects(rims.prepare(bounds,async()=>{throw Error('changed')},()=>true),/changed/)
  assert.equal(root.children.length,1)
  let n=0
  await rims.prepare(bounds,async()=>n++,()=>true)
  assert.ok(n>=1)
  assert.equal(root.children.length,2)
  rims.reset()
  assert.equal(rims.cache.size,0)
  assert.equal(root.children.length,0)
  rims.dispose()
})

test('contact darkens the low bank, respects ramps and water, and preserves prop and plant channels',async t=>{
  const {layout,region,root}=survey()
  const width=256,height=128,pitch=4
  layout.water=new Uint8Array(layout.walk.length)
  // Three adjacent sections of the same scarp: dirt, a ramp and water.
  region.fieldAt=x=>({water:-36,ramp:x>=320&&x<448})
  for(let j=17;j<32;j++)layout.water.fill(1,j*64+32,j*64+40)
  const rims=new SourceRims(root,layout,region)
  t.after(()=>rims.dispose())
  const data=new Uint8Array(width*height*2)
  const at=(x,z)=>2*(Math.floor(z/pitch)*width+Math.floor(x/pitch))
  const foot=at(192,280)
  data[foot+1]=101
  data[at(228,280)]=237
  let yields=0
  await rims.shadeFeet(data,width,height,pitch,async()=>{yields++},()=>true)
  assert.ok(yields>0)
  assert.ok(data[foot]>data[at(192,304)]&&data[at(192,304)]>0)
  assert.equal(data[at(192,248)],0)
  assert.equal(data[at(192,349)],0)
  assert.equal(data[at(352,280)],0)
  assert.equal(data[at(568,280)],0)
  assert.equal(data[at(192,64)],0)
  assert.equal(data[at(228,280)],237)
  assert.equal(data[foot+1],101)
  const repeated=new Uint8Array(width*height*2)
  repeated[foot+1]=101
  repeated[at(228,280)]=237
  await rims.shadeFeet(repeated,width,height,pitch)
  assert.deepEqual(repeated,data)
})

test('a wide stair brush guards the rotated lane and ramps without hiding a neighbouring vertical scarp',()=>{
  const {root,layout,region}=survey()
  const step={id:'D24-02',x:264,z:264,w:6,h:6}
  layout.anchors.push(step)
  region.fieldAt=(x,z)=>({water:-36,ramp:x===360&&z===344})
  const pass={...step,crossing:region,yaw:Math.PI/2,u:16,v:-48,width:76,length:186}
  const rims=new SourceRims(root,layout,region,null,[pass])
  const guard=(x,z)=>rims.guards[Math.floor(z/16)*64+Math.floor(x/16)]
  assert.equal(guard(216,248),1)
  assert.equal(guard(328,248),1)
  assert.equal(guard(216,312),1)
  assert.equal(guard(360,344),1)
  assert.equal(guard(424,264),0)
  assert.equal(guard(216,392),0)
  rims.dispose()
})
