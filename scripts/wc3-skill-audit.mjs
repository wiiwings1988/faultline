// Run with node --experimental-strip-types scripts/wc3-skill-audit.mjs [--markdown].
import {advanceRelease} from './wc3-release.mjs'
// Each probe has an isolated, real World. Position and tech are prearranged;
// skill points, casts, target validation, cooldowns and effects use shipping code.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {World} from '../src/domain/world.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Movement} from '../src/domain/movement.ts'
import {Observer} from '../src/domain/observer.ts'
import {controls} from '../src/application/actions.ts'
import {D,HZ,NEUTRAL_TEAM} from '../src/domain/shared.ts'
import {WC3_ABILITIES,WC3_DEPENDENCIES,WC3_ROSTERS,WC3_UNIT_SPECS} from '../src/units/wc3-catalog.ts'
import {talent,unitAbilities} from '../src/domain/crosscraft/abilities.ts'

const factions = {wc_human:'人族',wc_orc:'兽人',wc_undead:'亡灵',wc_nightelf:'暗夜精灵',neutral:'中立'}
const unitName = kind => WC3_UNIT_SPECS[kind]?.name ?? D[kind]?.name
const about = n => Number(n.toFixed(2))
const attackingAir = new Set(['Amls','Auco','Aweb'])
const vsBuildings = new Set(['AOeq','Aclf'])
const passiveOnly = new Set(['AHab','AHad','AHbh','AOae','AOcr','AOre','AEev','AEah','AEar',
  'AUav','AUau','AUts','ANdb','ANca','ANeg'])

