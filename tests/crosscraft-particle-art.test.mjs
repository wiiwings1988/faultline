import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene} from 'three'
import {eachParticle,diseaseCloud} from '../src/presentation/stage/wc3-effects/emitters.mjs'
import {WarcraftEffects} from '../src/presentation/stage/wc3-effects/index.mjs'
import {point} from '../src/presentation/stage/wc3-effects/brush.mjs'

test('fixed PRE2 layers retain their envelope and budget through a pause and a time jump',()=>{
  const profile={life:1.6,rate:25,limit:18,alpha:[.8,.7,0],size:[15,19,23],split:.55,brightness:[1,1,.7]}
  const sample=age=>{
    const rows=[]
    eachParticle(profile,age,14,(seed,seconds,u,alpha,size)=>rows.push({seed,seconds,u,alpha,size}))
    return rows
  }
  const a=sample(145.35)
  assert.ok(a.length>8 && a.length<=18)
  assert.ok(a.every(r=>r.u>=0 && r.u<1 && r.seconds<1.6 && r.alpha<=.8 && r.size>=15 && r.size<=23))
  assert.deepEqual(a,sample(145.35))
  assert.notDeepEqual(a,sample(145.65))
  assert.ok(sample(10000).length<=18)
})

test('disease has grounded smoke with distinct sizes and altitude even without a target mesh',()=>{
  const smoke=[]
  const b={floor(p,h){p.y=12+p.x*.05+h},glow(){},sprite(name,p,width,height,cell,tint,alpha){
    if(name==='dust')smoke.push({p,width,height,alpha})
    return true
  }}
  diseaseCloud(b,point(20,0,90),2.67,118,66)
  assert.ok(smoke.length>=4)
  assert.ok(smoke.every(({p})=>p.y>12+p.x*.05 && Math.hypot(p.x-20,p.z-90)<=66))
  assert.ok(new Set(smoke.map(m=>m.width)).size>3)
  assert.ok(new Set(smoke.map(m=>m.alpha)).size>3)
})

test('shell residue does not require a visible launcher and cannot start another cast animation',()=>{
  const layer=new WarcraftEffects(new Scene(),()=>12,null,null,new Map())
  for(const [id,seconds,radius] of [['Apts',10,93.75],['Abof',2.5,56.25]]){
    const f={type:'spell',tick:40,phase:'hit',id:4,spellId:id,x:234,y:567,radius,seconds}
    layer.spell(f,2)
    layer.spell(f,2)
    assert.equal(layer.active.length,1)
    assert.equal(layer.active[0].launch,undefined)
    assert.equal(layer.active[0].radius,radius)
    layer.draw(2.4)
    assert.ok(layer.b.light.count>0)
    layer.draw(2+seconds)
    assert.equal(layer.active.length,0)
    layer.reset()
  }
  layer.dispose()
})
