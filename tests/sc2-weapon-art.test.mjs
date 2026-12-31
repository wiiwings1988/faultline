import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3} from 'three'
import {confirmedRound,lurkerWave,visibleContact,weaponBeams,weaponTravel} from '../src/presentation/sc2/weapon-art.mjs'
import {weaponSelector} from '../src/presentation/models/sc2/weapon-sockets.mjs'

test('basic attack ID takes precedence over shared ability cue styles',()=>{
  assert.equal(weaponBeams.PsionicShockwaveDamage[0],'ArchonAttackBeam')
  assert.equal(weaponBeams.ParticleBeam[0],'ProbeAttackBeam')
  assert.equal(weaponBeams.OracleWeaponCreatePersistent[0],'RipFieldAttackBeam')
  assert.notEqual(weaponBeams.DisruptionBeam[0],weaponBeams.VoidRaySwarm[0])
  assert.equal(confirmedRound({weaponEffect:'LongboltMissile',targetId:3}),true)
  assert.equal(confirmedRound({weaponEffect:'LongboltMissile',targetId:3,scAbility:'sentinel_missile'}),false)
  assert.equal(confirmedRound({weaponEffect:'LongboltMissile'}),false)
})

test('a timed missile uses its launch distance and actor id, never the next target',()=>{
  const f={x:0,y:0,tx:224,ty:0,weaponEffect:'LongboltMissile',targetId:25}
  assert.equal(weaponTravel(f),.25)
  assert.equal(weaponTravel({...f,travelSeconds:.31}),.31)
  assert.equal(weaponTravel({...f,weaponEffect:'FusionCutter'}),undefined)
  const point=new Vector3()
  const actor={e:{id:25,hp:100},base:new Group(),flyLift:62,body:{impactWorld:()=>new Vector3(10,91,60)}}
  assert.ok(visibleContact(actor,point))
  assert.deepEqual(point.toArray(),[10,91,60])
  actor.e.hidden=true
  assert.equal(visibleContact(actor,point),false)
  assert.deepEqual(point.toArray(),[10,91,60])
})

test('Lurker sweeps its complete forward lane past a close target',()=>{
  const points=[]
  assert.ok(lurkerWave({x:80,y:56,tx:100,ty:56},(x,z)=>points.push([x,z])))
  assert.equal(points.length,10)
  assert.deepEqual(points[0],[112,56])
  assert.deepEqual(points.at(-1),[400,56])
})

test('Bunker selects a firing port on the target side and Banshee alternates its Hit sockets',()=>{
  const root=new Group()
  const ports=[-20,20].map((x,i)=>{
    const p=new Group()
    p.position.x=x
    p.name=i?'Ref_Hit_04':'Ref_Hit_01'
    root.add(p)
    return p
  })
  const bunker=weaponSelector(root,'bunker',ports)
  assert.equal(bunker({tx:80,ty:40},0),ports[1])
  assert.equal(bunker({tx:-80,ty:40},1),ports[0])
  const banshee=weaponSelector(root,'banshee',[])
  assert.equal(banshee({},0),ports[0])
  assert.equal(banshee({},1),ports[1])
})