function scenario(kind,id,rank) {
  const race = WC3_UNIT_SPECS[kind].race ?? 'terran'
  const seats = [race,'wc_human'].map((race,team)=>({
    team,side:team,slotIndex:1,kind:'human',rules:'warcraft',name:race,aiProfile:'none',race,
  }))
  const w = new World('training','sc2','sc2',race,'wc_human','04A',seats)
  const engine = new Sc2Engine(w,new Movement(w))
  const view = new Observer()
  const s = talent(id,rank)
  assert.ok(s,'缺少技能定义')
  if (s.requires) {
    w.upgrades[0].add(s.requires.split('_')[0])
    w.upgrades[0].add(s.requires)
  }
  const add = (kind,x=850,y=710,team=0) => w.add(kind,team,{x,y})
  const cast = (a,spell,at) => engine.issue({
    action:'ability',ability:'hero:cast:'+spell,ids:[a.id],target:at?.id,x:at?.x,y:at?.y,
  },a.team)
  const step = ticks => {
    for (let n=0;n<ticks;n++) {
      w.tick++
      w.heroes.step()
    }
  }
  const count = k => w.actors.filter(a=>a.kind===k && a.hp>0).length
  const frame = () => view.frame(w,0,{preserveEvents:true})
  const button = (actor,ability) => {
    const f=frame()
    const e=f.entities.find(entity=>entity.id===actor.id)
    assert.ok(e,'施法者不在己方快照')
    for (let i=0;i<6;i++) {
      const mode=i?'menu:hero:'+i:''
      const deck=controls([e],'sc2','sc2',mode,f.entities,f.upgrades,'grid',undefined,f.cheats,undefined,0)
      const action=deck.find(c=>c.id==='ability:'+ability)
      if (action) return action
      if (!deck.some(c=>c.id.startsWith('menu:hero:'))) break
    }
  }
  w.money[0]=w.gas[0]=5000
  const hall=add('wc3_hkee',570,650)
  const caster=add(kind,800,710)
  if (caster.hero && WC3_DEPENDENCIES[kind].heroAbilities.includes(id)) {
    const required = WC3_ABILITIES[id].reqLevel === 6 ? 6 : 2*rank-1
    // XP is credited by the real onDeath path. Kills here cannot create corpses.
    for (let i=0;i<60 && w.heroes.snapshot(caster,0).level<required;i++) {
      const victim=add('sc2_battlecruiser',880,690,1)
      w.heroes.creditHit(caster,victim)
      victim.hp=0
      w.heroes.onDeath(victim)
    }
    for (let n=0;n<rank;n++) {
      const key='hero:learn:'+id
      const learn=button(caster,key)
      assert.ok(learn,'没有技能加点按钮')
      assert.ok(!learn.disabledReason,learn.disabledReason)
      engine.issue({ids:[caster.id],action:'ability',ability:key},0)
    }
    assert.equal(w.heroes.snapshot(caster,0).points,w.heroes.snapshot(caster,0).level-rank)
  }
  const allyKind = id==='Aco2' ? 'wc3_ehip' : id==='Aco3' ? 'wc3_earc' :
    id==='AUdc'||id==='AUdp'||id==='AUdr' ? 'wc3_uabo' :
    id==='AHhb'||id==='AOhw' ? 'wc3_otau' :
    id==='Asac' || id==='Auns' ? 'wc3_uaco' : id==='Amic' ? 'wc3_hpea' : 'wc3_hmpr'
  const friend=add(allyKind,815,756)
  const victimKind=attackingAir.has(id)?'sc2_mutalisk':vsBuildings.has(id)?'wc3_hgtw':'wc3_oshm'
  const enemy=add(victimKind,848,710,1)
  const second=add('wc3_ogru',865,730,1)
  if (id==='Adev') enemy.x=835
  if (id==='ANch' || id==='ANtm' || id==='Aps2') enemy.x=873
  if (id==='AOeq' || id==='Aclf') enemy.x=910
  if (id==='Acmg' || s.effect==='dispel') enemy.timedLifeTicks=enemy.timedLifeMax=30*HZ
  if (id==='Asps') {
    const buff=add('wc3_hmpr',905,760,1)
    w.upgrades[1].add('Rhpt_2')
    cast(buff,'Ainf',enemy)
    advanceRelease(w,buff,'Ainf')
    assert.ok(w.heroes.armorBonus(enemy)>0)
  }
  if (id==='Aeat') caster.uprooted=true
  if (id==='Ashm') w.moonUntil=100*HZ
  if (id==='Abur') caster.burrowed=kind==='wc3_ucrm'
  caster.hp=Math.round(.55*caster.maxHp)
  friend.hp=Math.round(.5*friend.maxHp)
  friend.energy=0
  enemy.energy=enemy.maxEnergy
  caster.energy=caster.maxEnergy
  if (['AHdr','AUdr','Aabs','Advm'].includes(id)) caster.energy=Math.round(caster.maxEnergy*.5)
  if (id==='Aabs') friend.energy=100
  if (id==='AHab') friend.energy=0
  if (id==='AUdc' || id==='AHhb') friend.hp=70
  if (id==='Auhf') friend.focus=enemy.id
  let tree
  if (['Agra','Aeat','AEfn','Aesn'].includes(id)) {
    tree=add('sc2_mineral',890,680,NEUTRAL_TEAM)
    tree.resource={id:tree.id,x:tree.x,y:tree.y,radius:12,appearance:'tree',shape:'scatter',role:'secondary',capacity:50}
    tree.invulnerable=true
    tree.hp=tree.maxHp=50
    if (id==='AEfn') {
      for (let j=1;j<=3;j++) {
        const extra = add('sc2_mineral',tree.x + (j%2)*32,tree.y-Math.floor(j/2)*32,NEUTRAL_TEAM)
        extra.resource={...tree.resource,id:extra.id,x:extra.x,y:extra.y}
        extra.invulnerable=true
        extra.hp=extra.maxHp=50
      }
    }
  }
  if (['Acan','Acn2','Arai','Aast','AUcb','AUan','AHre','Avng','Amel','Amed'].includes(id)) {
    const corpse=add('wc3_otau')
    corpse.hp=0
    w.heroes.onDeath(corpse)
    if (id==='Amed') cast(caster,'Amel')
  }
  let at=enemy
  if (s.aim==='self') at=caster
  if (s.aim==='ally'||id==='AHhb'||id==='AUdc'||id==='Auhf') at=friend
  if (id==='AHmt') at=hall
  if (id==='Alam') at=add('wc3_usap',865)
  if (id==='Auns') at=add('wc3_uzig',890)
  if (id==='ANhs') at=friend
  if (id==='AEbl') at={x:930,y:600}
  if (tree) at=tree
  w.refresh()
  w.events.length=0
  return {w,engine,add,step,caster,friend,enemy,second,at,tree,s,cast,count,button,frame}
}

