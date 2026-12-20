import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {readSoles} from '../src/presentation/stage/foot-contacts.mjs'
import {SnowField} from '../src/presentation/stage/environment/terrain/snow-state.ts'
import scv from '../src/units/scv.spec.json' with {type:'json'}

// Reproduce the named, metre-scaled hull mount without loading art or WebGL.
const root=new Group(),local=new Group(),hull=new Group()
root.add(local)
local.scale.setScalar(scv.runtime.unitsPerMetre)
hull.name='SCV_Hull'
local.add(hull)
const strips=readSoles(root,'scv')()
const original=readSoles(root,'sc2_scv')?.()
const worker=(x,y,angle=0,soles=strips)=>({id:7,kind:'sc2_scv',team:0,hp:45,x,y,angle,moving:true,soles})
const legacy=x=>({...worker(x,160),soles:original})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} differs from ${b}`)

// Green is live contact. Blue is the historical depression read by the
// terrain and the storm tiles even after the vehicle has gone.
function snowPixel(field,x,z,channel){
  const i=Math.round(x/field.cell),j=Math.round(z/field.cell)
  return field.data[4*(j*field.columns+i)+channel]
}
function drive(vertical,hz){
  const field=new SnowField(320,320)
  for(let i=0;i<=2*hz;i++){
    const distance=64+80*i/hz
    const e=vertical?worker(160,distance,Math.PI/2):worker(distance,160)
    field.update(i/hz,0,[e])
  }
  return field
}

test('SCV 01 stamps both running surfaces continuously along either world axis',()=>{
  assert.equal(strips.length,2)
  assert.ok(strips.every(foot=>foot.tread))
  const offset=.69*scv.runtime.unitsPerMetre
  for(const vertical of [false,true]){
    const field=drive(vertical,10)
    const pixel=(along,across,channel)=>vertical
      ?snowPixel(field,160+across,along,channel)
      :snowPixel(field,along,160+across,channel)
    assert.equal(pixel(224,0,1),0)
    for(const side of [-1,1])assert.ok(pixel(224,side*offset,1)>0)
    field.update(2.2,0,[])
    for(let along=64;along<=224;along+=field.cell){
      const left=pixel(along,-offset,2),right=pixel(along,offset,2)
      assert.ok(left>0&&right>0,`missing tread at ${along}`)
      assert.equal(left,right)
      assert.equal(pixel(along,0,2),0,'centre strip remains intact')
      assert.equal(pixel(along,offset,1),0,'vehicle has left')
    }
    const fine=drive(vertical,40)
    assert.equal(field.marks.length,fine.marks.length)
    assert.ok(field.marks.length>0&&field.marks.length%2===0)
    for(const [i,m] of field.marks.entries()){
      near(m.x,fine.marks[i].x)
      near(m.z,fine.marks[i].z)
      near(Math.abs((vertical?m.x:m.z)-160),offset)
      near(m.width*2,strips[0].width)
      near(m.length*2,strips[0].length)
    }
  }
})

test('SCV pivot sweeps paired arcs and takes the short turn across ±π',()=>{
  const field=new SnowField(320,320)
  const pivot=(time,angle)=>field.update(time,0,[{...worker(160,160,angle),moving:false}])
  pivot(0,0)
  pivot(.2,Math.PI/2)
  assert.ok(field.marks.some(m=>m.c>.5&&m.s>.5),'intermediate headings are stamped')
  assert.equal(field.marks.length%2,0)
  for(let i=0;i<field.marks.length;i+=2){
    const a=field.marks[i],b=field.marks[i+1]
    near(a.c,b.c)
    near(a.s,b.s)
    near(Math.hypot(a.x-b.x,a.z-b.z),2*Math.abs(strips[0].x))
    near((a.x+b.x)/2,160+strips[0].z*a.c)
    near((a.z+b.z)/2,160+strips[0].z*a.s)
  }
  assert.equal(snowPixel(field,160,160,2),0)
  field.reset()
  pivot(1,Math.PI-.2)
  pivot(1.1,-Math.PI+.2)
  pivot(1.2,Math.PI-.2)
  assert.ok(field.marks.length>0)
  assert.ok(field.marks.every(m=>m.c<=-Math.cos(.2)+1e-7),'no sweep through the opposite heading')
})

test('switching the same SCV between legs and tracks resets sampling, not existing marks',()=>{
  assert.ok(!original?.some(foot=>foot.tread))
  const field=new SnowField(320,320)
  for(let i=0;i<=6;i++)field.update(i/10,0,[legacy(64+i*8)])
  const first=field.marks.slice()
  assert.ok(first.length>=3)
  for(let i=1;i<first.length;i++){
    assert.ok((first[i].z-160)*(first[i-1].z-160)<0,'original feet alternate')
    assert.ok(first[i].x>first[i-1].x)
  }
  field.update(.7,0,[worker(120,160)])
  assert.deepEqual(field.marks,first)
  field.update(.8,0,[worker(124,160)])
  const pair=field.marks.slice(first.length)
  assert.equal(pair.length,2)
  near(pair[0].x,pair[1].x)
  near(pair[0].z+pair[1].z,320)
  field.update(.9,0,[legacy(132)])
  assert.equal(field.marks.length,first.length+2)
  field.update(1,0,[legacy(140)])
  assert.equal(field.marks.length,first.length+3)
})

test('paused, teleported and reset SCVs do not bridge gaps; only new snow refills existing ruts',()=>{
  const field=drive(false,10)
  const marks=field.marks.map(m=>({...m})),version=field.version
  assert.equal(field.update(2,1,[worker(224,160,Math.PI)]),false)
  assert.equal(field.version,version)
  field.update(2.1,0,[worker(224,272,Math.PI/2)])
  assert.deepEqual(field.marks,marks)
  assert.equal(snowPixel(field,216,224,2),0)
  field.update(30,0,[])
  assert.deepEqual(field.marks,marks)
  assert.equal(field.deposition,0)
  assert.ok(snowPixel(field,120,168,2)>0)
  field.update(55,1,[])
  assert.equal(field.marks.length,0)
  assert.equal(snowPixel(field,120,168,2),0)
  field.update(0,1,[worker(80,80)])
  assert.equal(field.deposition,0)
  assert.equal(field.marks.length,0)
})
