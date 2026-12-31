// Focused WC–SC campaign hero scenarios. No browser, builds or suite discovery.
// node scripts/sc-hero-skill-audit.mjs [optional short skill ids...]
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import * as THREE from 'three'
import {WarcraftEffects} from '../src/presentation/stage/wc3-effects/index.mjs'
import {Sim} from '../src/domain/sim.ts'
import {D,HZ,stormRegion} from '../src/domain/shared.ts'
import {distance} from '../src/domain/path.ts'
import {refreshHero,experienceSteps} from '../src/domain/crosscraft/hero-state.ts'
import {campaignSpell,slotId} from '../src/domain/crosscraft/sc-hero-skills.ts'
import {SC_HERO_SPECS} from '../src/units/sc-hero-catalog.ts'
import {spellStyle} from '../src/presentation/stage/wc3-effects/plans.mjs'

// Frozen directly from the approved WC-SC-英雄数值设计-v1 skill table, not
// generated from the runtime. Mana, cooldown, distance, radius, release,
// duration, primary, secondary. The global tunnel has distance 0 in the workbook.
const approved={
  marshal_q:["穿透弹",[75,9,300,24,0.55,0,100,22],[75,9,300,24,0.55,0,165,18],[75,9,300,24,0.55,0,235,14]],
  marshal_w:["时空裂隙",[80,16,245,90,0.4,4,25,15],[80,16,245,90,0.4,5,35,25],[80,16,245,90,0.4,6,45,35]],
  marshal_e:["战术雷达",[0,18,0,360,0,1.5,3,40],[0,14,0,405,0,1.5,4,32],[0,10,0,450,0,1.5,5,24]],
  marshal_r:["休伯利安号",[175,150,300,165,0.6,20,480,2]],
  bastion_q:["破片手雷",[70,9,210,72,0.35,0,85,55],[70,9,210,72,0.35,0,145,90],[70,9,210,72,0.35,0,205,130]],
  bastion_w:["火力全开",[45,18,0,0,0.15,5,30,55],[45,18,0,0,0.15,6,45,45],[45,18,0,0,0.15,7,60,35]],
  bastion_e:["铅弹风暴",[0,0,0,42,0,0,18,3],[0,0,0,48,0,0,30,3],[0,0,0,54,0,0,42,3]],
  bastion_r:["驾驶奥丁",[150,150,0,0,1,35,4,15]],
  shade_q:["狙击",[75,9,300,0,0.8,0,125,85],[75,9,300,0,0.8,0,225,85],[75,9,300,0,0.8,0,320,85]],
  shade_w:["精神支配",[90,25,200,0,0.5,5,2,1],[100,25,200,0,0.5,7,3,1],[110,25,200,0,0.5,9,4,1]],
  shade_e:["幽灵隐形",[15,8,0,0,0.2,0,5,8],[15,6,0,0,0.2,0,4,6],[15,4,0,0,0.2,0,3,4]],
  shade_r:["战术核打击",[200,180,375,135,0.5,4,480,220]],
  cinder_q:["帝国征召",[95,28,75,0,0.5,35,2,175],[95,28,75,0,0.5,35,3,200],[95,28,75,0,0.5,35,4,225]],
  cinder_w:["地裂炮击",[95,16,345,86,0.55,2,2,50],[95,16,345,86,0.55,3,3,55],[95,16,345,86,0.55,4,4,60]],
  cinder_e:["帝国广播",[0,0,0,255,0,0,6,1.5],[0,0,0,255,0,0,10,1.5],[0,0,0,255,0,0,14,1.5]],
  cinder_r:["灵能发射器",[175,165,300,210,0.65,18,550,3]],
  thorn_q:["跳跃打击",[65,10,180,0,0.25,0,85,65],[65,9,205,0,0.25,0,155,65],[65,8,230,0,0.25,0,225,65]],
  thorn_w:["粉碎之握",[90,13,210,68,0.45,1.5,65,0],[90,13,210,68,0.45,2,110,0],[90,13,210,68,0.45,2.5,155,0]],
  thorn_e:["狂怒",[0,0,0,0,0,3,4,5],[0,0,0,0,0,3,6,5],[0,0,0,0,0,3,8,5]],
  thorn_r:["末日浩劫",[175,150,0,150,0.4,1.5,375,210]],
  matron_q:["战地孵化",[85,21,190,0,0.4,30,3,115],[85,21,190,0,0.4,30,4,135],[85,21,190,0,0.4,30,5,155]],
  matron_w:["输血",[65,7,225,0,0.35,0,165,65],[65,7,225,0,0.35,0,300,65],[65,7,225,0,0.35,0,435,65]],
  matron_e:["菌毯肿瘤",[40,18,180,105,0.5,0,1,100],[40,18,180,125,0.5,0,2,130],[40,18,180,145,0.5,0,3,160]],
  matron_r:["深层虫道",[125,65,0,155,0.4,3,18,10]],
  mind_q:["共生体",[65,11,230,0,0.35,8,75,12],[65,11,230,0,0.35,9,125,20],[65,11,230,0,0.35,10,175,28]],
  mind_w:["剧毒巢穴",[55,13,185,70,0.45,3,70,20],[55,13,185,70,0.45,3,120,30],[55,13,185,70,0.45,3,170,40]],
  mind_e:["生物质回收",[0,0,0,240,0,20,12,2],[0,0,0,240,0,20,18,3],[0,0,0,240,0,20,24,4]],
  mind_r:["终极进化",[175,150,205,0,0.6,35,1,35]],
  ram_q:["拖拽",[80,13,195,0,0.45,1.5,60,70],[80,12,220,0,0.45,1.5,110,85],[80,11,245,0,0.45,1.5,160,100]],
  ram_w:["原始治愈",[90,14,0,115,0.45,4,110,40],[90,14,0,115,0.45,4,180,70],[90,14,0,115,0.45,4,250,100]],
  ram_e:["峭壁行者",[0,16,80,0,0,0,5,4],[0,12,80,0,0,0,9,4],[0,8,80,0,0,0,13,4]],
  ram_r:["原始分身",[150,135,0,0,0.45,35,2,55]],
  vow_q:["闪电冲锋",[85,12,150,42,0.3,1.5,55,0.6],[85,12,170,42,0.3,2,95,0.8],[85,12,190,42,0.3,2.5,135,1]],
  vow_w:["星界之风",[95,12,0,135,0.5,0,80,240],[95,12,0,135,0.5,0,130,430],[95,12,0,135,0.5,0,180,650]],
  vow_e:["意志之力",[0,0,0,0,0,0,0.5,1.4],[0,0,0,0,0,0,1,2.8],[0,0,0,0,0,0,1.5,4.2]],
  vow_r:["复苏",[0,240,0,105,0,2,35,60]],
  flicker_q:["闪烁",[45,10,210,0,0.15,0,35,0],[35,7,255,0,0.15,0,35,0],[25,5,300,0,0.15,0,35,0]],
  flicker_w:["暗影之刃",[65,9,55,0,0.25,0,85,30],[65,9,55,0,0.25,0,150,55],[65,9,55,0,0.25,0,215,80]],
  flicker_e:["黑暗圣堂",[0,0,0,0,0,0,7,0],[0,0,0,0,0,0,5,0],[0,0,0,0,0,0,3.5,0]],
  flicker_r:["虚空禁锢",[150,105,240,88,0.45,6,2.5,6]],
  oracle_q:["灵能风暴",[100,11,245,78,0.5,3,16,6],[100,11,245,78,0.5,3,27,6],[100,11,245,78,0.5,3,38,6]],
  oracle_w:["幻象",[70,22,210,0,0.4,20,1,225],[70,22,210,0,0.4,30,2,200],[70,22,210,0,0.4,40,2,150]],
  oracle_e:["反馈",[55,9,210,0,0.35,0,60,45],[55,8,210,0,0.35,0,110,80],[55,7,210,0,0.35,0,160,115]],
  oracle_r:["暮光献祭",[175,150,345,54,0.5,2.5,160,180]],
  weaver_q:["雷霆冲锋",[80,11,170,60,0.3,1.5,55,0.6],[80,11,195,60,0.3,2,95,0.8],[80,11,220,60,0.3,2.5,140,1]],
  weaver_w:["旋风斩",[75,13,0,72,0.25,3,16,6],[75,13,0,72,0.25,3,26,6],[75,13,0,72,0.25,3,36,6]],
  weaver_e:["护盾充能器",[0,50,0,0,0,0,25,60],[0,45,0,0,0,0,40,95],[0,40,0,0,0,0,55,130]],
  weaver_r:["龙骑士再临",[125,100,0,0,0.75,30,210,2.25]],
  bastion_oq:["奥丁弹幕",[70,9,285,82,0.45,2.4,35,4],[70,9,285,82,0.45,2.4,55,4],[70,9,285,82,0.45,2.4,75,4]],
  weaver_dq:["相位重炮",[80,11,255,0,0.45,0,95,0],[80,11,255,0,0.45,0,165,0],[80,11,255,0,0.45,0,240,0]],
  weaver_dw:["范围散射",[75,13,225,85,0.4,0,80,60],[75,13,225,85,0.4,0,130,60],[75,13,225,85,0.4,0,180,60]],
}
const passives=new Set(['marshal_e','bastion_e','cinder_e','thorn_e','mind_e','ram_e','vow_e','vow_r','flicker_e','weaver_e'])
const extras=new Set(['bastion_oq','weaver_dq','weaver_dw'])
const self=new Set(['bastion_w','bastion_r','shade_e','thorn_r','ram_w','ram_r','vow_w','weaver_w','weaver_r'])
const enemy=new Set(['shade_q','shade_w','ram_q','flicker_w','oracle_e','weaver_q','weaver_dq','weaver_dw'])
const ally=new Set(['matron_w','matron_r','mind_q','mind_r','oracle_w'])
const aimOf=k=>passives.has(k)?'passive':self.has(k)?'self':enemy.has(k)?'enemy':ally.has(k)?'ally':'point'
const ticks=sec=>Math.round(sec*HZ)
const approximately=(n,x,why='value',eps=1e-6)=>assert.ok(Math.abs(n-x)<eps,why+' actual '+n+' expected '+x)
const coord=(x=0,y=0)=>({x:530+x,y:710+y})
// Exercise ground-space geometry using the events exactly as filtered by
// Observer. This does not assert texture availability, animation quality or FPS.
function geometry(frame,events,age=.1){
  const scene=new THREE.Scene()
  const poses=new Map(frame.entities.map(e=>[e.id,{e,base:{position:new THREE.Vector3(e.x,0,e.y)}}]))
  const layer=new WarcraftEffects(scene,()=>0,{emitMuzzleFlashLight(){},pulseContinuousLight(){}},null,poses)
  try{
    for(const f of events)layer.spell(f,f.tick/HZ)
    layer.draw(frame.tick/HZ+age)
    let size=0
    for(const batch of layer.b.batches){
      if(!batch.count)continue
      size+=batch.count
      assert.equal(batch.count%3,0)
      assert.ok(batch.count<=batch.cap)
      for(const attr of [batch.pos,batch.rgb])assert.ok(attr.array.subarray(0,batch.count*attr.itemSize).every(Number.isFinite))
    }
    return {size,active:layer.active.length}
  }finally{layer.dispose();assert.equal(scene.children.length,0)}
}