function checkPassive(ctx,id) {
  const {w,caster:a,friend:b,enemy:e,second,step,count}=ctx
  const H=w.heroes
  const beforeSpeed=b.speedBonus
  const beforeHp=b.hp
  step(HZ)
  if (id==='AHab' && b.energy>0) return '友军回蓝 '+about(b.energy)
  if (id==='AHad' && H.armorBonus(b)>0) return '友军护甲 +'+H.armorBonus(b)
  if (id==='AOae' && b.speedBonus>beforeSpeed && H.attackRate(b)>1) return '友军移速与攻速提升'
  if (id==='AEar' && H.attackBonus(b)>0) return '远程友军攻击 +'+about(H.attackBonus(b))
  if (id==='AUau' && b.speedBonus>beforeSpeed && b.hp>beforeHp) return '友军移速与回血提升'
  if (id==='ANeg' && H.attackBonus(a)>0 && a.speedBonus>1) return '攻击和移动强化'
  if (id==='AOre') {
    a.hp=0
    H.onDeath(a)
    step(5*HZ)
    if (count(a.kind)===1) return '阵亡后自动重生'
  }
  if (id==='AUav') {
    const melee=ctx.add('wc3_ogru',745)
    melee.hp-=100
    step(HZ)
    const before = melee.hp
    e.accumulateDamage(50,'impact')
    H.onHit(melee,e,50,'normal',true)
    if (melee.hp>before) return '近战吸血 '+about(melee.hp-before)
  }
  if (['AUts','AEah'].includes(id)) {
    const defender=id==='AUts'?a:b
    defender.accumulateDamage(50,'impact')
    H.onHit(e,defender,50,'normal',true)
    if (e.damage>0) return '近战反伤 '+about(e.damage)
  }
  if (id==='ANca') {
    e.accumulateDamage(50,'impact')
    H.onHit(a,e,50,'normal',true)
    if (second.damage>0) return '邻近单位受伤 '+about(second.damage)
  }
  if (['AHbh','AOcr','ANdb','AEev'].includes(id)) {
    const dodge = id==='AEev'
    const source=dodge ? e : a
    const foe=dodge ? a : e
    for (let n=0;n<120;n++) {
      w.tick++
      foe.damage=0
      foe.accumulateDamage(10,'impact')
      H.onHit(source,foe,10,'normal',true)
      if (dodge && foe.damage===0) return '触发闪避'
      if (id==='AHbh' && H.stunned(foe)) return '触发猛击眩晕'
      if (foe.damage>10) return '暴击伤害 '+about(foe.damage)
    }
  }
  assert.fail('被动未产生预期效果 '+id)
}

