import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Group} from 'three'
import {BattlefieldLightPool} from '../src/presentation/effects/battle-lights.mjs'
import {ActorLights} from '../src/presentation/effects/actor-lights.mjs'
import {TerranPorts} from '../src/presentation/effects/terran-ports.mjs'

function setup(t){
  const scene=new Scene(),pool=new BattlefieldLightPool(scene)
  pool.configure(true,'high')
  const ports=new TerranPorts(scene,pool,(x,z)=>.001*x+.002*z)
  const actors=new ActorLights(pool,ports)
  const buildings=['command_center','barracks','factory'].map((name,i)=>{
    const root=new Group(),base=new Group()
    root.rotation.y=-Math.PI/4
    base.position.set(300*i,0,200)
    base.add(root)
    // Model-space positions from the open command ramp, barracks lintel
    // and both factory door actuators, before the building yaw.
    const sockets=[{15:[0,15,42.29]},{49:[0,18.1,32.8]},{31:[.4,14.5,73.5],29:[70.7,15.7,3.5]}][i]
    const body={root,hasPortStructure:true,sockets,
      lightAnchor([index],out){
        if(!sockets[index])return false
        root.localToWorld(out.fromArray(sockets[index]))
        return true
      },
      constructionLight(anchor,out){
        root.localToWorld(out.set(anchor.triangle===159?-42:42,13,43))
        return true
      },
    }
    return {base,body,modelTag:'sc2:'+name,
      e:{kind:'sc2_'+name,x:300*i,y:200,id:47+i,hp:100,build:1,queue:[]}}
  })
  function draw(time=5,env={},overview=false){
    for(const a of buildings)actors.sample(a,a.e,time)
    ports.draw(time,env,overview)
    pool.update(time)
    return scene.children.filter(x=>x.isPointLight&&x.intensity>0)
  }
  t.after(()=>{ports.dispose();pool.dispose()})
  return {buildings,draw,actors,ports,pool,scene}
}

test('each landed sample requests one real light in construction, idle and production',t=>{
  const {buildings,draw,ports,pool,scene}=setup(t)
  for(const a of buildings)a.e.build=.69
  const cold=draw()
  assert.equal(cold.length,3)
  assert(cold.every(l=>l.color.b>l.color.r))
  const attr=ports.mesh.geometry.attributes
  const positions=()=>attr.position.array.slice(0,ports.count*12)
  const pos=positions()
  assert(pos.every(Number.isFinite))
  draw()
  assert.deepEqual(positions(),pos,'same simulation time is deterministic')
  for(const a of buildings)a.e.halted=true
  assert(draw().every(l=>l.intensity<.5))
  for(const a of buildings){a.e.build=1;a.e.halted=false}
  const warm=draw()
  assert.equal(warm.length,3)
  assert(warm.every(l=>l.color.r>l.color.b&&l.intensity>1&&l.intensity<3))
  const glow=attr.color.array.slice()
  draw(5,{weatherBlend:{rain:.8}})
  assert.notDeepEqual(attr.color.array,glow)
  for(const a of buildings)a.e.queue=['unit']
  assert(draw().every(l=>l.intensity>3))
  assert.equal(ports.mesh.geometry.drawRange.count,ports.count*6)
  assert.equal(scene.children.filter(n=>n.isMesh).length,1)
  assert.equal(scene.children.filter(n=>n.isPointLight).length,8)
  pool.configure(true,'low')
  assert.equal(draw().length,1)
  assert(ports.mesh.visible)
})

test('ports follow heading, respect the real ground, and never linger across lift, fog or removal',t=>{
  const {buildings,draw,ports,actors,pool}=setup(t)
  const [a]=buildings
  buildings.length=1
  a.body.root.rotation.y=0
  const lamp=draw()[0]
  // The emitter now sits 3 units in front of the opening at Z=62.
  // The old Z=83 targeted the far end of the ramp instead.
  assert.deepEqual(lamp.position.toArray(),[0,24,265])
  const pos=ports.mesh.geometry.attributes.position
  const nearFoot=(ports.count-4)*4
  for(let i=nearFoot;i<ports.count*4;i++)
    assert.ok(Math.abs(pos.getY(i)-(.001*pos.getX(i)+.002*pos.getZ(i)+.48))<1e-5)
  for(const flags of [{started:false},{flying:true},{hp:0},{hidden:true},{cloaked:true},{powered:false},{morphTarget:'sc2_orbital_command'}]){
    const initial=a.e
    a.e={...initial,...flags}
    assert.equal(draw().length,0)
    assert.equal(ports.mesh.visible,false)
    a.e=initial
  }
  a.body.root.position.y=4
  assert.equal(draw().length,0)
  a.body.root.position.y=0
  a.body.hasPortStructure=false
  assert.equal(draw().length,0)
  a.body.hasPortStructure=true
  assert.equal(draw(5,{scene:'whitebox'}).length,0)
  assert.equal(draw(5,{},true).length,0)
  draw()
  actors.reset()
  assert(!ports.mesh.visible)
  pool.configure(false,'high')
  assert.equal(draw().length,0)
})

test('a closed or missing opening removes its emitter, shaft and ground spill together',t=>{
  const {buildings,draw,ports}=setup(t)
  const [command,barracks,factory]=buildings
  command.body.sockets[15]=[0,15,33.89]
  delete barracks.body.sockets[49]
  factory.body.sockets[31]=[.4,52.5,20.4]
  factory.body.sockets[29]=[18.3,47.8,3.5]
  assert.equal(draw().length,0)
  assert.equal(ports.count,0)
  factory.body.sockets[29]=[70.7,15.7,3.5]
  const [side]=draw()
  const local=factory.body.root.worldToLocal(side.position.clone())
  assert.ok(Math.abs(local.x-43)<1e-6)
  assert.ok(Math.abs(local.z-1)<1e-6)
  assert.equal(ports.count,17)
  factory.body.sockets[31]=[.4,14.5,73.5]
  assert.equal(draw().length,1)
  assert.equal(ports.count,17+19)
})

test('idle lights dip slowly out of phase and repeat exactly at a paused match time',t=>{
  const {draw}=setup(t)
  const levels=time=>draw(time).sort((a,b)=>a.position.x-b.position.x).map(l=>l.intensity)
  const start=levels(0)
  const series=Array.from({length:161},(_,i)=>levels(i/20))
  for(let i=0;i<3;i++){
    const values=series.map(s=>s[i])
    assert.ok(Math.min(...values)>1 && Math.max(...values)-Math.min(...values)>.85)
    assert.ok(values.slice(1).every((value,j)=>Math.abs(value-values[j])<.25))
  }
  assert.ok(series.some(s=>Math.max(...s)-Math.min(...s)>.7))
  assert.deepEqual(levels(0),start)
})

test('scattering and spill masks fade to zero at the sides and end of the beam',t=>{
  const {ports}=setup(t)
  const {data,width:n}=ports.mesh.material.map.image
  for(const i of [1,2]){
    const at=(x,y)=>data[4*((i*n+y)*n+x)]
    assert(at(n/2,n/4)>80)
    for(let x=0;x<n;x++){
      assert.equal(at(x,n-1),0)
      assert.equal(at(0,x),0)
      assert.equal(at(n-1,x),0)
    }
  }
  assert(ports.mesh.material.depthTest)
  assert(!ports.mesh.material.depthWrite)
})
