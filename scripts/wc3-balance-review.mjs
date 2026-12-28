// One paired sweep. Each job owns a disjoint WC race. Files are exclusive
// so a stopped process can resume at the first missing match without reruns.
// node --experimental-strip-types scripts/wc3-balance-review.mjs <0..3> <run> [--logic]
// --logic labels records by a source manifest. No client build or browser required.
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ,isFactionBase,military} from '../src/domain/shared.ts'
import {isSc2WorkerKind} from '../src/units/sc2-terran.ts'
import {isAltar} from '../src/domain/crosscraft/hero-state.ts'

const wc=['wc_human','wc_orc','wc_undead','wc_nightelf'][Number(process.argv[2])]
const run=process.argv[3]
assert.ok(wc && run && /^[a-zA-Z0-9_-]+$/.test(run))
const logic=process.argv.includes('--logic')
const root=resolve(logic?'.work/round9':'.work/round8',run)
const version=(await readFile(resolve(root,logic?'source-id.txt':'build-id.txt'),'utf8')).trim()
assert.match(version,/^[a-f0-9]{64}$/)
const versionKey=logic?'source':'build'
const out=resolve(root,'matches')
await mkdir(out,{recursive:true})
const seed=19, maxTick=30*60*HZ, map='training'
const sides=['terran','zerg','protoss']
const lines=new Set(['wc3_hbar','wc3_obar','wc3_usep','wc3_eaom','sc2_barracks','sc2_gateway','sc2_spawning_pool'])
const tier2=new Set(['wc3_hkee','wc3_ostr','wc3_unp1','wc3_etoa','sc2_factory','sc2_lair','sc2_cybernetics_core'])
const tier3=new Set(['wc3_hcas','wc3_ofrt','wc3_unp2','wc3_etoe','sc2_starport','sc2_hive',
  'sc2_templar_archive','sc2_dark_shrine','sc2_fleet_beacon','sc2_robotics_bay'])