function checkActive(ctx,id,rank,onFrame) {
  const {w,step,caster:a,friend:b,enemy:e,at,tree,s,cast,count,button}=ctx
  const H=w.heroes
  const key='hero:cast:'+id
  const action=button(a,key)
  assert.ok(action,'没有施法按钮')
  assert.ok(!action.disabledReason,action.disabledReason)
  const was = {energy:a.energy,hp:a.hp,x:a.x,friend:b.hp,armor:H.armorBonus(a),money:w.money[0],
    friendEnergy:b.energy,enemyEnergy:e.energy,speed:a.speedBonus,attack:H.attackBonus(a),
    attackRate:H.attackRate(a),enemyArmor:H.armorBonus(e),actors:w.actors.length}
  cast(a,id,at)
  advanceRelease(w,a,id)
  const event=w.events.find(f=>f.type==='spell' && f.phase==='cast' && f.spellId===id && f.shooterId===a.id)
  assert.ok(event,'无施法事件 '+(w.note??''))
  const frame = ctx.frame()
  assert.ok(frame.fx.some(e=>e.type==='spell' && e.id===event.id),'己方快照缺少施法事件')
  for(const n of [event.x,event.y,event.tx,event.ty,event.radius,event.seconds]) assert.ok(Number.isFinite(n),'事件坐标或时间缺失')
  if (['enemy','ally','either'].includes(s.aim)) assert.equal(event.targetId,at.id)
  assert.ok(a.abilityCds.has(key),'没有冷却状态')
  if (id==='Advm') assert.equal(a.energy,was.energy + 75)
  else if (id==='Aave') assert.equal(a.energy,0)
  else if (id==='Acmg') assert.equal(a.energy,was.energy-Math.ceil(e.hp*.45))
  else if (!['Ambt','Aabs','AUdr'].includes(id)) {
    assert.equal(a.energy,was.energy-s.mana,'施法消耗有误')
  }
  if (id==='ANst') {
    step(46)
    const hits=ctx.frame().fx.filter(e=>e.spellId===id && e.phase==='hit')
    assert.ok(hits.some(e=>e.missileIndex===0),'首头蜥蜴未与目标碰撞')
    assert.equal(new Set(hits.map(e=>e.missileIndex)).size,hits.length)
    frame.fx=[...frame.fx,...hits]
  }
  onFrame?.({kind:ctx.kind,id,rank,frame,hero:ctx.hero,casterId:a.id,phase:'cast'})
  const created = () => w.actors.slice(was.actors).filter(u=>u.team===0&&u.hp>0)
  const newName = () => created().map(x=>unitName(x.kind)).join('、')
  const hpGain = () => about(a.hp-was.hp)
  const allyGain = () => about(b.hp-was.friend)
  const shape = target => H.snapshot(target,0)
  const tick = () => step(HZ)
  switch(id) {
    case 'AHbn': if (H.disarmed(e) && !H.stunned(e)) return '目标虚灵化'; break
    case 'AHdr': tick(); if (e.energy<was.enemyEnergy && a.energy>was.energy-s.mana) return '每秒虹吸 '+about(was.enemyEnergy-e.energy); break
    case 'AOvd': if (b.invulnerable && !a.invulnerable) return '友军无敌，施法者可受击'; break
    case 'AEfn': assert.equal(count('wc3_efon'),s.power); return '生成 '+s.power+' 个树人'
    case 'Aesn': if (tree.hp>0 && count('wc3_nowl')) return '猫头鹰驻树'; break
    case 'Aeat': if (tree.hp===0 && a.eatTreeTicks>0) return '消耗树木，开始消化'; break
    case 'Agra': if (tree.hp===0 && H.wieldingTree(a)) return '拔树切为战棍'; break
    case 'Amic': if (b.order?.ability==='take_arms') return '农民响应征召'; break
    case 'Amil': if (a.order?.ability) return a.kind==='wc3_hmil'?'民兵返岗':'农民前往武装'; break
    case 'Auns': if(at.unsummoning>0) return '进入反召唤'; break
    case 'Asac': case 'Alam': {
      const worker=id==='Asac'?b:a
      if (worker.kind==='wc3_ushd' || worker.order?.ability==='enter_pit') return '侍僧进入献祭流程'
      break
    }
    case 'Amed': if (H.snapshot(a,0).actions.find(k=>k.id===key)?.name.includes('0/8')) return '卸下库存尸体'; break
    case 'Amel': if (H.snapshot(a,0).actions.find(k=>k.id===key)?.name.includes('1/8')) return '成功装入一具尸体'; break
    case 'Arpm': if (b.energy>was.friendEnergy) return '友军回蓝 '+about(b.energy-was.friendEnergy); break
    case 'Ambt': if (allyGain()>0 && a.energy<was.energy) return '按缺额消耗井水'; break
    case 'Adef': if (shape(a)?.defending && a.speedBonus<1) return '举盾并降低移动速度'; break
    case 'AOhx': case 'Aply': if (shape(e)?.polymorph && H.stunned(e)) return '变形状态 '+unitName(shape(e).polymorph); break
    case 'ACcy': case 'Acyc': if (e.invulnerable && H.stunned(e) && e.flying) return '卷起并暂时不可攻击'; break
    case 'Aweb': case 'Aens': case 'ACen': if (!e.flying && e.speedBonus===0) return '目标被网在地面'; break
    case 'Aspl': {
      b.accumulateDamage(20,'impact')
      H.onHit(e,b,20,'normal',true)
      if (a.damage>0 && b.damage<20) return '友军分摊伤害'
      break
    }
    case 'Aps2': step(Math.ceil(s.seconds*HZ)); if (e.team===a.team && a.damage>=a.hp) return '引导后接管目标'; break
    case 'Adev': tick(); if (e.garrisonId===a.id && e.damage>0) return '吞入并持续消化'; break
    case 'ANtm': if (e.damage>=e.hp && w.money[0]>was.money) return '点金获得 '+(w.money[0]-was.money); break
    case 'ANch': case 'Acmg': if (e.team===0) return '转移目标控制权'; break
    case 'Aabs': if (b.energy<was.friendEnergy && a.energy>was.energy) return '从友军抽取法力'; break
    case 'Aam2': {
      b.accumulateDamage(30,'impact')
      H.onHit(e,b,30,'magic',false)
      if(b.damage===0) return '魔法护罩吸收伤害'
      break
    }
    case 'ANms': {
      const mana = a.energy
      a.accumulateDamage(30,'impact')
      H.onHit(e,a,30,'normal',true)
      if(a.damage===0 && a.energy<mana) return '法力抵消伤害'
      break
    }
    case 'Amfl': if (H.armorBonus(a)>was.armor && H.disarmed(a)) return '法力闪耀引导并加甲'; break
    case 'Aco2': case 'Aco3': if (a.kind==='wc3_ehpr' && b.damage>=b.hp) return '两兵合为骑士'; break
    case 'Adec': if (a.kind==='wc3_ehip' && count('wc3_earc')===1) return '分离为角鹰兽和弓箭手'; break
    case 'Atau': case 'ANta': if (e.order?.target===a.id) return '强迫目标改攻自己'; break
    case 'Aivs': if (b.fieldCloakTicks>0) return '友军隐形'; break
    case 'AOwk': case 'ANwk': if(a.fieldCloakTicks>0) return '疾风步隐身'; break
    case 'Ashm': if(a.shadowHold) return '进入静止隐蔽'; break
    case 'Asps': if (H.armorBonus(e)===0 && H.armorBonus(a)>was.armor) return '窃取目标增益'; break
    case 'Acrs': {
      for(let i=0;i<80;i++) {
        w.tick++
        a.damage=0
        a.accumulateDamage(20,'impact')
        H.onHit(e,a,20)
        if (!a.damage) return '触发未命中'
      }
      break
    }
    case 'Afae': case 'Afa2': if (e.armorDebuffTicks>0 && e.empRevealTicks>0) return '减甲与显影'; break
    case 'Ainf': case 'ACif': if (H.armorBonus(b)>0 && H.attackBonus(b)>0) return '友军攻击与护甲提升'; break
    case 'Ablo': case 'Auhf': case 'ACbb': if (b.stimTicks>0) return '目标进入强化状态'; break
    case 'Absk': case 'Afzy': if (a.stimTicks>0) return '攻速提升'; break
    case 'Aroa': case 'Ara2': if(H.attackBonus(b)>0) return '咆哮强化周围友军'; break
    case 'AUfu': if(H.armorBonus(b)>0) return '增加护甲 '+H.armorBonus(b); break
    case 'AHav': if (shape(a)?.avatar && H.armorBonus(a)>was.armor) return '天神下凡，护甲提升'; break
    case 'ANcr': if (shape(a)?.chemicalRage && H.attackRate(a)>was.attackRate) return '化学狂暴，攻速提高'; break
    case 'ANrg': if (a.kind==='wc3_Nrob' && H.armorBonus(a)>was.armor) return '切换机械形态'; break
    case 'AEme': if (a.kind==='wc3_Edmm' && a.maxHp>D.wc3_Edem.hp) return '变为远程恶魔'; break
    case 'AHds': case 'Apsh': if (a.invulnerable) return '进入无敌状态'; break
    case 'AHmt': if (a.x < 700 && b.x < 700) return '集体传送至友方据点'; break
    case 'AEbl': if(a.x!==was.x) return '发生位移'; break
    case 'AUdr': if (b.damage>=b.hp && a.energy>was.energy-s.mana) return '献祭回蓝'; break
    case 'AUdp': if (b.damage>=b.hp && hpGain()>0) return '献祭回血'; break
    case 'AEmb': if (e.damage===was.enemyEnergy-e.energy && e.damage>0) return '燃烧法力 '+about(e.damage); break
    case 'Acri': case 'ACcr': case 'ANht': if (H.attackBonus(e)<0) return '降低敌方攻击力'; break
    case 'ANdh': case 'ACsw': case 'Aslo': if (e.slowTicks>0) return '目标减速'; break
    case 'Auco': case 'Adtn': case 'Asds':
      if (a.damage>=a.hp && (e.energy<was.enemyEnergy || e.damage>0)) return '自毁并作用于敌军'
      break
    case 'Acan': case 'Acn2': tick(); if (hpGain()>0) return '食尸每秒恢复 '+hpGain(); break
    case 'AEtq': case 'ANhs': case 'Arej': tick(); if (allyGain()>0) return '友军持续恢复 '+allyGain(); break
    case 'Ahea': case 'Anh1': case 'Anh2': case 'AOhw': case 'Arpl': case 'AHhb': case 'AUdc':
      if (allyGain()>0) return '友军获得治疗 '+allyGain()
      break
    case 'AHta': case 'Afla': case 'AOfs': if (w.sweeps.length) return '揭示目标区域'; break
    case 'Aclf': case 'AUsl': if (H.stunned(e)) return '压制目标行动'; break
    case 'ANsi': if (H.silenced(e)) return '阻止施法'; break
    case 'ANef':
      if (a.hidden && created().filter(u=>u.kind.startsWith('wc3_npn')).length===3) {
        step(s.seconds*HZ)
        if(!a.hidden && a.hp>0) return '火风土分身，存活后合体'
      }
      break
    case 'ANsy':
      step(HZ*5)
      if (created().some(u=>u.kind==='wc3_'+s.record.data.B)) return '工厂生产 '+unitName('wc3_'+s.record.data.B)
      break
    default: {
      if (['summon','echo','raise','recover'].includes(s.effect) && created().length) {
        return '生成 '+created().length+' 个'+newName().split('、')[0]
      }
      if (s.effect==='form' && a.kind!==ctx.kind) return '切换为 '+unitName(a.kind)
      if (s.effect==='dispel' && e.damage>0) return '驱散并伤害召唤物 '+about(e.damage)
      const channel = H.disarmed(a)
      if (e.damage===0) step(Math.round(HZ*3.1))
      if (e.damage>0 && Number.isFinite(e.damage)) return (channel?'引导':'命中')+'伤害 '+about(e.damage)
    }
  }
  assert.fail('已消费指令，但未观察到 '+id+' 目标效果')
}

