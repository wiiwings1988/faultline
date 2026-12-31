import assert from 'node:assert/strict'
import test from 'node:test'
import {WC3_ABILITIES,WC3_DEPENDENCIES,WC3_ROSTERS} from '../src/units/wc3-catalog.ts'
import {D,WC_HERO_AURAS,wcWaveHalfWidth,wcWaveProfile} from '../src/domain/shared.ts'
import {talent} from '../src/domain/crosscraft/abilities.ts'
import {HeroCombat} from '../src/domain/crosscraft/hero-combat.ts'
import {waveTargets} from '../src/domain/crosscraft/hero-targets.ts'
import {tavernHeroes} from '../src/presentation/wc3-recruitment.ts'
import {castPreview,hoverOrder,pointTarget,usableSpellTarget} from '../src/presentation/models/wc3/cast-preview.ts'
import {castSurface} from '../src/presentation/stage/wc3-cast-guide.mjs'

const frame={rules:'warcraft',map:'training',viewerTeam:0,entities:[]}
const actor={id:1,kind:'wc3_Ewar',team:0,x:400,y:400,hp:100,damage:0,shields:0}
const dest={x:500,y:400}
const foe={...dest,id:2,team:1,kind:'marine',hp:60}
const action=(id,level=1)=>({...talent(id,level),id:'hero:cast:'+id,level})
const combat=states=>new HeroCombat({rules:'warcraft',nav:{width:2560,height:1664}},states??new Map())

test('24 Warcraft heroes use the selected level for each of 240 learned rows',()=>{
  const kinds=[...Object.values(WC3_ROSTERS).flatMap(r=>r.heroes),...tavernHeroes]
  assert.equal(new Set(kinds).size,24)
  const skills=new Set()
  let count=0
  for (const kind of kinds) for (const id of WC3_DEPENDENCIES[kind].heroAbilities) {
    skills.add(id)
    for (const row of WC3_ABILITIES[id].levelStats) {
      ++count
      const skill=action(id,row.level)
      const caster={...actor,kind}
      const plan=castPreview(caster,skill,frame,dest)
      assert.equal(skill.record,row,id)
      if (skill.aim==='self' || skill.aim==='passive') assert.equal(plan.reach,0,id)
      else {
        const r=(id==='AEbl' ? Number(row.data.A) : row.castRange)*.375
        assert.equal(skill.range,r,id)
        assert.equal(plan.reach,r>3000 ? 0 : r,id)
      }
      if (['AUin','AHbz','AHfs','AUdd','ANhs','AOfs','AOeq','ANdh','ANvc','AEfn',
          'ANrf','ANsi','ANst','ANcs','AHtc','AHre','AEtq','AEsf','AEfk','AEim',
          'AOww','AOvd','AOws','AUls','AUan','ANht','AHmt'].includes(id)) {
        assert.equal(plan.circle?.radius,row.area*.375,id)
      }
      if (['AHwe','AEst','AOsf','AOmi','AHpx','AEsv','ANsg','ANsq','ANsw','ANsy','ANlm','ANef'].includes(id)) {
        assert.equal(plan.circle,undefined,id)
      }
    }
  }
  assert.equal(skills.size,96)
  assert.equal(count,240)
})

test('Blink minimum gates both the live cursor and command and is measured after a queued move',()=>{
  const sim=combat()
  for (const level of [1,2,3]) {
    const skill=action('AEbl',level),at={x:475,y:400},close={x:474.9,y:400}
    assert.equal(castPreview(actor,skill,frame,at).rings[0].radius,75)
    assert.equal(pointTarget(actor,'AEbl',close,frame),undefined)
    assert.equal(pointTarget(actor,'AEbl',at,frame),at)
    assert.equal(sim.validTarget(actor,'AEbl',skill,close),false)
    assert.equal(sim.validTarget(actor,'AEbl',skill,at),true)
    assert.equal(sim.validTarget({...actor,mobile:true,order:{action:'move'}},'AEbl',skill,{...close,append:true}),true)
  }
})