const round=n=>Math.round(n*100)/100
function record(race,team,start){
  return {race,team,start,gross:0,net:0,secondary:0,peakPop:0,peakArmy:0,peakLevel:0,peakHeroes:0,
    first:{},heroCasts:{},unitCasts:{},injects:0,arrivals:{},losses:{},foodFullSeconds:0,damageReceived:0,
    heroKinds:[],heroLost:0,minute:[]}
}
function runGame(sc,rules,wcSide) {
  const races=wcSide===0?[wc,sc]:[sc,wc]
  const seats=races.map((race,team)=>({team,side:team,slotIndex:1,race,name:race,rules,kind:'ai',aiProfile:'full'}))
  const sim=new Sim('sc2',map,'sc2',races[0],races[1],'full',undefined,seats,'legacy',seed)
  const w=sim.world
  assert.equal(w.rules,rules)
  assert.ok(w.multiSeat && !Object.values(w.cheats).some(Boolean))
  const stats=races.map((race,t)=>record(race,t,{...w.openingSites.get(t)}))
  const arrived=new Set(), heroes=new Set()
  // Ledger tap: the real collector computes upkeep with its own remainder.
  // Sales, refunds, bounties and the opening purse never enter gross income.
  const collect=w.collect.bind(w)
  w.collect=(team,gold,gas)=>{
    const before=w.money[team]
    collect(team,gold,gas)
    const s=stats[team]
    if(s){s.gross+=gold;s.net+=w.money[team]-before;s.secondary+=gas}
  }
  const sample=(team,store)=>{
    const s=stats[team],own=w.actorsForTeam(team)
    const {pop,cap}=w.population(team),live=w.population(team,false).pop
    assert.ok(Number.isFinite(pop) && pop>=live && cap<=(rules==='warcraft'?100:200))
    assert.ok(w.money[team]>=-1e-6 && w.gas[team]>=-1e-6)
    if(w.tick && live>=cap && cap>0)s.foodFullSeconds++
    let army=0,workers=0,working=0,level=0,nHeroes=0,halls=0,xp=0
    for(const a of own){
      if(!a.ready || a.timedLifeMax)continue
      // Larva -> Egg -> Drone/Roach reuses the same id. Count a given
      // form at most once per individual, even across siege/unsiege.
      const appearance=a.id+'/'+a.kind
      if(!arrived.has(appearance)){
        arrived.add(appearance)
        s.first[a.kind]??=w.tick
        s.arrivals[a.kind]=(s.arrivals[a.kind]??0)+1
      }
      if(isFactionBase(a.kind))halls++
      if(isAltar(a.kind))s.first.altar??=w.tick
      if(lines.has(a.kind))s.first.line??=w.tick
      if(tier2.has(a.kind))s.first.tier2??=w.tick
      if(tier3.has(a.kind))s.first.tier3??=w.tick
      if(isSc2WorkerKind(a.kind))workers++
      if(a.harvester?.activelyWorking)working++
      if(a.hero) {
        assert.equal(rules,'warcraft')
        heroes.add(a.id)
        if(!s.heroKinds.includes(a.kind))s.heroKinds.push(a.kind)
        nHeroes++
        const view=w.heroes.snapshot(a,team)
        xp+=view?.xp??0
        level=Math.max(level,view?.level??0)
        s.first.hero??=w.tick
      } else if(military(a) && !D[a.kind].building && a.garrisonId===undefined &&
                !(a.kind==='wc3_ugho' && a.order?.action==='harvest')) {
        army+=D[a.kind].pop
      }
    }
    if(army>0)s.first.army??=w.tick
    if(nHeroes>=2)s.first.secondHero??=w.tick
    if(halls>1)s.first.expansion??=w.tick
    s.peakArmy=Math.max(s.peakArmy,army)
    s.peakPop=Math.max(s.peakPop,pop)
    s.peakLevel=Math.max(s.peakLevel,level)
    s.peakHeroes=Math.max(s.peakHeroes,nHeroes)
    if(store)s.minute.push({tick:w.tick,workers,working,army,live,pop,cap,queued:pop-live,level,xp,nHeroes,halls,
      gross:s.gross,net:s.net,secondary:s.secondary,cash:round(w.money[team]),wood:round(w.gas[team]),
      kills:w.kills[team],foodFullSeconds:s.foodFullSeconds})
  }
  for(const t of [0,1])sample(t,true)
  while(sim.winner===null && w.tick<maxTick){
    sim.step()
    for(const f of w.events){
      const s=stats[f.team]
      if(!s)continue
      if(f.type==='spell' && f.phase==='cast' && (heroes.has(f.shooterId) || w.findAny(f.shooterId)?.hero)){
        s.heroCasts[f.spellId]=(s.heroCasts[f.spellId]??0)+1
      }
      if(f.type==='spell' && f.phase==='cast' && !heroes.has(f.shooterId) && !w.findAny(f.shooterId)?.hero)
        s.unitCasts[f.spellId]=(s.unitCasts[f.spellId]??0)+1
      if(f.type==='ready' && f.style==='queen_inject')s.injects++
      if(f.type==='hit' && f.hitDamage>0) {
        s.first.hit??=w.tick
        s.damageReceived+=f.hitDamage
      }
      if(f.type==='blast' && f.subject) {
        const k=f.subject.kind
        s.losses[k]=(s.losses[k]??0)+1
        if(heroes.has(f.subject.id))s.heroLost++
      }
    }
    if(w.tick%HZ===0)for(const t of [0,1])sample(t,w.tick%(60*HZ)===0)
    sim.flushEvents()
  }
  for(const s of stats){
    s.damageReceived=round(s.damageReceived)
    s.upgrades=[...w.upgrades[s.team]]
    s.kills=w.kills[s.team]
    s.remaining=w.actorsForTeam(s.team).filter(a=>a.hp>0 && D[a.kind].building).map(a=>a.kind)
  }
  assert.ok(!Object.values(w.cheats).some(Boolean))
  if(sim.winner!==null)assert.ok(w.defeatedTeams.has(1-sim.winnerSide) && !w.defeatedTeams.has(sim.winnerSide))
  const result=sim.winnerSide===null?'open':sim.winnerSide===wcSide?'wc':'sc'
  return {[versionKey]:version,seed,map,profile:'full',rules,wc,sc,wcSide,result,winnerSide:sim.winnerSide,
     tick:w.tick,hash:sim.stateHash(),wcStats:stats[wcSide],scStats:stats[1-wcSide]}
}
for(const rules of ['warcraft','starcraft'])for(const sc of sides){
  const pair=[]
  const failedFile=process.argv.slice(4).find(s=>s!=='--logic')
  const failed=failedFile && JSON.parse(await readFile(failedFile,'utf8'))
  if(failed)assert.ok(failed.result==='open' && failed.wc===wc && failed.map===map && failed.seed===seed)
  for(const wcSide of [0,1]){
    if(failed && (failed.wcSide!==wcSide || failed.sc!==sc || failed.rules!==rules))continue
    const key=[wc,sc,rules,wcSide].join('-'),file=resolve(out,key+'.json')
    let row
    try {
      row=JSON.parse(await readFile(file,'utf8'))
      assert.deepEqual([row[versionKey],row.wc,row.sc,row.rules,row.wcSide,row.seed,row.map],[version,wc,sc,rules,wcSide,seed,map])
    } catch(err) {
      if(err.code!=='ENOENT')throw err
      row=runGame(sc,rules,wcSide)
      await writeFile(file,JSON.stringify(row,null,2)+'\n',{flag:'wx'})
    }
    pair.push(row)
    console.log(key,row.result,row.tick/HZ,row.wcStats.peakArmy,row.scStats.peakArmy)
    if(row.result==='open')process.exitCode=1
  }
  if(failed){
    if(failed.rules===rules && failed.sc===sc){
      assert.equal(pair.length,1)
      for(const side of ['wcStats','scStats'])assert.deepEqual(pair[0][side].start,failed[side].start)
    }
    continue
  }
  assert.notDeepEqual(pair[0].wcStats.start,pair[0].scStats.start)
  assert.deepEqual(pair[0].wcStats.start,pair[1].scStats.start)
  assert.deepEqual(pair[1].wcStats.start,pair[0].scStats.start)
}