function checkAncient(kind,id,onFrame) {
  const ctx = scenario(kind,'Aeat',1)
  const {w,engine,caster:a,button,frame} = ctx
  a.uprooted=false
  w.refresh()
  const mine= w.add('sc2_geyser',NEUTRAL_TEAM,{x:a.x+190,y:a.y+135})
  const ability = id === 'Aent' ? 'hero:cast:Aent' : 'ancient_root'
  assert.ok(button(a,ability),'缺少建筑指令')
  engine.issue({action:'ability',ability,ids:[a.id],x:mine.x,y:mine.y},0)
  const casting = frame()
  assert.ok(casting.fx.some(e=>e.type==='spell' && e.spellId===id),'建筑指令没有发出可见技能事件')
  onFrame?.({kind,id,rank:1,frame:casting,hero:false,casterId:a.id,phase:'cast'})
  const ticks = id==='Aent' ? 3*HZ : 2.5*HZ
  for(let n=0;n<ticks;n++) {
    w.tick++
    for(const actor of w.actors) if (actor===a || actor.kind==='wc3_egol') engine.stepActor(actor,()=>{},()=>{})
  }
  if(id==='Aent') {
    assert.ok(w.actors.some(u=>u.kind==='wc3_egol' && u.entangledBy===a.id && u.ready && u.hostGeyserId===mine.id))
    return '缠绕完成，矿洞受主树管理'
  }
  assert.ok(a.uprooted)
  return '拔根完成，可移动'
}

