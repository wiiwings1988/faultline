import assert from 'node:assert/strict'
import test from 'node:test'
import {BoxGeometry,Group,Mesh,Vector3} from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {mirrorCoverage,addMirrorHit,mirrorPenalty} from '../src/domain/mirror-erosion.ts'
import {HZ} from '../src/domain/shared.ts'
import {ErosionPools,MirrorErosion} from '../src/presentation/effects/mirror-erosion.mjs'
import {getTslMeta,setTslMeta} from '../src/presentation/models/tsl-node-material.mjs'

const points=Array.from({length:400},(_,n)=>({
  point:new Vector3((n%20-10)/20,(Math.floor(n/20)-10)/20,0),
  weight:1,
}))
function covered(pools){
  return points.filter(({point})=>pools.sites.some(p=>point.distanceTo(p)<=p.w)).length/points.length
}

test('04A repeated hits grow a bounded union, then recede on match time',()=>{
  for(const roll of [.12,.79]){
    const pools=new ErosionPools(points,()=>roll)
    let previous=0
    const target={armorDebuffTicks:0}
    const show=(t,hit=false)=>{
      const tick=Math.round(t*HZ)
      if(hit)addMirrorHit(target,tick)
      const coverage=mirrorCoverage(target,tick)
      const broken=mirrorPenalty(target,tick,'snapshot')===1
      pools.setCoverage(t,coverage,broken)
      pools.update(t)
      assert.equal(pools.timing.w,Number(broken))
      return coverage
    }
    for(let n=0;n<9;n++){
      const value=show(n*.5,true)
      pools.update(n*.5+.3)
      const area=covered(pools)
      assert(area>=previous && area<.71)
      if(n===0)assert(area>.12&&area<.20)
      assert(Math.abs(area-value/1000)<.05)
      previous=area
    }
    assert(previous>.59)
    assert.equal(pools.fronts.length,roll<.48?4:1)
    show(6)
    assert.equal(covered(pools),previous)
    const value=show(7.05)
    pools.update(7.1)
    const partial=covered(pools)
    assert(partial>0&&partial<previous)
    assert(Math.abs(partial-value/1000)<.05)
    show(7.1,true)
    assert.equal(covered(pools),partial)
    pools.update(7.4)
    assert(covered(pools)>partial)
    assert.equal(show(12),0)
    pools.update(12.1)
    assert.equal(covered(pools),0)
  }
})

test('04A transient coating is per victim, survives paint swaps, and is restored on errors',()=>{
  const geo=new BoxGeometry(1,2,1)
  geo.setAttribute('suitBind',geo.attributes.position)
  const source=new MeshStandardNodeMaterial()
  const marker={value:1}
  setTslMeta(source,{uniformFromSource:marker})
  const idle=new Mesh(geo,source),other=new Mesh(geo,source)
  const base=new Group(),root=new Group()
  base.add(root);root.add(idle)
  const actors=new Map([[5,{body:{root},base}]])
  const effect=new MirrorErosion()
  effect.observe({id:5,mirrorCoverage:145},1)
  effect.observe({id:5,mirrorCoverage:237},1.15)
  const inspect=()=>{
    assert.notEqual(idle.material,source)
    assert.equal(other.material,source)
    assert.equal(idle.material.isNodeMaterial,true)
    const meta=getTslMeta(idle.material)
    assert.equal(meta.uniformFromSource,marker)
    assert.equal(meta.erosion?.hasSuitBind,true)
    assert(idle.material.outputNode)
    return meta.erosion.sites.map(p=>p.toArray())
  }
  const first=effect.render(actors,1.45,inspect)
  assert.equal(idle.material,source)
  root.rotation.y=2
  assert.deepEqual(effect.render(actors,1.45,inspect),first)
  const active=idle.material=new MeshStandardNodeMaterial()
  setTslMeta(active,{uniformFromSource:marker})
  assert.throws(()=>effect.render(actors,1.5,()=>{
    assert.deepEqual(inspect(),first)
    throw new Error('draw cancelled')
  }),/draw cancelled/)
  assert.equal(idle.material,active)
  effect.observe({id:5},6.1)
  effect.render(actors,6.1,()=>assert.equal(idle.material,active))
  effect.observe({id:5,mirrorCoverage:145},7)
  const second=effect.render(actors,7.45,inspect)
  assert.notDeepEqual(second[0].slice(0,3),first[0].slice(0,3))
  effect.remove(5)
  effect.render(actors,7.6,()=>assert.equal(idle.material,active))
  active.dispose();source.dispose();geo.dispose()
})
