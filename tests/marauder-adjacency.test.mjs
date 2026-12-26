import test from 'node:test'
import assert from 'node:assert/strict'
import {Color, NormalBlending, Scene, Vector3} from 'three'
import {Sc2VfxRuntime} from '../src/presentation/sc2/vfx-runtime.mjs'

// Exercise the stage's shot / draw path without a renderer or legacy packs.
// The actor layer supplies the selected socket and armour contact in world units.
function field(t){
  const scene=new Scene(),vfx=new Sc2VfxRuntime(null)
  t.after(()=>vfx.dispose())
  vfx.setCrispVfx({
    emitMuzzleFlashLight:()=>assert.fail('unexpected flash'),
    emitSparkSpray:()=>assert.fail('unexpected spray'),
    emitDetonation:()=>assert.fail('flight must not schedule its own hit'),
  })
  function fire(start,end,side=1,time=0,life=.4){
    const shot={type:'shot',x:0,y:0,tx:end.x,ty:end.z,shooterId:5,
      weaponEffect:'PunisherGrenadesLaunchSet',podSide:side===1?'left':'right',
      podCell:2,podFlight:life,podAdjacency:true,podTargetId:7}
    assert(vfx.emitFieldEvent(scene,shot,start,end,time,()=>0))
    return scene.children.at(-1)
  }
  return {scene,vfx,fire}
}

test('native 04A keeps one solid dart on a continuous arc from either active socket',t=>{
  const {scene,vfx,fire}=field(t)
  for(let n=0;n<16;n++)for(const side of [-1,1])for(const distance of [36,96,192]){
    const x=Math.cos(n*Math.PI/8),z=Math.sin(n*Math.PI/8)
    const start=new Vector3(7*x+side*z*15,45,7*z-side*x*15)
    const end=new Vector3(distance*x,39,distance*z)
    const life=distance===192 ? .4 : .2
    const round=fire(start,end,side,0,life)
    assert(round.isMesh)
    assert.equal(round.material.blending,NormalBlending)
    assert.equal(round.material.transparent,false)
    const previous=start.clone()
    for(let step=0;step<40;step++){
      vfx.draw(life*step/40)
      assert.equal(scene.children.length,1)
      assert.equal(scene.children[0],round)
      assert.equal(round.children.length,0)
      assert(round.visible)
      assert(round.position.distanceTo(previous)<distance*.1)
      if(step===0){
        assert(round.position.distanceTo(start)<1e-6)
        assert.equal(round.material.uniforms.exposed.value,0)
        assert(round.getWorldDirection(new Vector3()).y>0)
      }
      if(step===20)assert(round.position.y>start.y)
      previous.copy(round.position)
    }
    vfx.draw(life*(1-1e-7))
    assert(round.position.distanceTo(end)<1e-3)
    assert(round.getWorldDirection(new Vector3()).y<0)
    vfx.draw(life)
    assert.equal(scene.children.length,0)
  }
})

test('the same dart tracks visible movement, then keeps the last seen contact and original deadline',t=>{
  const {scene,vfx,fire}=field(t)
  const start=new Vector3(7,46,-15),end=new Vector3(175,38,0)
  const round=fire(start,end)
  const base={position:new Vector3(181,6,-12)}
  const actor=id=>{assert.equal(id,7);return {base}}
  vfx.draw(0,actor)
  assert(round.position.equals(start))
  vfx.draw(.16,actor)
  const paused=round.position.clone()
  vfx.draw(.16,actor)
  assert(round.position.equals(paused))
  base.position.set(187,9,-17)
  vfx.draw(.2,actor)
  const last=base.position.clone().add(new Vector3(0,38,0))
  vfx.draw(.25,()=>undefined)
  base.position.set(420,0,105)
  vfx.draw(.4-1e-7,()=>assert.fail('must not reacquire after losing visibility'))
  assert(round.position.distanceTo(last)<1e-3)
  vfx.draw(.4)
  assert.equal(scene.children.length,0)
})

test('paired 04A shots share a brass-banded body and short jet but eject and expire independently',t=>{
  const {scene,vfx,fire}=field(t)
  const end=new Vector3(188,31,0)
  const first=fire(new Vector3(7,45,-15),end)
  const second=fire(new Vector3(7,45,15),end,-1,.15)
  assert.equal(first.geometry,second.geometry)
  assert.notEqual(first.material,second.material)
  assert.equal(first.material.colorNode,second.material.colorNode)
  assert.equal(first.material.customProgramCacheKey(),second.material.customProgramCacheKey())
  assert.notEqual(first.material.uniforms.exposed,second.material.uniforms.exposed)
  const g=first.geometry,paint=g.getAttribute('color'),brass=new Color(0xdf8936)
  g.computeBoundingBox()
  assert.equal(g.boundingBox.max.z,0)
  assert.equal(g.boundingBox.min.z,-32)
  assert(g.boundingBox.max.x-g.boundingBox.min.x<8)
  let band=false
  for(let i=0;i<paint.count;i++){
    if(Math.abs(paint.getX(i)-brass.r)+Math.abs(paint.getY(i)-brass.g)+
       Math.abs(paint.getZ(i)-brass.b)<1e-5)band=true
  }
  assert(band)
  let disposed=0
  for(const round of [first,second])round.material.addEventListener('dispose',()=>disposed++)
  vfx.draw(.1)
  assert(first.visible&&!second.visible)
  vfx.draw(.15)
  assert(first.visible&&second.visible)
  assert(first.material.uniforms.exposed.value>=32)
  assert.equal(second.material.uniforms.exposed.value,0)
  vfx.draw(.4)
  assert.equal(scene.children.length,1)
  assert.equal(scene.children[0],second)
  assert.equal(disposed,1)
  vfx.reset()
  assert.equal(disposed,2)
  assert.equal(scene.children.length,0)
})
