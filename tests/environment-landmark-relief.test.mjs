import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import test from 'node:test'
import * as T from 'three'

const assets=registerHooks({
  load(url,context,next){
    if(/\.(png|jpg|webp)$/.test(url))return {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(url)}
    return next(url,context)
  }
})
const {landmarkRelief}=await import('../src/presentation/stage/environment/source-relief.mjs')
assets.deregister()

const region={
  size:{width:192,height:128},
  fieldAt:(x,z)=>({bed:20+x/8+z/16,water:-36,walk:false,ramp:false,flooded:false}),
  heightAt:(x,z)=>20+x/8+z/16,
  walkable:p=>p.x===80&&p.y===64,
}

function ground(t,regular){
  const root=new T.Group(),material=new T.MeshBasicMaterial()
  const texture=()=>new T.DataTexture(Uint8Array.from({length:13*9*4},(_,i)=>i%251),13,9)
  const field=texture(),shoreMask=texture()
  function mesh(name,start,end,channel){
    const p=[],normal=[],extra=[],color=[]
    for(let j=0;j<=8;j++)for(let i=start;i<=end;i++){
      p.push(i*16,channel==='current'?-36:region.heightAt(i*16,j*16),j*16)
      normal.push(0,1,0)
      color.push(i/12,j/8,.4)
      if(channel==='current')extra.push(.2,.3,5,1)
      else extra.push(.92)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
    g.setAttribute('color',new T.Float32BufferAttribute(color,3))
    if(channel)g.setAttribute(channel,new T.Float32BufferAttribute(extra,channel==='current'?4:1))
    const m=new T.Mesh(g,material)
    m.name=name
    root.add(m)
    return m
  }
  // The reference uses the unchanged general vertex scan on the same grid.
  // Its position-only carrier provides the original height lattice.
  if(!regular)mesh('storm.terrace',0,12)
  const terrain=[0,4,8].map(i=>mesh(regular?'storm.terrace':'reference',i,i+4,'driftRoom'))
  const river=mesh('storm.river',0,12,'current')
  t.after(()=>{
    for(const m of root.children)m.geometry.dispose()
    field.dispose();shoreMask.dispose();material.dispose()
  })
  return {root,terrain,field,shoreMask,river,uniforms:{stormField:{value:field}}}
}

test('sparse landmark fitting matches the full vertex scan across seams, water and overlapping seats',t=>{
  const a=ground(t,true),b=ground(t,false)
  const seats=[{x:64,z:64,radius:7,top:50},{x:63,z:75,radius:5,top:45}]
  const local=landmarkRelief(region,seats),reference=landmarkRelief(region,seats)
  const original=a.terrain.map(m=>m.geometry)
  const water=a.river.geometry,field=a.field.image.data,shore=a.shoreMask.image.data
  for(let pass=0;pass<2;pass++){
    local.apply(a);reference.apply(b)
    assert.equal(a.river.geometry,water)
    assert.equal(a.terrain[2].geometry,original[2])
    for(const i of [0,1]){
      const g=a.terrain[i].geometry,ref=b.terrain[i].geometry
      assert.notEqual(g,original[i])
      for(const [name,attr] of Object.entries(g.attributes))assert.deepEqual(attr.array,ref.attributes[name].array)
      assert.deepEqual(g.attributes.color.array,original[i].attributes.color.array)
      assert.deepEqual(g.boundingSphere,ref.boundingSphere)
    }
    const west=a.terrain[0].geometry.attributes,east=a.terrain[1].geometry.attributes
    assert.equal(west.position.getY(24),Math.fround(45-.45))
    assert.equal(east.position.getY(20),west.position.getY(24))
    assert.equal(east.position.getY(21),region.heightAt(80,64))
    assert.notEqual(east.normal.getX(21),0)
    assert.equal(east.driftRoom.getX(20),0)
    assert.equal(a.field.image.data[(4*13+4)*4+1],0)
    assert.deepEqual(a.field.image.data,b.field.image.data)
    assert.deepEqual(a.shoreMask.image.data,b.shoreMask.image.data)
    // Rebuild chart bytes independently from the dense reference geometry.
    // All the touched points in this fixture lie above the wash band.
    const expectedField=field.slice(),expectedShore=shore.slice()
    for(const mesh of b.terrain){
      const {position,driftRoom}=mesh.geometry.attributes
      for(let i=0;i<position.count;i++){
        if(driftRoom.getX(i)!==0)continue
        const p=4*((position.getZ(i)/16)*13+position.getX(i)/16)
        const height=Math.round(255*((position.getY(i)+64)/320))
        expectedField[p+1]=0
        expectedField[p+2]=height
        expectedShore[p]=255
        expectedShore[p+1]=0
        expectedShore[p+2]=height
      }
    }
    assert.deepEqual(a.field.image.data,expectedField)
    assert.deepEqual(a.shoreMask.image.data,expectedShore)
    assert.equal(local.heightAt(64,64),reference.heightAt(64,64))
    local.restore();reference.restore()
    assert.equal(a.field.image.data,field)
    assert.equal(a.shoreMask.image.data,shore)
    a.terrain.forEach((mesh,i)=>assert.equal(mesh.geometry,original[i]))
    assert.equal(local.heightAt(64,64),region.heightAt(64,64))
  }
})

test('a fully excluded landmark does not replace terrain or upload unchanged textures',t=>{
  const g=ground(t,true),before=g.root.children.map(m=>m.geometry)
  const fit=landmarkRelief({...region,walkable:()=>true},[{x:80,z:64,radius:24,top:24}])
  fit.apply(g)
  assert.equal(g.field.version,0)
  assert.equal(g.shoreMask.version,0)
  g.root.children.forEach((mesh,i)=>assert.equal(mesh.geometry,before[i]))
  fit.restore()
})

test('a pending fit reads the original lattice while the outgoing relief stays live',async t=>{
  const a=ground(t,true),b=ground(t,true)
  const lattice=a.terrain.map(mesh=>({mesh,geometry:mesh.geometry}))
  const old=landmarkRelief(region,[{x:64,z:64,radius:7,top:50}])
  const seats=[{x:64,z:80,radius:12,top:23}]
  const incoming=landmarkRelief(region,seats),reference=landmarkRelief(region,seats)
  old.apply(a)
  const active=a.terrain.map(m=>m.geometry),field=a.field.image.data
  const pending=incoming.prepare(lattice)
  let slices=0
  await pending.prepareGeometry(async()=>{slices++},()=>true)
  assert.equal(slices,lattice.length)
  assert.equal(a.field.image.data,field)
  a.terrain.forEach((m,i)=>assert.equal(m.geometry,active[i]))
  assert.equal(incoming.heightAt(64,80),region.heightAt(64,80))
  reference.apply(b)
  assert.equal(pending.heightAt(64,80),reference.heightAt(64,80))
  old.restore()
  incoming.apply(a,pending)
  pending.disposePending()
  assert.deepEqual(a.field.image.data,b.field.image.data)
  assert.deepEqual(a.shoreMask.image.data,b.shoreMask.image.data)
  a.terrain.forEach((m,i)=>{
    for(const [name,attr] of Object.entries(m.geometry.attributes)){
      assert.deepEqual(attr.array,b.terrain[i].geometry.attributes[name].array)
    }
  })
  incoming.restore();reference.restore()
  a.terrain.forEach((m,i)=>assert.equal(m.geometry,lattice[i].geometry))
})

test('discarding a partially prepared terrace releases its clone once and never binds it',async t=>{
  const g=ground(t,true),lattice=g.terrain.map(mesh=>({mesh,geometry:mesh.geometry}))
  let disposed=0,slices=0
  const base=lattice[0].geometry,clone=base.clone.bind(base)
  base.clone=()=>{
    const copy=clone()
    copy.addEventListener('dispose',()=>disposed++)
    return copy
  }
  const pending=landmarkRelief(region,[{x:48,z:64,radius:9,top:52}]).prepare(lattice)
  await assert.rejects(pending.prepareGeometry(async()=>{
    if(++slices===2)throw Error('superseded')
  },()=>true),/superseded/)
  pending.disposePending()
  pending.disposePending()
  assert.equal(disposed,1)
  assert.equal(g.field.version,0)
  assert.equal(g.shoreMask.version,0)
  g.terrain.forEach((mesh,i)=>assert.equal(mesh.geometry,lattice[i].geometry))
})