test('one texture per Warcraft wave, no extra corner hits, and a growing front uses its current width',()=>{
  for (const id of ['AOsh','AUim','ANbf','AUcs','ANfl']) for (const row of WC3_ABILITIES[id].levelStats) {
    const skill=action(id,row.level)
    const plan=castPreview(actor,skill,frame,dest,foe)
    const {near,far,reach}=wcWaveProfile(id,row)
    assert.equal(near,row.area*.375*(id==='AUim' ? .5 : 1))
    assert.equal(skill.radius,near)
    assert.equal(plan.wave.reach,reach)
    assert.equal(Boolean(plan.lineOnly),near===far)
    assert.equal(Boolean(plan.coneOnly),near!==far)
    assert.equal(plan.circle,undefined)
    const r=D[foe.kind].r
    const corner={...foe,x:actor.x+reach+.8*r,y:actor.y+far+.8*r}
    assert.deepEqual(waveTargets(actor,dest,[corner],skill,id),[])
    const grazed={...foe,x:actor.x+reach+.5*r,y:actor.y+far+.5*r}
    assert.deepEqual(waveTargets(actor,dest,[grazed],skill,id),[grazed])
    if (near===far) continue
    const {geometry,fit}=castSurface('cone',[512,512,512],1024,1024)
    fit(actor,reach,plan.wave,null,0)
    const {uv}=geometry.attributes
    for (let i=0;i<=16;i++) assert.ok(Math.abs(Math.hypot(uv.getX(i)-.5,uv.getY(i)-.5)-.5)<1e-6)
    geometry.dispose()
    if (id==='ANbf') {
      const to=reach/2
      const future={...foe,x:actor.x+to+.8*r,y:actor.y+wcWaveHalfWidth(plan.wave,to)+.8*r}
      assert.deepEqual(waveTargets(actor,dest,[future],skill,id,0,to),[])
      assert.deepEqual(waveTargets(actor,dest,[future],skill,id,to,reach),[future])
    }
  }
})

test('Tinker and Robo-Goblin preserve the learned action through each engineering replacement',()=>{
  const ranks=new Map()
  const sim=combat(new Map([[actor.id,{ranks}]]))
  for (const kind of ['wc3_Ntin','wc3_Nrob']) for (let n=0;n<=3;n++) {
    const caster={...actor,kind,hero:true}
    ranks.set('ANeg',n)
    for (let level=1;level<=3;level++) {
      const rockets=sim.forCaster(caster,'ANcs',level)
      assert.equal(rockets.record,WC3_ABILITIES[n?'ANc'+n:'ANcs'].levelStats[level-1])
      const plan=castPreview(caster,{...rockets,id:'hero:cast:ANcs',level},frame,dest)
      assert.equal(plan.reach,300)
      assert.equal(plan.circle.radius,[75,86.25,97.5,108.75][n])
      const factory=sim.forCaster(caster,'ANsy',level)
      assert.equal(factory.record,WC3_ABILITIES[n?'ANs'+n:'ANsy'].levelStats[level-1])
      assert.equal(factory.range,187.5)
      assert.equal(castPreview(caster,{...factory,id:'hero:cast:ANsy',level},frame,dest).circle,undefined)
    }
  }
})

test('hovering learned auras is read-only and visible ineligible units do not receive a lock',()=>{
  for (const id of WC_HERO_AURAS) {
    const key='hero:passive:'+id
    const caster={...actor,heroView:{passives:[{id,level:2}]}}
    assert.equal(hoverOrder(key,actor),undefined)
    const plan=castPreview(caster,hoverOrder(key,caster),frame,null,undefined,true)
    assert.equal(plan.circle.radius,337.5)
    assert.equal(plan.circle.center,caster)
  }
  for (const id of ['ANch','ANtm']) {
    assert.equal(usableSpellTarget(actor,action(id),id,frame,{...foe,kind:'wc3_hpea'}),false)
    assert.equal(usableSpellTarget(actor,action(id),id,frame,foe),true)
  }
  assert.equal(castPreview(actor,action('ANfl'),frame,dest,{...foe,heroView:{avatar:true}}).wave,undefined)
})