function checkWeapon(kind,id,onOther) {
  const seats = ['wc_human','wc_undead'].map((race,team)=>({team,side:team,slotIndex:1,
    kind:'human',rules:'warcraft',name:race,aiProfile:'none',race}))
  const w=new World('training','sc2','sc2','wc_human','wc_undead','04A',seats)
  const movement=new Movement(w)
  const combat=new Sc2Combat(w,movement), engine=new Sc2Engine(w,movement)
  const view=new Observer()
  const air=id==='Aroc'
  const a=w.add(kind,0,{x:800,y:710})
  const targets=Array.from({length:air?11:1},(_,i)=>w.add(air?'wc3_ugar':'wc3_ugho',1,{
    x:air?874+Math.cos(i*2.4)*61:842,y:710+Math.sin(i*2.4)*78}))
  const friend=w.add('wc3_hgry',0,{x:820,y:650})
  w.upgrades[0].add(air?'Rhrt':'Rhgb')
  w.tick=HZ
  w.heroes.step()
  w.refresh()
  assert.ok(!w.heroes.snapshot(a,0)?.actions.some(action=>action.id==='hero:cast:'+id))
  engine.issue({ids:[a.id],action:'attack',target:targets[0].id},0)
  combat.engage(a)
  for(let i=0; i<2*HZ && !w.events.some(e=>e.type==='shot');i++){ w.tick++; combat.stepWeapons() }
  const frame=view.frame(w,0,{preserveEvents:true})
  const shots=frame.fx.filter(f=>f.type==='shot'&&f.shooterId===a.id)
  assert.equal(shots.length,air?9:1)
  assert.equal(new Set(shots.map(s=>s.targetId)).size,shots.length)
  assert.ok(shots.every(s=>s.travelSeconds>0))
  onOther?.({kind,id,rank:1,hero:false,casterId:a.id,frame,phase:'weapon'})
  for(let i=0; i<HZ; i++){w.tick++;combat.stepWeapons()}
  assert.equal(targets.filter(t=>t.damage>0).length,shots.length)
  assert.equal(friend.damage,0)
  return air?'火箭分飞命中 9 个不同敌方空中目标，友军未受伤':'地面炸弹经过前摇和飞行后命中'
}

