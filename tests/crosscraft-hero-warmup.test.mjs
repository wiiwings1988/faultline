import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Mesh} from 'three'
import {HeroWarmup} from '../src/presentation/models/wc3/hero-warmup.mjs'
import {wc3VoicePacks} from '../src/presentation/models/wc3/assets.ts'
import {UnitVoices} from '../src/presentation/voice/index.ts'
import {VoiceChannel} from '../src/platform/voice.ts'

const kind='wc3_Udea', visual=p=>p.team===0 ? 0 : 1
const frame={playerRace:'wc_undead',players:[0,1,3].map(team=>({team,race:'wc_undead'})),
  get entities(){throw Error('hero warmup must not look at units')}}
function fixture() {
  const pool=new HeroWarmup({[kind]:'knight'})
  const holder=new Group(), bodies=[]
  const factory={
    liveBodies:new Set(),
    async load(k){assert.equal(k,kind);return {}},
    create(k,team,e) {
      assert.equal(e.id,undefined)
      const root=new Group(), rig=new Mesh()
      root.add(rig)
      rig.visible=false
      const calls=[]
      const body={factory:this,root,rig,team,entity:e,calls,
        clips:new Map([['walk 1','walk'],['stand 1','idle'],['spell 1','spell'],['cinematic agree one','cinematic']]),
        mixer:{clipAction(clip){calls.push(clip)}},
        dispose(){this.factory.liveBodies.delete(this);this.disposed=true},
      }
      bodies.push(body)
      this.liveBodies.add(body)
      return body
    },
  }
  return {pool,holder,bodies,factory}
}

test('first Death Knight gets the prepared rig and insignia without leaking a placeholder into play',async()=>{
  const {pool,holder,bodies,factory}=fixture()
  const prepared=[]
  pool.prepareEffects(frame,{prepare:items=>prepared.push(...items)})
  assert.deepEqual(prepared,[{kind}])
  const release=await pool.stage(factory,frame,holder,visual)
  assert.deepEqual(bodies.map(b=>b.team),[0,1])
  assert.deepEqual(bodies[0].calls,['walk','idle','spell'])
  assert.equal(factory.liveBodies.size,0)
  assert.equal(holder.children.length,3)
  assert.equal(bodies[0].rig.visible,true)
  assert.equal(bodies[0].rig.frustumCulled,false)
  release(true)
  assert.equal(holder.children.length,0)
  assert.equal(bodies[0].rig.visible,false)
  assert.equal(bodies[0].rig.frustumCulled,true)
  assert.equal(await pool.stage(factory,frame,holder,visual),undefined)
  const owner={kind,id:61,team:0}
  assert.equal(pool.take(kind,0,{...owner,ugcModel:'mod'}),undefined)
  assert.equal(pool.take(kind,0,{...owner,heroView:{polymorph:'wc3_nshe'}}),undefined)
  assert.equal(pool.take(kind,0,owner),bodies[0])
  assert.equal(bodies[0].entity,owner)
  assert.equal(pool.take(kind,0,owner),undefined)
  assert.deepEqual([...factory.liveBodies],[bodies[0]])
  const base=new Group()
  const sign=pool.takeInsignia(owner,base)
  assert.equal(sign.mesh.parent,base)
  assert.equal(pool.takeInsignia(owner,base),undefined)
  pool.dispose()
  assert.equal(bodies[1].disposed,true)
  assert.ok(!bodies[0].disposed)
  sign.dispose()
  bodies[0].dispose()
})

test('no prefetch without a public Undead race, retries after failed compile, releases on teardown',async()=>{
  const {pool,holder,bodies,factory}=fixture()
  for (const other of [{playerRace:'terran'},{playerRace:'wc_undead',rules:'starcraft'},
    {playerRace:'wc_undead',campaign:{missionId:'wc3_ugc:map'}}]) {
    pool.prepareEffects(other,{prepare:()=>assert.fail()})
    assert.equal(await pool.stage(factory,other,holder,visual),undefined)
  }
  const release=await pool.stage(factory,frame,holder,visual)
  release(false)
  assert.ok(bodies.every(b=>b.disposed))
  assert.equal(holder.children.length,0)
  const retry=await pool.stage(factory,frame,holder,visual)
  assert.equal(bodies.length,4)
  pool.dispose()
  retry(true)
  assert.ok(bodies.every(b=>b.disposed))
  assert.equal(factory.liveBodies.size,0)
  assert.equal(holder.children.length,0)
})

test('an Undead seat loads only its Death Knight ready clips, without offering a line',async t=>{
  const prior=wc3VoicePacks[kind]
  wc3VoicePacks[kind]='dk-voice'
  t.after(()=>{if(prior===undefined)delete wc3VoicePacks[kind];else wc3VoicePacks[kind]=prior})
  const packs=[], warmed=[]
  const v=new UnitVoices({},{
    prepare:clips=>warmed.push(clips),play:()=>assert.fail('a staged hero cannot speak'),stop(){},
  },()=>true,{async loadVoiceSet(pack){packs.push(pack);return {ready:['arrival'],attack:['blade']}}})
  const data={tick:0,fx:[],entities:[],winner:null,playerRace:'wc_undead'}
  v.accept({...data,playerRace:'wc_human'},false)
  assert.deepEqual(packs,[])
  v.accept(data,false)
  v.accept({...data,tick:1},true)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(packs,['dk-voice'])
  assert.deepEqual(warmed,[['arrival']])
  v.dispose()
})