const fixture=(key,rank,report,probe=exercise)=>{
  const [name,...tiers]=approved[key],id='scx_'+key,h='scx_hero_'+key.split('_')[0],race=SC_HERO_SPECS[h].race
  const t=campaignSpell(id,rank),expected=tiers[rank-1]
  assert.equal(t?.name,name)
  assert.deepEqual([t.mana,t.cooldown,t.range,t.radius,t.wind,t.seconds,t.power,t.secondary],expected.map((v,i)=>key==='matron_r'&&i===2?65535:v))
  assert.equal(t.aim,aimOf(key))
  assert.ok(spellStyle(id)?.sc,'missing campaign presentation plan')
  report.name=name
  const seats=[race,'wc_human'].map((r,team)=>({team,side:team,race:r,rules:'warcraft',kind:'human',name:r,aiProfile:'none',slotIndex:1}))
  const sim=new Sim('sc2','training','sc2',race,'wc_human','none',undefined,seats,'legacy',22)
  const w=sim.world
  // Keep the original towns and victory conditions. Clear only this combat
  // corridor and stop idle weapon fire except in explicit attack scenarios.
  for(const b of w.actors){
    if(b.resource?.appearance==='tree'&&b.x<1360&&b.x>200&&b.y>400&&b.y<1020)b.hp=0
  }
  w.refresh()
  const order=(b,action,extra={})=>sim.command({action,ids:[b.id],...extra},b.team)
  const add=(kind,x,y=0,team=1)=>{
    const b=w.add(kind,team,coord(x,y))
    b.cooldown=b.cooldownAir=100000
    if(b.mobile)order(b,'hold')
    return b
  }
  const a=add(h,0,0,0)
  const hero=w.heroes.heroes.get(a.id)
  const frame=(team=0)=>sim.frame(team,{preserveEvents:true})
  const view=(b=a,team=0)=>frame(team).entities.find(e=>e.id===b.id)?.heroView
  const actions=()=>w.heroes.snapshot(a,0).actions
  const learn=(spell,lvl)=>{
    const cmd='hero:learn:'+spell
    const button=actions().find(v=>v.id===cmd)
    assert.ok(button,'missing learn '+spell)
    assert.equal(button.level,lvl)
    assert.ok(!button.disabled,'learn '+spell+' '+button.disabled)
    order(a,'ability',{ability:cmd})
    assert.equal(hero.ranks.get(spell),lvl)
  }
  const level=n=>{hero.level=n;hero.xp=experienceSteps[n-1];hero.points=n-[...hero.ranks.values()].reduce((x,y)=>x+y,0);refreshHero(a,hero)}
  const base=slotId(id)
  for(let j=1;j<=rank;j++){
    const required=key.endsWith('_r')?6:2*j-1
    if(required>1){
      level(required-1)
      assert.ok(actions().find(v=>v.id==='hero:learn:'+base)?.disabled,'skill rank gate')
    }
    level(required)
    learn(base,j)
  }
  if(extras.has(key)){
    level(6)
    learn('scx_'+key.split('_')[0]+'_r',1)
  }
  a.hp=a.maxHp;a.shields=a.maxShields;a.energy=a.maxEnergy
  const spells=(phase,spell=id)=>w.events.filter(q=>q.type==='spell'&&q.spellId===spell&&(!phase||q.phase===phase))
  const records=new Map()
  const step=(n=1)=>{
    for(let i=0;i<n;i++){
      sim.step()
      assert.equal(sim.winner,null,'fixture ended')
      for(const b of w.actors)if(b.lastHitTick===w.tick && b.lastHitDamage>0){
        if(!records.has(b.id))records.set(b.id,[])
        records.get(b.id).push([w.tick,b.lastHitDamage])
      }
    }
  }
  const damage=b=>(records.get(b.id)??[]).reduce((sum,[,d])=>sum+d,0)
  const hit=(b,n,label=b.kind)=>{approximately(damage(b),n,label+' damage');(report.damage??=[]).push([label,damage(b)])}
  const cast=(target,spell=id)=>{
    const s=campaignSpell(spell,spell===id?rank:1)
    const command='hero:cast:'+spell
    const cdKey='hero:cast:'+slotId(spell)
    const button=actions().find(q=>q.id===command)
    assert.ok(button,'missing cast '+spell)
    assert.equal(button.disabled,undefined,button.disabled)
    assert.equal(button.level,s.rank);assert.equal(button.cost,s.mana)
    assert.equal(button.targeting,s.aim==='point'?'point':s.aim==='self'?'instant':'unit')
    w.refresh()
    const at=w.tick
    const mp=a.energy
    order(a,'ability',{ability:command,target:s.aim==='point'?undefined:target?.id,x:target?.x,y:target?.y})
    assert.equal(w.heroes.windupRemaining(a),s.wind,'windup '+spell)
    const delay=ticks(s.wind)
    step(delay-1)
    assert.equal(a.energy,mp,'mana before release')
    assert.ok(!a.abilityCds.has(cdKey),'premature cooldown')
    assert.equal(spells('cast',spell).length,0,'premature cast event')
    step()
    const evt=spells('cast',spell)
    assert.equal(evt.length,1,'missing release '+spell)
    assert.equal(evt[0].tick,at+delay)
    assert.equal(evt[0].seconds,s.seconds)
    assert.equal(evt[0].radius,s.radius)
    if(s.aim==='enemy'||s.aim==='ally')assert.equal(evt[0].targetId,target.id)
    const ui=frame().fx.find(e=>e.id===evt[0].id)
    assert.ok(ui,'observer lost '+spell)
    const pixels=geometry(frame(),[ui])
    assert.ok(pixels.size>0,'no projected cast geometry '+spell)
    ;(report.geometry??=[]).push([spell,pixels.size])
    const cd=a.abilityCds.get(cdKey)??0
    ;(report.cast??=[]).push({spell,tick:w.tick,cost:mp-a.energy,cooldownTicks:cd,point:[evt[0].tx,evt[0].ty]})
    approximately(mp-a.energy,s.mana,'mana at release')
    if(spell!=='scx_shade_e')assert.equal(cd,ticks(s.cooldown)-1,'cooldown after release actor step')
    return evt[0]
  }
  const target=(x=130,y=0,kind='sc2_marine',team=1)=>{
    const b=add(kind,x,y,team)
    b.maxHp=b.hp=5000
    return b
  }
  const live=kind=>w.actors.filter(b=>b.kind===kind&&b.hp>0)
  const rate=b=>w.heroes.attackRate(b)
  const invalid=dest=>{
    const before=a.energy
    w.refresh()
    order(a,'ability',{ability:'hero:cast:'+id,target:dest?.id,x:dest?.x,y:dest?.y})
    assert.equal(a.energy,before)
    assert.equal(w.heroes.casting(a),false,'invalid target accepted')
    assert.equal(spells('cast').length,0)
  }
  if(passives.has(key)){
    assert.ok(!actions().some(o=>o.id==='hero:cast:'+id),'passive got a button')
    invalid(a)
  }
  if(extras.has(key)){
    cast(undefined,'scx_'+key.split('_')[0]+'_r')
    a.energy=a.maxEnergy
    assert.ok(!actions().some(v=>v.id==='hero:cast:'+base))
  }
  const run=()=>probe({level,learn,key,rank,t,a,w,sim,report,hero,id,frame,view,order,step,cast,invalid,target,add,live,spells,damage,hit,rate,records,actions})
  try{run()}finally{
    report.ticks=w.tick
    report.events=spells().map(e=>[e.phase,e.tick,e.radius,e.targetId])
  }
}
function exercise({key,rank,t,a,w,sim,report,hero,id,frame,view,order,step,cast,invalid,target,add,live,spells,damage,hit,rate,records,actions}){
  const x=t.power,y=t.secondary,L=ticks(t.seconds)
  const buffs=(b=a)=>view(b)?.effectMarks??[]
  const cd=()=>a.abilityCds.get('hero:cast:'+slotId(id))
  const impact=n=>assert.equal(spells('hit').length,n,id+' hit events')
  const end=()=>{
    assert.equal(spells('end').length,1,'channel end')
    assert.ok(!spells('end')[0].interrupted)
  }
  const close=()=>order(a,'ability',{ability:'hero:cast:'+id})
  switch(key){
    case 'marshal_q':{
      const b=target(90),c=target(175),d=target(255,70),z=target(140,0,'wc3_Hpal')
      const e=cast(coord(190))
      approximately(e.tx,a.x+t.range,'line endpoint')
      hit(b,x);hit(z,x*(1-y/100)*.7);hit(c,x*(1-y/100)**2);hit(d,0);break
    }
    case 'marshal_w':{
      const b=target(),ally=target(130,42,'sc2_marine',0),z=target(130,-45,'wc3_Hpal'),v=target(150,25,'sc2_viking_fighter')
      const [rb,rf,rz,rv]=[b,ally,z,v].map(rate)
      cast(b);step()
      approximately(rate(b),rb*(1-y/100),'enemy slow')
      approximately(rate(ally),rf*(1-y/100),'allied slow')
      approximately(rate(z),rz-y/200,'hero slow')
      approximately(rate(v),rv,'air exemption')
      approximately(b.speedBonus,1-x/100,'enemy movement slow')
      approximately(ally.speedBonus,1-x/100,'allied movement slow')
      approximately(z.speedBonus,1-x/200,'hero movement slow')
      step(L+3);approximately(rate(b),rb,'slow expired');break
    }
    case 'marshal_e':{
      const bs=Array.from({length:x+2},(_,i)=>target(90+i*34,-20))
      w.refresh()
      for(const b of bs)b.moving=true
      step()
      const samples=view().scRadar
      assert.equal(samples.length,x)
      assert.ok(geometry(frame(),[]).size>0,'missing own radar markers')
      assert.equal(geometry(frame(1),[]).size,0,'leaked radar geometry')
      samples.forEach((s,i)=>assert.ok(Math.abs(s.x-bs[i].x)<=y+1&&Math.abs(s.y-bs[i].y)<=y+1))
      assert.equal(view(a,1)?.scRadar,undefined)
      assert.equal(cd(),ticks(t.cooldown)-1)
      step(L-1);assert.equal(view().scRadar.length,x);step();assert.equal(view().scRadar,undefined)
      break
    }
    case 'marshal_r':{
      cast(coord(190))
      const vessel=live('scx_hyperion')[0]
      assert.ok(vessel.hidden)
      step(ticks(y)-1);assert.ok(vessel.hidden)
      step();assert.equal(vessel.hidden,false)
      const start={x:vessel.x,y:vessel.y}
      assert.equal(vessel.hp,1100);assert.equal(vessel.flying,true)
      assert.equal(view(vessel)?.scForm,'hyperion')
      step(L/2);approximately(distance(start,vessel),x/2,'ship halfway',.01)
      step(L/2+1);assert.equal(live('scx_hyperion').length,0);break
    }
    case 'bastion_q':{
      const b=target(130,0,'wc3_hfoo'),c=target(130,55,'wc3_hfoo'),f=target(110,0,'sc2_viking_fighter'),d=target(165,10,'wc3_hfoo',0)
      cast(b);step(8);hit(b,0);impact(0);step();impact(1);hit(b,x);hit(c,y);hit(f,0);hit(d,0);break
    }
    case 'bastion_w':{
      const r=rate(a)
      cast()
      approximately(rate(a),r+x/100)
      approximately(a.speedBonus,1-y/100)
      step(L-1);assert.ok(buffs().includes('haste'))
      step();approximately(rate(a),r);assert.ok(!buffs().includes('haste'));break
    }
    case 'bastion_e':{
      const b=target(90)
      const near=[[31,0],[0,32],[-31,0],[0,-39]].map(([dx,dy])=>target(90+dx,dy))
      const air=target(106,0,'sc2_viking_fighter')
      a.cooldown=0;w.refresh();order(a,'attack',{target:b.id});step(10)
      assert.ok(damage(b)>0);impact(1)
      assert.equal(near.filter(v=>damage(v)>0).length,y)
      for(const v of near.filter(v=>damage(v)>0))hit(v,damage(b)*x/100)
      hit(air,0);break
    }
    case 'bastion_r':case 'weaver_r':{
      const tank=key==='bastion_r'
      a.hp=a.maxHp*.5;a.shields=a.maxShields*.5
      const old=w.heroes.armorBonus(a)
      cast()
      assert.equal(view().scForm,tank?'odin':'dragoon')
      approximately(a.hp/a.maxHp,.5,'hp retained',.003)
      assert.equal(a.scWeapon.range,tank?235:x)
      approximately(a.scWeapon.damage,D[a.kind].damage+(tank?y:7))
      approximately(a.scWeapon.cd,tank?1.9:y)
      if(tank)approximately(w.heroes.armorBonus(a)-old,x,'armor gain')
      step(L-1);assert.ok(a.scForm);step();assert.equal(a.scForm,undefined)
      assert.equal(a.scWeapon,undefined);approximately(w.heroes.armorBonus(a),old);break
    }
    case 'bastion_oq':{
      const b=target(),z=target(140,15,'sc2_viking_fighter')
      cast(b);step(L-1);impact(y-1);step();end();impact(y);hit(b,x*y);hit(z,0)
      assert.ok(cd()>0);assert.equal(a.scForm,'odin');break
    }
    case 'shade_q':{
      const mech=target(0,120,'sc2_siege_tank'),b=target(180,0,'wc3_Hpal')
      invalid(mech);cast(b);hit(b,.7*x*y/100);hit(mech,0);break
    }
    case 'shade_w':{
      invalid(target(0,100,'wc3_Hpal'))
      invalid(target(-70,-100,'sc2_scv'))
      const b=target(170,0,['wc3_hfoo','wc3_ogru','wc3_hkni'][rank-1])
      cast(b);assert.equal(b.team,0);assert.ok(buffs(b).includes('possession'))
      step(L-1);assert.equal(b.team,0);step();assert.equal(b.team,1);assert.equal(b.scControlOwner,undefined);break
    }
    case 'shade_e':{
      cast();assert.ok(a.concealed)
      const e=a.energy;step(10);approximately(e-a.energy,x/2,'cloak upkeep')
      close();assert.ok(!a.concealed);assert.equal(cd(),ticks(y));step(ticks(y));assert.equal(cd(),undefined);break
    }
    case 'shade_r':{
      const b=target(240),h=target(260,46,'wc3_Hpal'),c=target(310,-40),d=target(60)
      cast(b)
      const red=frame(1).fx.find(o=>o.spellId===id&&o.phase==='cast')
      assert.ok(red);approximately(red.x,b.x,'enemy warning')
      step(L-1);hit(b,0);impact(0);step();end();impact(1);hit(b,x);hit(h,.7*.65*x);hit(c,y);hit(d,0);break
    }
    case 'cinder_q':{
      cast(coord(63,0))
      const soldiers=live('scx_trooper')
      assert.equal(soldiers.length,x)
      for(const u of soldiers){
        assert.equal(u.maxHp,y)
        assert.equal(u.team,0)
        assert.equal(D[u.kind].pop,0)
        assert.equal(u.timedLifeMax,L)
        approximately(u.scWeapon?.damage??D[u.kind].damage,9+rank)
      }
      step(L);assert.equal(live('scx_trooper').length,0);break
    }
    case 'cinder_w':{
      const b=target(),f=target(126,12,'sc2_viking_fighter')
      cast(b);step(L-1);impact(x-1);step();impact(x);hit(b,x*y);hit(f,0);break
    }
    case 'cinder_e':{
      const u=target(100,0,'wc3_hfoo',0),v=target(350,0,'wc3_hfoo',0)
      const base=rate(a),d=rate(u);step(ticks(y))
      approximately(rate(u),d)
      step();approximately(rate(u),d+x/100);approximately(rate(a),base+x/200)
      approximately(rate(v),d);assert.ok(view().auraIds.includes(id))
      assert.ok(geometry(frame(),[]).size>0,'missing active broadcast')
      order(a,'move',coord(0,100));step(4)
      assert.ok(!view().auraIds?.includes(id));approximately(rate(u),d);break
    }
    case 'cinder_r':{
      cast(coord(220))
      const site=live('scx_emitter')[0]
      assert.equal(site.maxHp,x);assert.equal(w.sc2Data.armorOf(site,'damage'),2);step(59);impact(0)
      step();impact(1);assert.equal(live('scx_ling').length,4);assert.equal(live('scx_hunter').length,1)
      step(200);impact(y)
      assert.equal(live('scx_ling').length,12);assert.equal(live('scx_hunter').length,3)
      step(101);assert.equal(live('scx_emitter').length,0);break
    }
    case 'thorn_q':{
      const b=target(134),start={x:a.x,y:a.y}
      cast(b);assert.equal(a.scInTransit,true);step(6);hit(b,0);step();impact(1)
      assert.equal(a.scInTransit,false);hit(b,x);assert.ok(distance(a,start)>65);break
    }
    case 'thorn_w':{
      const b=target(),z=target(130,45,'wc3_Hpal')
      cast(b);assert.ok(w.heroes.stunned(b));assert.ok(!w.heroes.stunned(z))
      step(L-1);assert.ok(w.heroes.stunned(b));step();assert.ok(!w.heroes.stunned(b))
      hit(b,x);hit(z,.7*x);break
    }
    case 'thorn_e':{
      const b=target(48,0,'wc3_hfoo')
      const base=rate(a);w.refresh()
      order(a,'attack',{target:b.id})
      for(let i=0;i<y+1;i++){
        a.cooldown=0
        for(let j=0;j<14 && spells('hit').length===i;j++)step()
        impact(i+1);approximately(rate(a),base+Math.min(y,i+1)*x/100)
      }
      a.cooldown=10000;order(a,'hold')
      step(L-1);approximately(rate(a),base+y*x/100)
      step();approximately(rate(a),base+(y-1)*x/100)
      step(ticks(.5)*(y-1));approximately(rate(a),base);break
    }
    case 'thorn_r':{
      const b=target(70),c=target(125,0,'sc2_viking_fighter'),u=target(185)
      cast();step(L-1);hit(b,0);step();impact(1);end();hit(b,x);hit(c,y);hit(u,0);break
    }
    case 'matron_q':{
      cast(coord(140))
      const pod=live('scx_pod')[0];assert.equal(pod.hp,140)
      step(49);assert.equal(live('scx_ling').length,0)
      step();impact(1)
      const lings=live('scx_ling');assert.equal(lings.length,x)
      for(const u of lings){
        assert.equal(u.maxHp,y);assert.equal(u.timedLifeMax,L)
        approximately(u.scWeapon?.damage??D[u.kind].damage,6+rank)
      }
      step(L);assert.equal(live('scx_ling').length,0);break
    }
    case 'matron_w':{
      const b=target(110,0,'sc2_marine',0)
      b.hp=400;invalid(a)
      const mech=target(0,135,'sc2_siege_tank',0);mech.hp=120;invalid(mech)
      cast(b);approximately(b.hp,400+x);break
    }
    case 'matron_e':{
      cast(coord(140))
      const tumor=live('scx_tumor')[0];assert.equal(tumor.maxHp,y)
      step(39);assert.equal(tumor.scCreepRadius,0)
      step();assert.equal(tumor.scCreepRadius,t.radius)
      step(2*HZ);assert.ok(w.creep.hasCreepAt(tumor.x,tumor.y))
      assert.equal(live('scx_tumor').length,1);break
    }
    case 'matron_r':{
      const home=add('sc2_hatchery',560,0,0)
      const squad=Array.from({length:6},(_,i)=>add('wc3_ogru',-105+i*39,60,0))
      const rest=add('wc3_hfoo',135,60,0),fly=add('sc2_mutalisk',35,80,0)
      invalid(fly)
      cast(home);step(L-1);assert.ok(distance(a,home)>400);step();end();impact(1)
      assert.ok(distance(a,home)<200)
      assert.ok(squad.every(b=>distance(b,home)<220))
      assert.ok(distance(fly,home)>300 && distance(rest,home)>300);break
    }
    case 'mind_q':{
      const b=target(60,0,'wc3_hfoo',0),u=target(150,0,'wc3_hfoo')
      invalid(u);cast(b);assert.equal(b.barrierHp,x)
      assert.ok(buffs(b).includes('symbiote'));assert.ok(geometry(frame(),[]).size>0);order(b,'attack',{target:u.id})
      step(39);hit(u,0);step();impact(1);hit(u,y)
      step(L-40);assert.equal(b.barrierHp,0);assert.ok(!buffs(b).includes('symbiote'))
      hit(u,y*Math.floor(t.seconds/2));break
    }
    case 'mind_w':{
      cast(coord(120))
      const mine=live('scx_mine')[0];assert.equal(mine.maxHp,65)
      step(29);assert.ok(!mine.concealed);step();assert.ok(mine.concealed)
      const b=target(150,0,'wc3_hfoo')
      const rate0=rate(b)
      w.refresh();step();hit(b,x);impact(1)
      assert.equal(live('scx_mine').length,0)
      approximately(b.speedBonus,1-y/100,'mine slow')
      step(L+1);approximately(b.speedBonus,1);approximately(rate(b),rate0);break
    }
    case 'mind_e':{
      const host=add('wc3_hfoo',110,15,0)
      const enemies=Array.from({length:4},(_,i)=>add('wc3_hfoo',115,55+i*32,1))
      w.refresh()
      const max=host.maxHp,base=rate(host)
      for(const b of enemies) {
        b.lastHitTeam=a.team;b.lastHitTick=w.tick+1;b.lastHitSourceId=a.id
        b.accumulateDamage(9999,'impact')
      }
      step();impact(3);assert.equal(host.maxHp,max+3*x)
      approximately(rate(host),base+3*y/100)
      step(L-1);assert.equal(host.maxHp,max+3*x)
      step();assert.equal(host.maxHp,max);approximately(rate(host),base);break
    }
    case 'mind_r':{
      const host=add('sc2_roach',80,0,0)
      invalid(a);invalid(add('wc3_hfoo',0,110,0))
      const max=host.maxHp
      host.hp=max*.5;cast(host)
      assert.equal(view(host).scForm,'brutalisk')
      assert.equal(host.maxHp,1250);assert.equal(host.scWeapon.damage,52)
      approximately(host.hp/host.maxHp,.5,'health fraction',.01)
      step(L-1);assert.equal(host.scForm,'brutalisk')
      step();assert.equal(host.scForm,undefined);assert.equal(host.maxHp,max)
      assert.equal(host.scWeapon,undefined)
      break
    }
    case 'ram_q':{
      const b=target(175,0,'wc3_Hpal')
      invalid(target(80,100,'sc2_viking_fighter'))
      const old={x:b.x,y:b.y}
      cast(b);hit(b,x*.7);assert.ok(w.heroes.stunned(b))
      approximately(distance(old,b),y,'pull')
      step(14);assert.ok(w.heroes.stunned(b));step();assert.ok(!w.heroes.stunned(b));break
    }
    case 'ram_w':{
      const friend=target(70,0,'sc2_marine',0),mech=target(0,100,'sc2_siege_tank',0)
      a.hp=300;friend.hp=mech.hp=100
      const regen=.05*(SC_HERO_SPECS[a.kind].heroAttributes.str+hero.bonuses.str)+.38
      cast();approximately(a.hp,300+x/2);approximately(friend.hp,100+y/2)
      step(L);approximately(a.hp,300+x+4*regen);approximately(friend.hp,100+y);approximately(mech.hp,100)
      break
    }
    case 'ram_e':{
      // Real Ashes ledge, legal return route. Preserve resources/obstacles.
      const seats=['zerg','wc_human'].map((race,team)=>({team,side:team,race,rules:'warcraft',kind:'human',name:race,aiProfile:'none',slotIndex:1}))
      const ledge=new Sim('sc2','ashes','sc2','zerg','wc_human','none',undefined,seats,'legacy',22)
      const aw=ledge.world,source={x:2916,y:996},landing={x:2836,y:996}
      const dh=aw.add('scx_hero_ram',0,source)
      const state=aw.heroes.heroes.get(dh.id)
      state.level=2*rank-1;state.points=state.level;state.xp=experienceSteps[state.level-1];refreshHero(dh,state)
      for(let j=0;j<rank;j++)ledge.command({action:'ability',ability:'hero:learn:'+id,ids:[dh.id]},0)
      assert.equal(state.ranks.get(id),rank)
      aw.tick=3;aw.refresh()
      ledge.command({action:'move',ids:[dh.id],...landing},0)
      ledge.step()
      assert.ok(dh.scInTransit,'cliff jump did not begin')
      assert.equal(dh.abilityCds.get('hero:cast:'+id),ticks(t.cooldown)-1)
      for(let i=0;i<7;i++)ledge.step()
      assert.equal(dh.scInTransit,false)
      assert.ok(distance(dh,landing)<17,'cliff did not land')
      assert.equal(stormRegion('ashes').fieldAt(dh.x,dh.y).bed,0)
      assert.ok(aw.events.some(e=>e.spellId===id&&e.phase==='hit'))
      report.ledge={source,to:{x:dh.x,y:dh.y},map:'ashes',tick:aw.tick}
      a.outOfCombatTicks=0
      step(ticks(y));approximately(a.speedBonus,1,'pre bonus')
      step(2);approximately(a.speedBonus,1+x/100,'hunting speed')
      a.accumulateDamage(7,'impact')
      step(2);approximately(a.speedBonus,1,'recovery reset')
      break
    }
    case 'ram_r':{
      cast();const clones=live(a.kind).filter(b=>b!==a)
      assert.equal(clones.length,x)
      for(const b of clones){
        assert.equal(b.hp,Math.round(a.maxHp*.45))
        assert.equal(b.scWeapon.range,48)
        approximately(b.scWeapon.damage,(D[a.kind].damage+hero.bonuses.str)*y/100,'echo weapon')
        assert.ok(!view(b)?.actions.length)
      }
      step(L);assert.equal(live(a.kind).length,1);break
    }
    case 'vow_q':{
      const b=target(55,0,'wc3_Hpal'),z=target(110),e=target(94,70)
      cast(coord(t.range-1));assert.ok(a.scInTransit);step(7);impact(1)
      assert.ok(!a.scInTransit);hit(b,x*.7);hit(z,x);hit(e,0)
      assert.ok(w.heroes.stunned(b))
      const remain=b.lastHitTick+ticks(y)-w.tick
      step(remain);assert.ok(!w.heroes.stunned(b));break
    }
    case 'vow_w':{
      const group=Array.from({length:5},(_,i)=>target(-90+i*45,48,'sc2_marine',0))
      for(const u of group)u.hp=300
      const distant=target(185,0,'sc2_marine',0);distant.hp=300
      cast();approximately(group.reduce((s,u)=>s+u.hp-300,0),y,'heal total')
      assert.ok(group.every(u=>u.hp<=300+x))
      approximately(distant.hp,300);break
    }
    case 'vow_e':{
      a.outOfCombatTicks=0;a.shields=0;a.hp=200
      step(10);approximately(a.hp,200+x*.5);assert.equal(a.shields,0)
      a.outOfCombatTicks=143;step(5)
      approximately(a.shields,(2.8+y)*.25,'shield regen');break
    }
    case 'vow_r':{
      const b=target(70,0,'wc3_hfoo')
      a.energy=100;a.accumulateDamage(9000,'impact')
      step();impact(1)
      approximately(a.hp,a.maxHp*x/100);approximately(a.shields,a.maxShields*y/100)
      assert.equal(a.energy,100);assert.ok(a.invulnerable);assert.equal(cd(),ticks(t.cooldown))
      assert.ok(distance(a,b)>100)
      step(L-1);assert.ok(a.invulnerable)
      step();assert.ok(!a.invulnerable);break
    }
    case 'flicker_q':{
      invalid(coord(14));cast(coord(t.range-5))
      assert.ok(distance(a,coord(t.range-5))<=35)
      assert.ok(!a.invulnerable);break
    }
    case 'flicker_w':{
      const b=target(48)
      invalid(target(0,150,'sc2_viking_fighter'))
      cast(b);hit(b,x+y);break
    }
    case 'flicker_e':{
      const b=target(58,0,'wc3_hfoo')
      step();assert.ok(a.concealed)
      assert.equal(w.canTarget(1,a),false)
      a.accumulateDamage(5,'impact');step()
      assert.ok(!a.concealed);assert.equal(a.abilityCds.get('scx_shadow'),ticks(x))
      step(ticks(x)-1);assert.ok(!a.concealed);step();assert.ok(a.concealed)
      a.cooldown=0;order(a,'attack',{target:b.id})
      step(4);assert.ok(!a.concealed);break
    }
    case 'flicker_r':{
      const b=target(150,0,'wc3_Hpal')
      const others=Array.from({length:6},(_,i)=>target(150+Math.cos(Math.PI*i/3)*55,Math.sin(Math.PI*i/3)*55,'wc3_hfoo'))
      cast(b);assert.ok(b.invulnerable);assert.ok(buffs(b).includes('prison'));assert.ok(geometry(frame(),[]).size>0)
      assert.equal(others.filter(u=>u.invulnerable).length,y-1)
      b.accumulateDamage(5,'impact');step(ticks(x)-1)
      assert.equal(b.hp,5000);assert.ok(b.invulnerable)
      step();assert.ok(!b.invulnerable);step(L-ticks(x));assert.ok(others.every(u=>!u.invulnerable));break
    }
    case 'oracle_q':{
      const b=target(135,0,'wc3_hfoo'),ally=target(165,30,'wc3_hfoo',0),air=target(130,20,'sc2_viking_fighter')
      cast(b);step(9);impact(0);step(L-9);impact(y)
      for(const u of [b,ally,air])hit(u,x*y);break
    }
    case 'oracle_w':{
      const b=target(120,0,'wc3_hfoo',0)
      invalid(a);cast(b)
      const clones=live(b.kind).filter(v=>v.scIllusion)
      assert.equal(clones.length,x)
      for(const v of clones){
        assert.equal(v.hp,b.hp);approximately(v.scDamageScale,y/100)
        assert.equal(w.heroes.disarmed(v),true)
      }
      step(L);assert.ok(!live(b.kind).some(v=>v.scIllusion));break
    }
    case 'oracle_e':{
      const b=target(150,0,'wc3_Hamg')
      b.energy=b.maxEnergy
      invalid(target())
      cast(b);hit(b,.7*y)
      approximately(b.energy,b.maxEnergy-y,'feedback',.01)
      break
    }
    case 'oracle_r':{
      const b=target(125,0,'wc3_hfoo'),c=target(195,80,'wc3_hfoo')
      const sh=a.shields
      a.shields=15;invalid(b);a.shields=sh;a.outOfCombatTicks=0;cast(b);assert.equal(a.shields,0)
      step(L-1);hit(b,0);step();end();impact(1)
      hit(b,x+Math.min(y,sh*1.2));hit(c,0);break
    }
    case 'weaver_q':{
      const b=target(135,0,'wc3_Hpal')
      invalid(target(0,140,'sc2_viking_fighter'))
      cast(b);step(6);hit(b,0);step();impact(1);hit(b,.7*x)
      assert.ok(w.heroes.stunned(b));step(ticks(y));assert.ok(!w.heroes.stunned(b));break
    }
    case 'weaver_w':{
      const b=target(55,0,'wc3_hfoo'),d=target(130)
      cast();assert.ok(view().spinning);assert.ok(w.heroes.disarmed(a))
      step(L-1);impact(y-1);step();impact(y);hit(b,x*y);hit(d,0);assert.ok(!view().spinning);break
    }
    case 'weaver_e':{
      const before=a.hp
      a.accumulateDamage(a.shields+1,'impact')
      step();impact(1);approximately(a.shields,Math.min(y,a.maxShields*x/100));assert.equal(a.hp,before-1)
      assert.equal(cd(),ticks(t.cooldown));a.accumulateDamage(a.shields+1,'impact')
      step();impact(1);assert.equal(a.shields,0);break
    }
    case 'weaver_dq':case 'weaver_dw':{
      const b=target(150,0,'sc2_viking_fighter'),c=target(150,36,'wc3_hfoo')
      cast(b);hit(b,x);hit(c,x*y/100)
      assert.equal(w.heroes.stunned(b),false)
      assert.equal(a.scForm,'dragoon');assert.ok(cd()>0);break
    }
    default:assert.fail('missing exercise '+key)
  }
}
// Distinct scenarios for variants whose legal targets/conditions conflict with
// the primary setup, including the same skill before and after a form change.
const edgeCases=[
  ['shade_q','target hidden before release',({a,t,w,order,id,spells,target,damage,step})=>{
    const b=target(205,0,'wc3_hfoo')
    w.refresh()
    const mana=a.energy
    order(a,'ability',{ability:'hero:cast:'+id,target:b.id})
    step(ticks(t.wind)-1)
    b.hidden=true
    step(2)
    assert.equal(spells('cast').length,0)
    assert.equal(damage(b),0)
    assert.equal(a.energy,mana)
    assert.equal(a.abilityCds.has('hero:cast:'+id),false)
  }],
  ['oracle_q','stronger overlapping storms',({a,w,id,t,target,add,cast,order,step,spells,hit})=>{
    const low=add(a.kind,0,96,0),b=target(165,0,'wc3_hfoo')
    w.refresh()
    order(low,'ability',{ability:'hero:learn:'+id})
    // Offset the lower-rank storm to force overlap between different ticks.
    order(low,'ability',{ability:'hero:cast:'+id,x:b.x,y:b.y})
    step(3)
    order(a,'ability',{ability:'hero:cast:'+id,x:b.x,y:b.y})
    step(ticks(t.wind+t.seconds))
    assert.equal(spells('cast').length,2)
    assert.equal(spells('hit').length,t.secondary*2)
    hit(b,t.power*t.secondary,'overlap only strongest storm')
  }],
  ['matron_r','destroy exit',({a,add,target,cast,step,spells,t})=>{
    const site=add('sc2_hatchery',560,0,0)
    const origin={x:a.x,y:a.y}
    cast(site);step(5)
    site.accumulateDamage(50000,'impact');step(ticks(t.seconds))
    assert.ok(spells('end').at(-1)?.interrupted)
    assert.equal(spells('hit').length,0)
    assert.ok(distance(a,origin)<40)
  }],
  ['vow_w','mixed shields and life',({a,cast,t})=>{
    a.hp-=34;a.shields=0;a.outOfCombatTicks=0
    cast()
    approximately(a.hp,a.maxHp)
    approximately(a.shields,t.power-34,'shield after healing')
  }],
  ['shade_r','damage budgets',({a,cast,id,w,t,target,step,damage,frame})=>{
    const group=Array.from({length:7},(_,i)=>target(215+Math.cos(i/7*2*Math.PI)*44,Math.sin(i/7*2*Math.PI)*44,'wc3_hfoo'))
    const building=target(315,0,'wc3_hhou')
    cast(coord(215))
    const before=frame(1)
    const marker=before.fx.find(e=>e.spellId===id&&e.phase==='cast')
    assert.ok(geometry(before,[marker]).size>0)
    step(ticks(t.seconds))
    const after=frame(1)
    const hit=after.fx.find(e=>e.spellId===id&&e.phase==='hit')
    assert.ok(geometry(after,[hit]).size>0)
    approximately(group.reduce((n,b)=>n+damage(b),0),2400,'nuke unit budget')
    approximately(damage(building),t.secondary*1.25,'building edge damage')
  }],
  ['flicker_w','hero damage',({target,hit,t,cast})=>{
    const b=target(48,0,'wc3_Hpal')
    cast(b);hit(b,(t.power+t.secondary)*.7)
  }],
  ['flicker_r','immune lock ends',({target,cast,step,view,t})=>{
    const b=target(150,0,'wc3_hfoo')
    cast(b);step(3)
    b.accumulateDamage(140,'impact');step()
    assert.equal(b.hp,b.maxHp)
    step(ticks(t.seconds))
    assert.equal(b.invulnerable,false)
    assert.ok(!view(b)?.effectMarks?.includes('prison'))
    b.accumulateDamage(140,'impact');step()
    assert.ok(b.hp<=b.maxHp-139)
  }],
  ...['bastion_r','weaver_r'].map(key=>[key,'form weapon and movement',({a,w,cast,order,step,target,damage,hero})=>{
    cast()
    const tank=key==='bastion_r'
    const before={x:a.x,y:a.y}
    order(a,'move',coord(0,220))
    step(8)
    approximately(distance(a,before),(tank?86.25:105)*8/HZ,'transformed movement',.02)
    const b=target(173,30,'wc3_hfoo')
    w.refresh()
    order(a,'attack',{target:b.id})
    a.cooldown=0;step(12)
    const min=(tank?18+15:25+7)+hero.bonuses.str
    const max=(tank?24+15:35+7)+hero.bonuses.str
    const equivalent=damage(b)*1.12
    assert.ok(equivalent>=min-.001&&equivalent<=max+.001,'attack amount '+equivalent+' outside '+min+'..'+max)
  }]),
  ['bastion_w','slow walk',({a,cast,order,step,t})=>{
    cast();const p={x:a.x,y:a.y}
    order(a,'move',coord(0,200));step(8)
    approximately(distance(a,p),108.75*(1-t.secondary/100)*8/HZ,'overdrive walk',.02)
  }],
  ['oracle_w','damage multiplier',({cast,live,target,t,step})=>{
    const b=target(90,0,'wc3_hfoo',0)
    cast(b)
    const copy=live(b.kind).find(q=>q.scIllusion)
    const initial=copy.hp
    copy.accumulateDamage(100,'impact');step()
    approximately(initial-copy.hp,t.secondary,'incoming damage to illusion',.02)
  }],
  ['flicker_r','giant immunity',({cast,target,t,w,step})=>{
    const giant=target(150,0,'sc2_ultralisk')
    cast(giant)
    assert.ok(!w.heroes.stunned(giant)&&!giant.invulnerable)
    step(2);approximately(giant.speedBonus,.6,'giant slow')
    step(39);approximately(giant.speedBonus,1,'giant slow recovery')
  }],
  ['shade_r','fog warning',({a,add,target,cast,frame,id,w,step})=>{
    const b=target(310,0,'wc3_hfoo')
    b.sight=100
    w.refresh()
    cast(b)
    assert.equal(w.canTarget(b.team,a),false,'caster should be outside warning fixture vision')
    const f=frame(1).fx.find(e=>e.spellId===id&&e.phase==='cast')
    assert.ok(f,'no remote warning')
    assert.equal(f.shooterId,undefined);assert.equal(f.sourceKind,undefined)
    approximately(f.x,f.tx);approximately(f.y,f.ty)
    step(80)
    const hit=frame(1).fx.find(e=>e.spellId===id&&e.phase==='hit')
    assert.ok(hit);approximately(hit.x,hit.tx)
  }],

  ...['shade_r','matron_r','thorn_r','oracle_r','bastion_oq'].map(key=>[key,'interrupt',({a,t,id,frame,add,order,step,cast,spells,damage,target})=>{
    const u=target(134,0,'wc3_hfoo')
    const dest=key==='matron_r'?add('sc2_hatchery',560,0,0):key==='thorn_r'?undefined:u
    const warning=cast(dest)
    step(3)
    order(a,'stop')
    step()
    const canceled=spells('end')[0]
    assert.equal(canceled?.interrupted,true)
    assert.equal(spells('hit').length,0)
    assert.equal(geometry(frame(),[warning,canceled],.4).active,0,'canceled field retained')
    step(ticks(t.seconds))
    assert.equal(spells('hit').length,0,'impact after cancel')
    assert.equal(damage(u),0)
    assert.ok(a.abilityCds.has('hero:cast:'+slotId(id)))
  }]),
  ['mind_r','air',({a,w,t,add,target,cast,view,step,order,damage})=>{
    const u=add('sc2_mutalisk',80,0,0)
    const b=target(220,0,'wc3_hfoo')
    const base=u.maxHp
    cast(u)
    assert.equal(u.scForm,'leviathan')
    assert.equal(view(u).scForm,'leviathan')
    assert.equal(u.scWeapon.range,180)
    assert.equal(u.scWeapon.damage,45)
    assert.equal(u.maxHp,1000)
    assert.equal(w.sc2Data.armorOf(u),3)
    u.cooldown=0;order(u,'attack',{target:b.id});step(16)
    approximately(damage(b),45*2/(1+.06*2),'leviathan magic vs heavy')
    step(ticks(t.seconds)-16)
    assert.equal(u.scForm,undefined);assert.equal(u.maxHp,base)
  }],
  ['mind_r','ground',({w,add,target,cast,step,order,damage})=>{
    const u=add('sc2_roach',80,0,0)
    cast(u)
    // Isolate the evolved weapon from the roach's ordinary pre-cast attack.
    const b=target(130,0,'wc3_hfoo'),s=target(135,44,'wc3_hfoo')
    w.refresh()
    assert.equal(w.sc2Data.armorOf(u),5)
    u.cooldown=0;order(u,'attack',{target:b.id});step(10)
    approximately(damage(b),52/(1+.06*2),'brutalisk physical vs heavy')
    approximately(damage(s),damage(b)*.3,'brutalisk splash')
    u.accumulateDamage(9999,'impact');step()
    assert.ok(!w.find(u.id),'dead evolution restored original')
  }],
  ['cinder_r','first wave canceled',({cast,live,spells,step})=>{
    cast(coord(180))
    step(15)
    live('scx_emitter')[0].accumulateDamage(9999,'impact')
    step(270)
    assert.equal(spells('hit').length,0)
    assert.equal(live('scx_ling').length+live('scx_hunter').length,0)
  }],
  ['matron_q','destroy egg',({cast,live,step})=>{
    cast(coord(120))
    const egg=live('scx_pod')[0]
    egg.accumulateDamage(9999,'impact');step(60)
    assert.equal(live('scx_ling').length,0)
  }],
  ['bastion_w','shutdown',({a,t,rate,cast,order,id,spells})=>{
    const base=rate(a)
    cast()
    order(a,'ability',{ability:'hero:cast:'+id})
    approximately(rate(a),base)
    assert.equal(spells('end').length,1)
    assert.ok(a.abilityCds.has('hero:cast:'+id))
  }],
  ...['bastion_r','weaver_r'].map(key=>[key,'slot cooldown',({hero,a,order,step,cast,learn,actions,id})=>{
    const slot=key==='bastion_r'?'scx_bastion_q':'scx_weaver_q'
    const next=key==='bastion_r'?'scx_bastion_oq':'scx_weaver_dq'
    learn(slot,1)
    a.abilityCds.set('hero:cast:'+slot,200)
    const event=cast()
    const replacement=actions().find(v=>v.id==='hero:cast:'+next)
    assert.equal(replacement?.disabled,'冷却中')
    approximately(replacement?.cd,(200-event.tick)/HZ)
    assert.ok(!actions().some(v=>v.id==='hero:cast:'+slot))
  }]),
  ['flicker_w','protected target',({cast,target,hit,t})=>{
    const b=target(48)
    target(95,0,'wc3_hfoo')
    cast(b);hit(b,t.power)
  }],
  ['thorn_q','empty landing',({a,t,cast,step,order})=>{
    const p=coord(145)
    cast(p);order(a,'hold',{append:true});step(7);assert.ok(distance(a,p)<2,'empty landing '+JSON.stringify([a.x,a.y,p,a.scInTransit]))
  }],
  ['marshal_r','anti-air',({a,t,cast,step,live,w})=>{
    cast(coord(200));step(41)
    const u=live('scx_hyperion')[0]
    u.accumulateDamage(9999,'impact');step(40)
    assert.ok(!w.find(u.id))
  }],
  ['shade_q','ordinary',({cast,hit,target,t})=>{
    const b=target()
    cast(b);hit(b,t.power)
  }],
  ['oracle_e','drain',({cast,hit,target,t})=>{
    const b=target(150,0,'wc3_hmpr')
    b.energy=b.maxEnergy
    cast(b);hit(b,t.power)
  }],
  ['matron_w','building',({cast,target,invalid,t})=>{
    const b=target(150,0,'sc2_hatchery',0)
    b.hp=250;cast(b)
    approximately(b.hp,250+t.power*.65,'building heal',.3)
  }],
]
const results=[]
const filter=process.argv.slice(2)
for(const [key,[name,...ranks]] of Object.entries(approved)){
  if(filter.length && !filter.includes(key))continue
  for(const [i] of ranks.entries()){
    const row={key,rank:i+1,name,ok:false}
    try{fixture(key,i+1,row);row.ok=true}
    catch(err){row.error=err.stack;console.log(key,i+1,String(err).slice(0,150),err.stack.split('\n').find(s=>s.includes('audit.mjs')))}
    results.push(row)
  }
}
assert.equal(results.length,filter.length?filter.reduce((n,k)=>n+approved[k].length-1,0):129)
const variants=[]
for(const [key,variant,probe] of edgeCases){
  if(filter.length && !filter.includes(key))continue
  const rank=approved[key].length-1
  const row={key,rank,variant,ok:false}
  try{fixture(key,rank,row,probe);row.ok=true}
  catch(err){row.error=err.stack;console.log('variant',key,variant,String(err).slice(0,220),err.stack.split('\n').find(s=>s.includes('audit.mjs')))}
  variants.push(row)
}
const output='.work/campaign-heroes/skills'
mkdirSync(output,{recursive:true})
const ok=results.filter(r=>r.ok).length
const stamp=new Date().toISOString().replaceAll(':','-')
writeFileSync(output+'/'+stamp+'.json',JSON.stringify({ok,total:results.length,filter,results,variants},null,2)+'\n')
console.log(stamp,ok+'/'+results.length)
console.log('variants',variants.filter(v=>v.ok).length+'/'+variants.length)
if(ok!==results.length||variants.some(v=>!v.ok))process.exitCode=1
