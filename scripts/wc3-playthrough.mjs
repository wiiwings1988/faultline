// Offline match review. Uses the shipping lobby, camera, selection and
// command card. The local test clock runs faster between contacts. Neither
// player receives extra resources, levels, visibility or units.
import {chromium} from 'playwright'
import {mkdir,writeFile,appendFile,readFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {D,HZ,trainingCost,mapLayout,siteAllowed,military,isFactionBase,installLocalRegion} from '../src/domain/shared.ts'
import {sc2BuildList,sc2TrainList,FACTIONS,wcEvolutionCost} from '../src/units/sc2-terran.ts'
import {makeLocalRegion} from '../src/domain/field-layout.ts'
import {readWarcraftLayout} from '../src/platform/wc3-map.ts'
import {WC3_UNIT_SPECS as specs} from '../src/units/wc3-catalog.ts'

const plans={
 undead:{index:6,foe:'wc_human',worker:'uaco',altar:'uaod',supply:'uzig',line:'usep',tech:'ugrv',tier:['unpl','unp1','unp2'],hero:'Ulic',
  skills:['AUfn','AUfu','AUfn','AUfu','AUfn','AUdd'],early:'ugho',ranged:'ucry',advanced:'uslh',elite:'uabo',magic:'utod',caster:'unec',gold:5,wood:3},
 human:{index:4,foe:'wc_orc',worker:'hpea',altar:'halt',supply:'hhou',line:'hbar',tech:'hbla',tier:['htow','hkee','hcas'],hero:'Hamg',
  skills:['AHbz','AHwe','AHbz','AHab','AHbz','AHwe'],early:'hfoo',ranged:'hrif',advanced:'hars',elite:'hkni',magic:'hars',caster:'hmpr',gold:11,wood:5},
 orc:{index:5,foe:'wc_nightelf',worker:'opeo',altar:'oalt',supply:'otrb',line:'obar',tech:'ofor',tier:['ogre','ostr','ofrt'],hero:'Ofar',
  skills:['AOsf','AOcl','AOcl','AOsf','AOcl','AOeq'],early:'ogru',ranged:'ohun',advanced:'obea',elite:'orai',magic:'osld',caster:'oshm',gold:11,wood:5},
 nightelf:{index:7,foe:'wc_undead',worker:'ewsp',altar:'eate',supply:'emow',line:'eaom',tech:'edob',tier:['etol','etoa','etoe'],hero:'Ekee',
  skills:['AEer','AEfn','AEer','AEfn','AEer','AEtq'],early:'earc',ranged:'earc',advanced:'eaoe',elite:'edoc',magic:'eaoe',caster:'edry',gold:5,wood:7}
}
const side=process.argv[2]??'undead',plan=plans[side],race='wc_'+side
assert.ok(plan)
const echo=process.argv.includes('--echo')
const opponent=process.argv.find(s=>s.startsWith('--against='))?.split('=')[1]
const rules=process.argv.includes('--sc')?'starcraft':'warcraft'
const wc=rules==='warcraft'
if(opponent){
  assert.ok(['terran','zerg','protoss'].includes(opponent))
  plan.foe=opponent
}
if(!wc){
  // The vent is the secondary resource. Never spend on a disabled altar.
  plan.gold=side==='nightelf'||side==='undead'?3:4
  plan.wood=side==='undead'?3:10
}
const sourceFile=resolve('参考/wc3-placeholder/raw/war3.w3mod:maps/frozenthrone/(2)echoisles.w3x')
if(echo)installLocalRegion(makeLocalRegion(await readWarcraftLayout(await readFile(sourceFile))))
const suffix=process.argv.slice(3).find(arg=>!arg.startsWith('--')) ??
  (opponent?'-'+opponent+'-'+rules:(echo?'-echo':''))
assert.match(suffix,/^[a-zA-Z0-9_-]*$/)
const parent=resolve('.work',process.argv.includes('--round7')?'round7':opponent?'round4':'round3')
await mkdir(parent,{recursive:true})
// Preserve previous runs, including failed attempts and their browser evidence.
let root=join(parent,side+suffix)
try { await mkdir(root) } catch (error) {
  if(error.code!=='EEXIST')throw error
  root+='-'+Date.now()
  await mkdir(root)
}
console.log('Match log',root)
const logfile=join(root,'orders.jsonl')
await writeFile(logfile,'')
const code=id=>'wc3_'+id
const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const xy=p=>({x:Math.round(p.x),y:Math.round(p.y)})
const closest=(list,center)=>list.slice().sort((a,b)=>near(a,center)-near(b,center))[0]
const ready=a=>a.hp>0 && (a.build??1)>=1
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files']})
const page=await browser.newPage({viewport:{width:1360,height:860},reducedMotion:'reduce'})
page.setDefaultTimeout(28000)
const errors=[],notes=[],log=[],shots=new Set(),stats={race,rules,seen:{},enemySpells:{},casts:{},deaths:{},attacks:0,hurt:0,hit:0,peakPop:0,peakUnits:0,level:0,tier:1,heroXP:0,corpse:0,orders:0}
let f,home,enemyHome
page.on('pageerror',e=>{errors.push(e.message);console.error('page',e.message)})
page.on('console',m=>{if(m.type()==='error') {console.error(m.text().slice(0,280));errors.push(m.text().slice(0,190))}})
async function step(ticks){
 const x=await page.evaluate(async n=>{
   const p=window.trainingProbe
   if(n)await p.step(n)
   const v=p.view()
   const entities=v.frame.entities
   const hall=entities.find(e=>e.team===0 && /^wc3_(?:htow|hkee|hcas|ogre|ostr|ofrt|unpl|unp1|unp2|etol|etoa|etoe)$/.test(e.kind))
   const visible=entities.filter(e=>e.kind!=='sc2_mineral'||!hall||Math.hypot(hall.x-e.x,hall.y-e.y)<820)
   return {...v.frame,entities:visible,sel:v.selection.map(e=>e.id),actions:v.actions.map(a=>a.id),mode:v.mode}
 },ticks)
 if(f && ticks && f.winner==null && x.tick===f.tick)throw Error('player clock did not advance '+f.tick)
 f=x
 if(opponent){
   assert.equal(f.rules,rules)
   assert.ok(!f.cheats?.mapRevealed && !f.cheats?.godMode)
   assert.ok(f.cap<=(wc?100:200))
   if(!wc)assert.ok(!f.entities.some(a=>a.hero))
   for(const unit of f.entities)if(unit.team===1&&!stats.seen[unit.kind])stats.seen[unit.kind]=f.tick
 }
 const events=f.fx.filter(e=>['blast','spell','hit','shot','hurt'].includes(e.type))
 if(f.note)notes.push([f.tick,f.note])
 for(const e of events){
   if(e.type==='shot')stats.attacks++
   if(e.type==='hurt')stats.hurt++
   if(e.type==='hit')stats.hit++
   if(e.type==='spell'&&e.phase==='cast'&&e.team===0)stats.casts[e.spellId]=(stats.casts[e.spellId]??0)+1
   if(e.type==='spell'&&e.phase==='cast'&&e.team===1)stats.enemySpells[e.spellId]=(stats.enemySpells[e.spellId]??0)+1
   if(e.type==='blast'){
     const type=e.deathType??'normal'
     stats.deaths[type]=(stats.deaths[type]??0)+1
   }
 }
 stats.corpse=Math.max(stats.corpse,f.corpses?.length??0)
 if(events.length)log.push({tick:f.tick,events})
 return x
}
async function shot(name,settle=140){
 if(shots.has(name))return
 shots.add(name)
 await page.waitForTimeout(settle)
 await page.screenshot({path:join(root,name+'.jpg'),quality:89})
}
async function flush(){
 if(log.length)await appendFile(logfile,log.splice(0).map(x=>JSON.stringify(x)).join('\n')+'\n')
 await writeFile(join(root,'result.json'),JSON.stringify({...stats,notes:[...notes.slice(0,15),...notes.slice(-8)],errors},null,2))
}
const focus=p=>page.evaluate(p=>window.trainingProbe.focus(p),xy(p))
const click=id=>page.locator('[data-action="'+id+'"]:visible').first().click({timeout:6500})
const select=unit=>page.evaluate(id=>window.trainingProbe.select([id]),unit.id)
const own=()=>f.entities.filter(e=>e.team===0 && e.hp>0)
const count=id=>own().filter(e=>e.kind===code(id)).length
const have=id=>own().some(e=>e.kind===code(id))
const at=id=>own().find(e=>e.kind===code(id)&&ready(e))
const idle=a=>a && ready(a) && !a.morphTarget && !a.research && !a.factionJob && !a.queue?.length
const freeWorkers=()=>own().filter(e=>e.kind===code(plan.worker)&&!['build','repair','load'].includes(e.order))
const affordable=(id,reserve=0)=>f.money>=trainingCost(code(id),rules)+reserve && f.gas>=(D[code(id)].gas??0)
function site(id){
 const k=code(id)
 const b=own().filter(a=>D[a.kind].building)
 const source=f.entities.filter(a=>a.resource||a.kind===code('ugol')||a.kind===code('egol'))
 const work=source.filter(p=>near(p,home)<720)
 const forward=Math.atan2(enemyHome.y-home.y,enemyHome.x-home.x)
 const spots=[]
 for (const r of [145,180,217,252,289,327,361,410,470,520]){
   for(let j=0;j<32;j++){
     const a=forward+j*Math.PI/16
     const p=xy({x:home.x+r*Math.cos(a),y:home.y+r*Math.sin(a)})
     if(b.some(e=>near(e,p)<D[k].r+D[e.kind].r+24))continue
     if(!siteAllowed(k,p,f.entities,0,f.map,f.creep,false,f.lingeringSight,f.allyTeams,f.blightZones,f.blight))continue
     const gap=Math.min(...work.map(u=>{
       const ax=u.x-home.x,ay=u.y-home.y
       const t=Math.min(1,Math.max(0,((p.x-home.x)*ax+(p.y-home.y)*ay)/(ax*ax+ay*ay)))
       return Math.hypot(home.x+t*ax-p.x,home.y+t*ay-p.y)
     }))
     const lane=Math.abs(Math.sin(a-forward))*r
     const score=r+Math.max(0,D[k].r+50-gap)*3+(Math.cos(a-forward)>0 && lane<85?120:0)
     spots.push({...p,score})
   }
 }
 return spots.sort((a,b)=>a.score-b.score)[0]
}
async function play(who,actions,point,hit,right=false,append=false){
 const ids=Array.isArray(who)?who.map(e=>e.id):[who.id]
 if(!ids.length)return false
 const result=await page.evaluate(({ids,actions,point,hit,right,append})=>{
   const p=window.trainingProbe
   p.select(ids)
   if (!p.view().selection.length)return 'no selection'
   for (const name of actions) {
     let a=p.view().actions.find(c=>c.id===name)
     for(let i=0;!a&&i<5;i++){
       const more=p.view().actions.find(c=>c.id.startsWith('menu:hero:'))
       if (!more)break
       p.action(more.id)
       a=p.view().actions.find(c=>c.id===name)
     }
     if(!a || a.disabledReason)return a?.disabledReason??'missing '+name
     if(!p.action(name,append))return 'blocked '+name
   }
   if(point)p.target(point,hit,right,append)
   return ''
 },{ids,actions,point:point&&xy(point),hit:hit?.id,right,append})
 log.push({tick:f.tick,ids,actions,at:point&&xy(point),hit:hit?.id,right,append,result})
 if(result){ if(notes.length<100)notes.push([f.tick,result]);return false }
 stats.orders++
 return true
}
const unitOrder=(u,id)=>play(u,[id])
const gather=(u,p)=>play(u,[],p,p,true)
function currentBase(){return own().find(a=>isFactionBase(a.kind))}
const train=(b,k)=>unitOrder(b,'train:'+code(k))
const built=(kind)=>own().filter(u=>u.kind===code(kind)&&ready(u))
const tree=e=>e.resource?.appearance==='tree'
const metal=p=>p.kind==='sc2_geyser'||['wc3_ugol','wc3_egol'].includes(p.kind)
async function build(id,physical=false){
 const p=site(id)
 if (!p)return false
 const group=freeWorkers()
 const builder=closest(group.filter(e=>!e.cargo&&!e.gasCargo),p)??closest(group,p)
 if(!builder)return false
 const menu=sc2BuildList('basic',race,rules).some(e=>e.kind===code(id))?'menu:basic':'menu:advanced'
 if(!physical)return play(builder,[menu,'build:'+code(id)],p)
 await select(builder)
 await focus(p)
 await page.waitForTimeout(170)
 await click(menu)
 await click('build:'+code(id))
 const pos=await page.evaluate(p=>window.trainingProbe.project(p.x,p.y,0),p)
 await page.mouse.click(pos.x,pos.y)
 stats.orders++
 log.push({tick:f.tick,action:'ui-build',id,p,screen:pos})
 return true
}
async function lobby(){
 await page.goto(pathToFileURL(resolve('StarCraft3.html')).href+'?menu=1&test=1&backend=webgl')
 await page.locator('#loading').waitFor({state:'hidden'})
 const button=page.locator('[data-ui-nav="versus"].home-hero-btn')
 const intro=page.locator('[data-craft-enter]:visible')
 const boot=page.locator('.home-boot-gate:visible')
 await button.or(boot).or(intro).first().waitFor()
 if(await boot.count())await boot.click()
 else if(await intro.count())await intro.click()
 const prologue=page.locator('[data-phase="intro"] [data-craft-enter]:visible')
 if(await prologue.count()){
   await page.locator('.main-menu-scene-stage[data-ready="true"]').waitFor({state:'attached',timeout:45000})
   await prologue.click()
 }
 const fallback=page.locator('[data-craft-fallback]:visible')
 await button.or(fallback).first().waitFor({state:'visible',timeout:60000})
 if(await fallback.isVisible())await fallback.click()
 const avatar=page.getByText('使用默认形象',{exact:false})
 if(await avatar.isVisible())await avatar.click()
 await button.click()
 await page.locator('.vs-race-switch').waitFor()
 await page.locator('.vs-stage-note').waitFor({state:'hidden'})
 await page.keyboard.press(String(plan.index))
 await page.waitForFunction(name=>document.querySelector('.vs-identity h2')?.innerText===name,FACTIONS[race])
 const selector=page.locator('[data-match-rules]')
 stats.defaultRule=await selector.inputValue()
 if(stats.defaultRule!==rules)await selector.selectOption(rules)
 await page.locator('.vs-edit-slot[data-slot="1-1"]').click()
 const dialog=page.locator('dialog.vs-seat-editor')
 await dialog.getByRole('group',{name:'种族',exact:true}).getByRole('button',{name:FACTIONS[plan.foe],exact:true}).click()
 await dialog.getByRole('button',{name:'确定',exact:true}).click()
 if(echo){
   await page.locator('.vs-room > input[type=file]').setInputFiles(sourceFile)
   await page.waitForFunction(()=>document.body.innerText.toLowerCase().includes('echoisles'))
 }
 await page.locator('[data-lobby-cmd=launch-match]').click()
 await page.waitForFunction(r=>window.trainingProbe?.view()?.frame.rules===r,rules,{timeout:65000})
 await page.locator('#hud-time:visible').waitFor()
 const start=page.locator('[data-action=start]:visible')
 if(await start.count())await start.first().click()
 await step(0)
 assert.equal(f.playerRace,race)
 assert.equal(f.aiRace,plan.foe)
 if(echo)assert.equal(f.map,'local')
 home=xy(currentBase())
 enemyHome=mapLayout(f.map).homes[1]
 stats.initial=own().map(a=>a.kind)
 stats.opponent=f.aiRace
 stats.map=echo?'Echo Isles':f.map
 stats.initialMoney=[f.money,f.gas]
 console.log('START',race,f.aiRace,f.map,f.tick,stats.defaultRule,stats.initial)
 await step(2*HZ)
 await shot('opening',600)
 const opening=wc?plan.altar:affordable(plan.line)?plan.line:plan.supply
 await build(opening,true)
 await step(3)
 console.log('opening ordered',have(opening),f.note,f.mode)
}


const resources=()=>f.entities.filter(e=>e.hp>0 && e.kind==='sc2_mineral')
const mining=()=>closest(f.entities.filter(e=>metal(e)&&e.reserve>0 &&
  (!['undead','nightelf'].includes(side)||e.team===0)),home)
const friends=()=>own().filter(a=>ready(a)&&military(a)&&!a.uncommandable)
const threats=()=>f.entities.filter(a=>(a.team===1||a.team===9)&&a.hp>0&&!a.invulnerable&&!a.unselectable)
const soldiers=()=>friends().filter(u=>u.kind!=='wc3_ugho'||!woodTeam().includes(u))
const woodTeam=()=>side==='undead'?built('ugho').sort((a,b)=>a.id-b.id).slice(0,plan.wood):[]
const officer=()=>own().find(a=>a.hero)
const buildingSince=new Map()
let lastStudy=-100,lastTrain=-100,lastHQ=-100,lastSupport=-100
let lastArmy=-100,advanceTo,heroWanted=false,marching=false,battleStamp=-100,lastOrder=-100
let lastCast=-100,lastBuild=-100,seenHQ,finishedTier=1
const budget=(a,g)=>f.money>=a&&f.gas>=g
const ignore=new Set()
const scoutTargets=new Map()
const lastSeenStructures=new Map()
async function economy(t){
 const base=currentBase(),pop=f.cap-f.pop,units=own(),hero=officer()
 if (!base)return
 const tier=plan.tier.indexOf(base.kind.slice(4))+1
 if(tier>finishedTier){finishedTier=tier;stats.tier=tier;stats['tier'+tier]=t;console.log('tier',tier,t)}
 const workers=units.filter(a=>a.kind===code(plan.worker))
 const free=freeWorkers()
 const mine=mining()
 if (mine)seenHQ=mine
 const target=mine??seenHQ
 const timber=resources().filter(e=>near(e,home)<770).sort((a,b)=>
   (Number(tree(b))-Number(tree(a)))*(wc?1:-1)*680+near(a,home)-near(b,home))
 const busy=new Set(free.filter(e=>e.order==='harvest').map(a=>a.target))
 const patch=()=>timber.find(e=>!busy.has(e.id))??timber[0]
 const oreCount=free.filter(e=>e.target===target?.id && e.order==='harvest').length
 const loggers=side==='undead'?woodTeam():free.filter(e=>e.order==='harvest' && timber.some(p=>p.id===e.target))
 const desired=side==='undead'?0:Math.min(plan.wood,Math.max(1,Math.floor(free.length*.37)))
 if(t-lastSupport>2){
   lastSupport=t
   let group=[]
   if(!wc){
     const mineHands=free.filter(e=>e.target===target?.id && e.order==='harvest')
     const available=free.filter(a=>a.order!=='return_cargo'&&!a.gasCargo&&!a.cargo&&!mineHands.includes(a))
       .sort((a,b)=>Number(a.order==='harvest')-Number(b.order==='harvest'))
     const send=Math.max(0,Math.min(plan.gold,Math.floor(free.length/3))-mineHands.length)
     if(target)for(const u of available.splice(0,send))await gather(u,target)
     group.push(...available.filter(a=>a.order!=='harvest'),...woodTeam().filter(a=>!['harvest','return_cargo'].includes(a.order)))
   }else if(side==='undead'){
     group=woodTeam().filter(a=>a.order!=='harvest'&&a.order!=='return_cargo')
   }else if(loggers.length<desired && oreCount>=(side==='nightelf'?4:3)){
     const u=free.find(e=>e.target===target?.id&&!e.cargo&&!e.gasCargo)??free.find(e=>e.order==='harvest'&&e.cargo>0)
     if(u)group.push(u)
   }
   const spare=free.filter(e=>!e.order||e.order==='idle'||e.order==='hold')
   if(wc)for(const u of spare.slice(0,3)){
     if(target && oreCount < plan.gold)await gather(u,target)
     else if(side!=='undead')group.push(u)
   }
   for(const u of group){
     const node=patch()
     if(node){busy.add(node.id);await gather(u,node)}
   }
 }
 const altar=at(plan.altar),hasHero=hero || altar?.queue?.some(q=>q===code(plan.hero)) || altar?.factionJob
 const revive=altar?.heroView?.actions.find(x=>x.id.startsWith('hero:revive:'))
 if(wc && !hasHero && idle(altar) && pop>=5){
   if (revive && !revive.disabled) {
     await unitOrder(altar,'ability:'+revive.id)
     return
   }
   if(!revive && !altar.unavailableHeroes?.includes(code(plan.hero))){
     if(!heroWanted) {
       await select(altar); await focus(altar); await click('train:'+code(plan.hero))
       log.push({tick:f.tick,action:'click-train-hero',id:altar.id})
       stats.orders++
       heroWanted=true
       console.log('train hero',t)
     }else await train(altar,plan.hero)
     return
   }
 }
 const underway=units.filter(e=>D[e.kind].building && !ready(e))
 for (const site of underway){
   const previous=buildingSince.get(site.id)
   if(!previous || previous.progress!==site.build)buildingSince.set(site.id,{time:t,progress:site.build})
   if(previous && t-previous.time>32 && t-previous.time<40) {
     if(side==='human' && free.length && site.started!==false)await gather(closest(free,site),site)
     else if(site.started===false && t-previous.time>36)await unitOrder(site,'cancel')
   }
 }
 // Reserve the first guard before adding more workers in a rush matchup.
 if(!wc && workers.length>=6 && at(plan.line) && !soldiers().length && pop>=D[code(plan.early)].pop){
   const line=at(plan.line)
   if(idle(line) && affordable(plan.early))await train(line,plan.early)
   return
 }
 const popNeeded=(pop < (wc?(hasHero?5:6):3) || (f.cap<21 && !have(plan.supply)))&&!underway.some(s=>s.kind===code(plan.supply))&&f.cap<(wc?100:200)
 const haveLine=have(plan.line)
 let wanted
 if(wc && !have(plan.altar))wanted=plan.altar
 else if(popNeeded)wanted=plan.supply
 else if(!haveLine && workers.length>=(side==='undead'?4:5))wanted=plan.line
 else if(!have(plan.tech) && haveLine && (side==='undead'||soldiers().length>=2))wanted=plan.tech
 else if(side==='human' && !have('hlum') && workers.length>=10 && haveLine)wanted='hlum'
 else if(tier>=2 && !have(plan.advanced) && at(plan.tech))wanted=plan.advanced
 else if(tier>=3 && !have(plan.magic) && at(plan.advanced))wanted=plan.magic
 else if(tier>=3 && units.filter(e=>e.kind===code(plan.line)).length<2 && f.money>570)wanted=plan.line
 const drop=async k=>{
   if(t-lastBuild<3||!free.length||underway.length>=3)return false
   if(!affordable(k))return false
   lastBuild=t
   return await build(k)
 }
 if(!wc && !haveLine && wanted===plan.line && workers.length>=6){
   await drop(plan.line)
   return
 }
 if(wanted===plan.supply || wanted===plan.altar || !haveLine && wanted || side==='undead' && wanted===plan.tech){
   if(wanted && await drop(wanted))return
 }
 const needWorkers=workers.length < (wc ?
   (echo&&['human','orc'].includes(side)?7:plan.gold)+(side==='undead'?0:plan.wood) :
   (side==='undead'?10:plan.gold+plan.wood))
 const pendingHero=hasHero||!wc?0:5
 const wantTier=tier<3 && !base.morphTarget && haveLine && (soldiers().length>=3 || t>235)
 const nextTier=plan.tier[tier]
 const price=nextTier && wcEvolutionCost(base.kind,code(nextTier),rules)
 if(wantTier&&idle(base)&&price&&budget(price.cost,price.gas)){
   if(await unitOrder(base,'ability:evolve:'+code(nextTier)))return
 }
 if(needWorkers && (wc || workers.length<6 || soldiers().length || !haveLine) && pop>pendingHero && idle(base) && affordable(plan.worker) && t-lastHQ>4 &&
     (workers.length<(side==='undead'?5:9) || !wantTier || f.gas<130 || f.money>440)){
   lastHQ=t
   if(await train(base,plan.worker))return
 }
 const lines=units.filter(a=>a.kind===code(plan.line)&&idle(a))
 if(side==='undead' && count('ugho')<plan.wood && lines.length && affordable('ugho') && pop>=2+pendingHero) {
   if(await train(lines[0],'ugho'))return
 }
 if(wanted && (wanted===plan.tech || !wantTier || f.gas<160 || f.money>500)) {
    if(await drop(wanted))return
 }
 if(wantTier && price && f.gas>=price.gas-48 && soldiers().length>=3)return
 if(popNeeded && pop<=pendingHero+2)return
 if(t-lastTrain<2)return
 const order=[]
 if(tier>=2 && built(plan.caster).length<3 && at(plan.magic))order.push(plan.caster)
 if(tier>=2 && (tier>=3||side!=='human') && count(plan.elite)<6 && at(plan.advanced))order.push(plan.elite)
 if(at(plan.tech) || side==='nightelf')order.push(plan.ranged)
 if(side!=='undead' || count('ugho')<5)order.push(plan.early)
 for (const id of order){
   const k=code(id)
   if(D[k].pop>pop-pendingHero||!affordable(id)||specs[k].prereq.some(x=>!have(x.slice(4))&&!plan.tier.slice(0,tier).includes(x.slice(4))))continue
   const source=units.find(a=>idle(a)&&sc2TrainList(a.kind).some(s=>s.kind===k))
   if (source && await train(source,id)){lastTrain=t;return}
 }
}
function spells(hero){return hero?.heroView?.actions??[]}
async function tactic(t) {
 const all=soldiers(),foes=threats(),hero=officer()
 const real=foes.filter(e=>e.team===1)
 const structures=real.filter(e=>D[e.kind].building)
 if(opponent){
   for(const b of structures)lastSeenStructures.set(b.id,xy(b))
   for(const [id,p] of lastSeenStructures){
     if(!structures.some(b=>b.id===id)&&all.some(u=>near(u,p)<125))lastSeenStructures.delete(id)
   }
 }
 const close=closest(real,home)
 const combatant=hero??all[0]
 const attackers=all.filter(e=>!D[e.kind].building)
 const danger=close&&near(close,home)<840
 let fighting=foes.find(e=>all.some(a=>near(a,e)<320))
 if(fighting)battleStamp=t
 if(!combatant||!attackers.length)return
 if(hero){
   const hv=hero.heroView??{}
   if((hv.level??0)>stats.level){
     stats.level=hv.level
     stats['level'+hv.level]=t
     console.log('level',t,stats.level,'hp',hero.hp)
   }
   stats.heroXP=Math.max(stats.heroXP,hv.xp??0)
   const list=spells(hero)
   const choose=list.find(a=>a.id==='hero:learn:'+plan.skills[(hv.level??1)-(hv.points??0)] && !a.disabled)??list.find(a=>a.id.startsWith('hero:learn:')&&!a.disabled)
   if(choose && t-lastStudy>1){
     lastStudy=t
     if(!shots.has('skill')){
       await focus(hero); await select(hero)
       await click('ability:'+choose.id)
       stats.orders++
       log.push({tick:f.tick,action:'click-learn',id:choose.id})
       await shot('skill',300)
     }else await unitOrder(hero,'ability:'+choose.id)
     return
   }
   const nearHero=closest(foes,hero)
   const injured=closest(all.filter(e=>e.id!==hero.id && e.hp<(e.maxHp??D[e.kind].hp)*.87),hero)
   const untouchable=hero.castWindup || hero.spell?.startsWith('Channel:') || t-lastCast<(side==='human'?6.5:1.5)
   if(!untouchable && nearHero && near(hero,nearHero)<360){
     let used=false
     const priority=[...new Set(plan.skills)]
     if(side==='human' && !stats.casts.AHwe && stats.casts.AHbz && hero.energy<200)priority.unshift('AHwe')
     for(const id of new Set(priority)){
       const a=list.find(v=>v.id==='hero:cast:'+id)
       if(!a||a.disabled)continue
       let aim=nearHero
       if (id==='AUfu')aim=injured??hero
       if (id==='AEfn')aim=closest(resources().filter(tree),hero)
       if (id==='AEer')aim=closest(foes.filter(e=>!D[e.kind].building && !e.flying),hero)
       if (id==='AOeq')aim=closest(structures,hero)
       if (id==='AEtq' && !injured)continue
       if(!aim|| (a.targeting!=='instant' && near(aim,hero)>(a.range??190)+(a.targeting==='unit'?D[aim.kind].r:0)))continue
       if (!used)await focus(hero)
       const ok=await play(hero,['ability:'+a.id],a.targeting==='instant'?null:aim,a.targeting==='unit'?aim:null,false,used)
       if(!ok)continue
       lastCast=t
       if(used)stats.queued=(stats.queued??0)+1
       if(used||hero.energy < a.cost+40||id==='AEtq')break
       used=true
     }
   }
   const loot=list.find(a=>a.id.startsWith('hero:loot:')&&!a.disabled)
   if (loot && !untouchable && t-lastCast>2)await unitOrder(hero,'ability:'+loot.id)
 }
 if (t-lastArmy < 5)return
 lastArmy=t
 const support=attackers.filter(e=>!e.castWindup && !e.spell?.startsWith('Channel:') && (!e.hero||t-lastCast>6))
 if(!support.length)return
 const front=closest(support,enemyHome)
 if(!marching && ((!wc && (attackers.length>=11 || t>585)) || (finishedTier===3 && attackers.length>=10) || (t>880 && attackers.length>7) || t>1120)){
   marching=true;stats.pushAt=t;console.log('march',t,attackers.length)
 }
 if(danger && !marching)advanceTo=close
 else if(marching)advanceTo=closest(structures,front)??enemyHome
 else if(attackers.length>=4 && hero){
   const points=f.entities.filter(e=>e.kind==='sc2_geyser' && near(e,home)>830 && near(e,home)<2600)
     .sort((a,b)=>near(a,home)-near(b,home))
   const way=points.find(p=>!ignore.has(p.id))
   if(way){
     advanceTo=way
     if(near(hero,way)<115 && !fighting){ignore.add(way.id)}
   }else advanceTo={x:home.x-236,y:home.y-164}
 }else advanceTo=echo?{x:home.x+148,y:home.y+165}:{x:home.x-196,y:home.y-136}
 if(opponent && marching && !structures.length){
   // Search previously sighted buildings first, then scout public deposits.
   // Re-selecting the home as soon as the army moved away caused oscillation.
   const points=[enemyHome,...f.entities.filter(e=>e.kind==='sc2_geyser' && near(e,home)>720)]
   const key=p=>p.x+','+p.y
   for(const p of points)if(support.some(a=>near(a,p)<235))scoutTargets.set(key(p),t)
   const score=p=>(scoutTargets.get(key(p))??-300)+near(p,enemyHome)/75
   advanceTo=closest([...lastSeenStructures.values()],front)??points.sort((a,b)=>score(a)-score(b))[0]
 }else if(marching && near(front,enemyHome)<495 && !structures.length && !fighting){
   const unexplored=f.entities.filter(e=>e.kind==='sc2_geyser'&&near(e,enemyHome)>735)
   advanceTo=unexplored[Math.floor(t/48)%unexplored.length]??enemyHome
 }
 const dest=advanceTo
 const rally=support.filter(e=>near(e,dest)>112 && (!e.target || !foes.some(z=>z.id===e.target)) &&
      (e.order!=='advance' || t-lastOrder>28 || danger))
 if(rally.length){
   if (await play(rally,['advance'],dest))lastOrder=t
 }
}
async function playGame(){
 await lobby()
 let snapshot=-100,lastDirection=-100,firstAttack=false
 let samples=0,lastReport=-100,contactUntil=0,casualtyUntil=0
 const end=40*60
 for(let turn=0;turn<2200 && f.tick<end*HZ && f.winner==null;turn++){
   const t=f.tick/HZ
   const troops=soldiers(),enemies=threats()
   const hero=officer()
   stats.peakPop=Math.max(stats.peakPop,f.pop)
   stats.peakUnits=Math.max(stats.peakUnits,troops.length)
   stats.lastTick=f.tick
   const target=closest(enemies,hero??currentBase()??home)
   if(target && t-lastDirection>=5 && troops.some(a=>near(a,target)<400)){
     lastDirection=t
     await focus(target)
     if(!firstAttack){firstAttack=true;contactUntil=t+4;stats.engaged=t}
   }
   if(t-lastReport>=45){
     lastReport=t
     const p=troops[0]??currentBase()??home
     const record={time:Math.floor(t),money:Math.floor(f.money),wood:Math.floor(f.gas),incomeTenths:f.goldIncomeTenths??10,pop:f.pop,cap:f.cap,army:troops.length,
      tier:stats.tier,workers:freeWorkers().length,hero:hero?.heroView?.level??0,x:Math.round(p.x),y:Math.round(p.y),kills:f.kills,
      structures:own().filter(a=>D[a.kind].building).map(a=>a.kind.slice(4)+(a.build<1?'*':'')),enemy:enemies.length}
     log.push({...record,crew:[...freeWorkers(),...woodTeam()].map(a=>[a.id,a.kind,a.order,a.target,Math.round(a.x),Math.round(a.y),a.gasCargo??0,a.cargo??0])})
     console.log(JSON.stringify(record))
     await flush()
   }
   if(!shots.has('economy') && t>95) {await focus(home);await shot('economy',200)}
   const active=f.fx.find(e=>e.type==='spell'&&e.team===0&&e.phase==='cast')
   if(active && active.spellId!=='Ambt' && !shots.has('spell')){
     await focus(active)
     await shot('spell',140)
     contactUntil=t+2
   }
   if(opponent&&!shots.has('cross')){
     const clash=threats().filter(a=>a.team===1).find(e=>troops.some(a=>near(a,e)<300))
     if(clash){await focus(clash);await shot('cross');stats.clashTick=f.tick;contactUntil=t+3}
   }
   if(opponent&&!shots.has('enemy-loss')){
     const dead=f.fx.find(e=>e.type==='blast'&&e.team===1&&e.subject&&!D[e.subject.kind]?.building)
     if(dead){await focus(dead);await shot('enemy-loss');stats.enemyLossTick=f.tick}
   }
   const loss=f.fx.find(e=>e.type==='blast'&&e.subject?.kind?.startsWith('wc3_') && !D[e.subject.kind].building)
   if(loss && !shots.has('loss')){
     await focus(loss)
     await shot('loss',120);casualtyUntil=t+4;stats.firstDeath=t
   }
   if(stats.tier===3&&target&&troops.some(u=>near(u,target)<325)){
     stats.lateFight=true
     stats.maxContact=Math.max(stats.maxContact??0,troops.filter(a=>enemies.some(e=>near(a,e)<402)).length)
     if(troops.length>6&&!shots.has('late')){await focus(target);await shot('late',220);contactUntil=t+3}
   }
   if (t-snapshot>=3.5){snapshot=t;await economy(t)}
   await tactic(t)
   const nearFight=t-battleStamp<4
   const detailed=t<contactUntil||t<casualtyUntil
   if(detailed){
     samples++
     if (casualtyUntil>t && !shots.has('falling') && t>=stats.firstDeath+.55)await shot('falling')
     if (casualtyUntil>t && !shots.has('fallen') && t>=stats.firstDeath+1.75)await shot('fallen')
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
     log.push({tick:f.tick,action:'observe',wounded:troops.filter(a=>a.hp<(a.maxHp??D[a.kind].hp)).map(a=>[a.id,a.kind,a.hp,a.order]),
       corpses:f.corpses?.map(c=>[c.id,c.kind,c.created,c.until])})
   }
   if(casualtyUntil&&t>=casualtyUntil)await shot('remains')
   const windup=own().find(e=>e.castWindup>0)
   if(windup){
     stats.windupSamples=(stats.windupSamples??0)+1
     if(!shots.has('windup')){await focus(windup);await shot('windup')}
   }
   const releaseClose=t-lastCast<1.5 && !!hero
   const delta=releaseClose?3:detailed?4:opponent?(nearFight?90:t<180?104:179):nearFight?28:t<180?78:135
   await step(delta)
 }
 stats.finished=f.winner!=null
 stats.winner=f.winner
 stats.side=f.winnerSide
 stats.kills=f.kills;stats.tick=f.tick;stats.samples=samples
 stats.resources=[f.money,f.gas]
 await shot('end',500)
 await flush()
 console.log('RESULT',stats,errors.slice(-2))
 assert.ok(stats.finished,'did not reach natural result')
 assert.deepEqual(errors,[])
}
try { await playGame() }catch(e){
 console.error('FAILED',e.stack?.slice(0,900))
 if (f)console.log('last',f.tick,f.mode,f.actions,f.note,notes.slice(-4))
 await shot('error').catch(()=>{})
 await flush();process.exitCode=1
} finally {await browser.close()}