test('prefetched ready audio joins the real decode, never creates a source by itself and respects stop',async()=>{
  const voice=new VoiceChannel(),decoded=[],played=[]
  voice.bind({state:'running',decodeAudioData:()=>new Promise(resolve=>decoded.push(resolve)),
    createBufferSource:()=>({connect(){},start(){played.push(true)},stop(){},disconnect(){}})}, {})
  const line='data:audio/flac;base64,AA=='
  voice.prepare(['https://example.invalid/foo','data:audio/wav;base64,',line,line])
  assert.equal(voice.speakingOwner,undefined)
  assert.equal(voice.play(41,line,1),true)
  assert.equal(decoded.length,1)
  voice.stop()
  decoded[0]({})
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(played,[])
  assert.equal(voice.play(42,line,1),true)
  assert.equal(voice.speakingOwner,42)
  assert.deepEqual(played,[true])
  voice.dispose()
})

const byRace={
  wc_human:['Hamg','Hblm','Hmkg','Hpal'],
  wc_orc:['Obla','Ofar','Oshd','Otch'],
  wc_nightelf:['Edem','Ekee','Emoo','Ewar'],
  wc_undead:['Ucrl','Udea','Udre','Ulic'],
}
const allHeroes=Object.values(byRace).flat().map(id=>'wc3_'+id)

test('each participating roster prepares four heroes with separate rigs by visual team',async()=>{
  const packs=Object.fromEntries([...allHeroes,'wc3_Edmm','wc3_Nalc'].map(k=>[k,k]))
  const pool=new HeroWarmup(packs), holder=new Group()
  const players=Object.keys(byRace).map((race,i)=>({race,team:i===0?0:i+2}))
  players.push({race:'wc_human',team:1},{race:'wc_human',team:7})
  const matchup={playerRace:'wc_human',players,get entities(){throw Error('not a public seat')}}
  const expectedEffects=[]
  pool.prepareEffects(matchup,{prepare:rows=>expectedEffects.push(...rows.map(r=>r.kind))})
  assert.deepEqual(expectedEffects.sort(),[...allHeroes].sort())
  const {factory,bodies}=fixture()
  const loaded=[]
  let pending=0, peak=0
  factory.load=async id=>{
    pending++
    peak=Math.max(peak,pending)
    loaded.push(id)
    await new Promise(resolve=>setImmediate(resolve))
    pending--
    return {}
  }
  const release=await pool.stage(factory,matchup,holder,visual)
  assert.deepEqual(loaded.sort(),[...allHeroes].sort())
  assert.ok(peak<=2)
  assert.equal(factory.liveBodies.size,0)
  assert.equal(bodies.length,20)
  release(true)
  assert.equal(holder.children.length,0)
  for(const k of allHeroes) {
    const local=byRace.wc_human.includes(k.slice(4))
    const entity={kind:k,team:local?0:1,id:50,hero:true}
    const body=pool.take(k,entity.team,entity)
    assert.ok(body)
    assert.equal(body.team,entity.team)
    assert.equal(body.entity,entity)
    assert.equal(pool.take(k,entity.team,entity),undefined)
    const sign=pool.takeInsignia(entity,new Group())
    assert.ok(sign)
    sign.dispose()
    if (local) {
      const other=pool.take(k,1,{...entity,team:1,id:51})
      assert.ok(other && body.rig!==other.rig)
      other.dispose()
    }
    body.dispose()
  }
  pool.dispose()
  assert.ok(bodies.every(b=>b.disposed))
})

test('only the two public rosters are requested when no seat list is available',()=>{
  const pool=new HeroWarmup(Object.fromEntries(allHeroes.map(k=>[k,k])))
  const ids=[]
  pool.prepareEffects({playerRace:'wc_orc',aiRace:'wc_nightelf'},{
    prepare:rows=>ids.push(...rows.map(r=>r.kind)),
  })
  assert.deepEqual(ids.sort(),[...byRace.wc_orc,...byRace.wc_nightelf].map(id=>'wc3_'+id).sort())
  pool.dispose()
})

test('preload voices once per public hero, only decode the owned ready lines, never play',async t=>{
  const prior={...wc3VoicePacks}
  for(const k of allHeroes)wc3VoicePacks[k]='voice-'+k
  t.after(()=>{
    for(const k of allHeroes)delete wc3VoicePacks[k]
    Object.assign(wc3VoicePacks,prior)
  })
  const loaded=[],prepared=[]
  const v=new UnitVoices({},{
    prepare:clips=>prepared.push(...clips),play:()=>assert.fail('preparation cannot start playback'),stop(){},
  },()=>true,{async loadVoiceSet(pack){
    loaded.push(pack)
    return {ready:[pack+'-ready'],death:[pack+'-death']}
  }})
  const f={tick:0,fx:[],entities:[],winner:null,playerRace:'wc_nightelf',
    players:[{race:'wc_nightelf'},{race:'wc_orc'},{race:'wc_orc'},{race:'terran'}]}
  v.accept({...f,campaign:{missionId:'wc3_ugc:custom'}},false)
  v.accept({...f,rules:'starcraft'},false)
  assert.equal(loaded.length,0)
  v.accept(f,false)
  v.accept({...f,tick:1},true)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(loaded.sort(),[...byRace.wc_nightelf,...byRace.wc_orc].map(k=>'voice-wc3_'+k).sort())
  assert.deepEqual(prepared.sort(),byRace.wc_nightelf.map(k=>'voice-wc3_'+k+'-ready').sort())
  v.dispose()
})