export function audit(onFrame,onOther) {
  const rows=[]
  const heroes=[...Object.values(WC3_ROSTERS).flatMap(r=>r.heroes),...WC3_DEPENDENCIES.wc3_ntav.sellUnits]
  assert.equal(new Set(heroes).size,24)
  const check=(kind,id,ranks,hero)=>{
    const results=[]
    for (let rank=1;rank<=ranks;rank++) {
      try {
        if (id==='Agyb' || id==='Aroc') {
          results.push({rank,observed:checkWeapon(kind,id,onOther)})
          continue
        }
        if (['Aent','Aro1','Aro2'].includes(id)) {
          results.push({rank,observed:checkAncient(kind,id,onFrame)})
          continue
        }
        const ctx=scenario(kind,id,rank)
        ctx.kind=kind
        ctx.hero=hero
        const passive=passiveOnly.has(id)
        assert.equal(ctx.s.aim==='passive',passive)
        const observed = passive ? checkPassive(ctx,id) : checkActive(ctx,id,rank,onFrame)
        if(passive && onOther) onOther({kind,id,rank,hero,frame:ctx.frame(),casterId:ctx.caster.id,phase:'passive'})
        results.push({rank,observed})
      } catch(error) {
        results.push({rank,error:error.message.replaceAll('\n',' ').slice(0,180)})
      }
    }
    const race = WC3_UNIT_SPECS[kind].race ?? 'neutral'
    rows.push({race,kind,id,hero,results})
  }
  for(const kind of heroes){
    assert.equal(WC3_DEPENDENCIES[kind].heroAbilities.length,4,kind)
    for(const id of WC3_DEPENDENCIES[kind].heroAbilities) check(kind,id,WC3_ABILITIES[id].levels,true)
  }
  for (const kind of Object.keys(WC3_UNIT_SPECS)) {
    const spells=[...unitAbilities(kind),...WC3_DEPENDENCIES[kind].abilities.filter(
      id=>['Aent','Aro1','Aro2','Aroc','Agyb'].includes(id))]
    for (const id of new Set(spells)) check(kind,id,1,false)
  }
  return rows
}

