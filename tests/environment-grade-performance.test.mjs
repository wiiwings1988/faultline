import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,PointLight,Scene} from 'three'
import {Visibility} from '../src/presentation/stage/visibility.mjs'
import {LocalBounce} from '../src/presentation/stage/environment/indirect-local.mjs'

test('full reveal keeps stamping the entire exploration history and blurs before vision returns',t=>{
  const visibility=new Visibility(new Scene())
  t.after(()=>visibility.dispose())
  const home={},calls=[]
  let current=home
  const renderer={
    autoClear:true,shadowMap:{autoUpdate:true},
    getClearColor:col=>col.set(0),getClearAlpha:()=>0,setClearColor(){},clear(){},
    setRenderTarget:target=>{current=target},getRenderTarget:()=>current,
    render(scene){calls.push({current,count:scene.children[0].geometry.instanceCount})},
  }
  function frame(tick,ms,full,moving){
    const unit={kind:'sc2_marine',x:moving?100+tick*8:100+80*8,y:340,team:0,hp:20}
    const f={tick,viewerTeam:0,entities:[unit],map:'training'}
    visibility.update(f)
    calls.length=0
    visibility.draw(renderer,f.entities,f,tick/20,ms,full)
    assert.equal(current,home)
    assert.ok(renderer.autoClear&&renderer.shadowMap.autoUpdate)
    assert.equal(visibility.fogState(full).active,!full)
  }
  frame(0,0,false,true)
  const history=calls.at(-3).current, lastBlur=calls.at(-1).current
  assert.equal(visibility.fogState().map,lastBlur.texture)
  for(let i=1;i<=80;i++){
    frame(i,i*75,true,true)
    assert.ok(!calls.some(x=>x.current===lastBlur))
    assert.equal(calls.filter(x=>x.current===history&&x.count===1).length,2)
  }
  frame(81,6001,false,false)
  assert.equal(calls.at(-1).current,lastBlur)
  assert.ok(calls.some(x=>x.current===history))
})

test('unchanged visible deposits reuse their bounce, changing lights, footprints and camera match a fresh field',t=>{
  const field={width:1024,height:1024,cols:64,rows:64,step:16,
    heights:new Float32Array(64*64),albedo:new Uint8Array(64*64*3).fill(174)}
  const grid=new LocalBounce(field,2)
  t.after(()=>grid.dispose())
  const deposit={x:360,y:250,kind:'sc2_mineral',hp:500}
  const bounds={x:110,y:36,w:560,h:330}
  const light=new PointLight(new Color(1,.8,.2),2,138,0)
  light.position.set(370,52,265)
  const sample=(time,lights)=>{
    grid.update(time,bounds,lights,[deposit])
    const fresh=new LocalBounce(field,2)
    try{
      fresh.update(time,bounds,lights,[deposit])
      assert.deepEqual(grid.bytes,fresh.bytes)
      assert.deepEqual(grid.energy,fresh.energy)
      assert.equal(grid.patches,fresh.patches)
      assert.equal(grid.emitters,fresh.emitters)
    }finally{fresh.dispose()}
  }
  sample(1,[])
  const scatter=grid.scatter
  grid.scatter=()=>assert.fail('stationary deposit was recomputed')
  sample(2,[])
  grid.scatter=scatter
  sample(3,[light])
  sample(4,[])
  deposit.kind='sc2_geyser'
  sample(5,[])
  deposit.x+=15
  sample(6,[])
  bounds.x+=200
  sample(6,[])
  deposit.hp=0
  sample(.2,[])
})
