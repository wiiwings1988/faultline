import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {talent} from '../src/domain/crosscraft/abilities.ts'
import {SpellWaves} from '../src/domain/crosscraft/impale.ts'
import {SpellFlights} from '../src/domain/crosscraft/hero-flight.ts'
import {wcWaveProfile,wcWaveTicks} from '../src/domain/shared.ts'
import {heroLife,HeroRelease} from '../src/presentation/stage/wc3-effects/hero-release.mjs'
import {WC3_ABILITIES} from '../src/units/wc3-catalog.ts'

const caster=()=>({id:1,kind:'wc3_Otch',x:200,y:200,team:0,hp:500})
const unit=(id,d)=>({id,kind:'marine',x:200+d,y:200,team:1,hp:60})
const aim={x:215,y:200}

test('the art and the finite wave sweep share the authored travel clock at each rank',()=>{
  for(const [id,ticks] of [['AUim',6],['AOsh',16],['AUcs',15],['ANbf',8]]) {
    for(const row of WC3_ABILITIES[id].levelStats) {
      assert.equal(wcWaveTicks(id,row),ticks)
      const spell=talent(id,row.level),wave=new SpellWaves(),a=caster(),hits=[]
      const {reach}=wcWaveProfile(id,row)
      const first=unit(2,10),last=unit(4,reach),aside={...unit(3,reach),y:600}
      wave.launch(a,aim,spell,10,id)
      a.y+=250
      for(let n=1;n<=ticks;n++){
        wave.step(10+n,()=>[last,aside,first],(shot,victim,damage)=>{
          assert.equal(shot.id,id)
          assert.ok(damage>0)
          hits.push([n,victim.id])
        })
      }
      assert.deepEqual(hits,[[1,2],[ticks,4]],id)
      assert.equal(wave.active,false)
      if(id!=='AUim')assert.ok(heroLife(id,{spellLevel:row.level},.1)>=ticks/20)
    }
  }
})

test('a wave carries its remaining damage cap across ticks and hits a body only once',()=>{
  const wave=new SpellWaves(),spell=talent('AUcs',1)
  const candidates=Array.from({length:10},(_,i)=>unit(10+i,12+28*i))
  const hit=[]
  wave.launch(caster(),aim,spell,0,'AUcs')
  for(let i=1;i<=15;i++)wave.step(i,()=>candidates,(_,v,n)=>hit.push([v.id,n]))
  assert.deepEqual(hit.map(([id])=>id),[10,11,12,13,14,15])
  assert.equal(hit.reduce((sum,[,n])=>sum+n,0),400)
  assert.equal(hit.at(-1)[1],25)
})

test('manual enchanted arrows reserve their individual flight time',()=>{
  const flights=new SpellFlights()
  for (const [id,speed] of [['AHfa',1500],['ANba',1050],['ANia',1000],['ANfa',1500]]) {
    const sec=flights.launch({tick:20,isAlly:()=>false},caster(),unit(2,200),id,talent(id))
    assert.equal(sec,Math.ceil(200*20/(speed*.375))/20)
  }
})

test('travelling geometry cannot turn with a moving hand or overshoot the impact plane',()=>{
  const art=new HeroRelease(new Scene(),null,new Map(),{floor:(p,h)=>p.setY(h)},null)
  art.enabled=true
  const positions=[]
  art.has=()=>true
  art.meshes.has=()=>true
  art.meshes.render=(k,p,d,t,life,scale,width)=>positions.push([p.x,p.z,width])
  art.particles.render=()=>true
  const s={start:new Vector3(200,60,200),p:new Vector3(500,10,200),id:'AUcs',seed:1,
    wave:wcWaveProfile('AUcs',talent('AUcs').record)}
  art.wave(s,.375,'carrionswarmmissile')
  art.wave(s,.70,'carrionswarmmissile')
  assert.equal(positions[0][0],350)
  assert.equal(positions[0][1],200)
  assert.ok(positions[1][2]>positions[0][2])
  assert.ok(positions[1][0]<=500)
  art.dispose()
})