export function markdown(rows) {
  const output = ['## 逐项模拟证据','',
    '来源为 [检查脚本](../../scripts/wc3-skill-audit.mjs)。各项在单独的模拟世界预置位置、科技、血量与法力，经过玩家快照、指令面板、正式下令与技能结算。英雄技能检查全部等级。被动技能通过光环步进、受击或阵亡入口触发。伤害数字是单次探针观测的累计待结算值，包含脚本中设置的目标条件。此表只覆盖下列行为。','']
  for(const hero of [true,false]) for(const [race,label] of Object.entries(factions)) {
    const group=rows.filter(row=>row.hero===hero && row.race===race)
    output.push('### '+label+(hero?'英雄':'单位、建筑与召唤物'),'',
      '| 单位 | 技能 | 核对结果 | 实际观测（从一级起） |','| --- | --- | --- | --- |')
    for(const {kind,id,results} of group) {
      const checked=results.filter(t=>!t.error).length
      const seen=results.map(t=>t.observed ?? '未通过 '+t.error)
      const evidence = new Set(seen).size===1 ? seen[0] : seen.join(' / ')
      output.push('| '+unitName(kind)+' `'+kind.slice(4)+'` | '+WC3_ABILITIES[id].name+' `'+id+'` | '+checked+'/'+results.length+' | '+evidence+' |')
    }
    output.push('')
  }
  return output.join('\n')
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const rows=audit()
  const failures=rows.filter(row=>row.results.some(t=>t.error))
  const attempts=rows.flatMap(row=>row.results)
  if (process.argv.includes('--markdown')) console.log(markdown(rows))
  else {
    for(const r of failures) console.log(r.kind,r.id,r.results.filter(t=>t.error).map(t=>t.rank+':'+t.error).join(', '))
    console.log({skills:rows.length,stages:attempts.length,failed:attempts.filter(t=>t.error).length})
  }
  if (failures.length) process.exitCode=1
}
