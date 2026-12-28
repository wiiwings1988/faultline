// Event contracts from crosscraft/abilities.ts and stage/wc3-effects.
// Resolve actual event shapes, excluding the existing caster flash and impact.
const hex=n=>'#'+n.toString(16).padStart(6,'0')
export const eventTemplates={
  falling:{label:'下落火核',phase:'meteor.fall',durationMs:312,priority:'combat'},
  lanterns:{label:'随动灯笼',phase:'rooted & Stand / Work',maxLights:2,priority:'accent'},
  workHands:{label:'古树工作光',phase:'rooted & work',maxLights:2,priority:'accent'},
  beam:{label:'光束沿线',phase:'beam.active',priority:'combat'},
  ward:{label:'结界攻击光',phase:'visible attack',durationMs:95,priority:'combat'},
  field:{label:'持续区域光',phase:'field.active after initial flash',priority:'combat'},
  channel:{label:'持续引导光',phase:'channel.active after initial flash',priority:'combat'},
}

export function crossSpells(row,lib,ctx){
  const {bindings,reuse,evidence,special}=ctx
  for(const s of row.activeSpells??[]){
    if(!s.shape||s.aim==='passive'||s.id==='Adef')continue // physical shield stance
    const {id,shape,tone,mode,effect}=s
    const color=hex(lib.palette[tone][0])
    if(shape==='meteor'&&mode==='flash'&&effect==='summon'){
      bindings.push({template:'falling',trigger:id,color,anchor:{kind:'event',point:'meteor.position',
        shape,match:{type:'spell',spellId:id,excludePhases:['hit','end']},until:'meteor impact'}})
      evidence.push(id+' 仅跟随下落段，撞地和召唤物不接续')
      continue
    }
    if(shape==='fire'&&(mode==='field'||mode==='aura')){
      reuse.push(id+' 火场已有持续灯')
      continue
    }
    if(['coil','hammer'].includes(shape)){
      reuse.push(id+' 重弹飞行与命中已有光')
      continue
    }
    if(shape==='bolt'&&['burn','stun','slow','poison','snare'].includes(effect)){
      if(effect==='poison'&&s.id==='AEsh')continue // physical dagger
      bindings.push({template:'bolt',color,trigger:id,anchor:{kind:'event',point:'projectile.position',
        shape,match:{type:'spell',spellId:id,excludePhases:['hit','end'],requireTravel:true}}})
      continue
    }
    if(!['tether','follow','aura','field'].includes(mode)||!(s.seconds>0))continue
    if(['cloak','reveal','form','snare','wood','consume','curse'].includes(effect))continue
    const target=mode==='follow',aura=mode==='aura',link=mode==='tether'
    const shield=shape==='shell'&&['armor','invulnerable','shield','rage','boost','shelter'].includes(effect)
    const field=shape==='shower'&&effect==='field'||shape==='electric'&&effect==='field'
    const heal=shape==='renew'&&effect==='renew'
    const tether=['drain','link','mana'].includes(shape)&&link
    if(!shield&&!field&&!heal&&!tether&&!(shape==='ward'&&effect==='shelter'))continue
    const point=shape==='shower'?'field.activeDrop':link?'beam.midpoint':aura?'spell.shooter':target?'spell.track':'spell.center'
    const match={type:'spell',spellId:id,mode,excludePhases:['hit','end'],positiveLifetime:true}
    if(id==='AHav')match.avatar=true
    if(shape==='shower')match.maxActiveDrops=1
    const anchor={kind:'event',point,shape,match,startAfterMs:550,until:'first of end / track lost / FX expiry'}
    bindings.push({template:link?'channel':field?'field':'spell',color,trigger:id,anchor})
    evidence.push(id+' '+shape+' 只取持续段，'+(shape==='shower'?'每次只取一个实际落点':link?'双端可见':aura?'跟随施法者':target?'跟随效果目标':'按落区中心取一处'))
  }
  if(row.e.hero&&!bindings.length&&!reuse.length&&row.activeSpells?.length){
    const existing=new Set(['gate','veil','fan','bolt','summon','wind','echo','blades','shock','wave','spikes','raise',
      'swarm','holy','cloud','drain','link','flare','warcry','sacrifice','roots'])
    if(row.activeSpells.every(s=>existing.has(s.shape))){
      reuse.push('沿用可见施法和命中短光，不将 '+row.activeSpells.map(s=>s.id).join('、')+' 转为常亮灯')
    }
  }
  if(row.activeSpells?.some(a=>a.shape==='decay'&&a.mode==='field')){
    special.push('持续凋零区域有多处地表落点，需确定取样与照明范围')
  }
}

// Only catalog keys go into sourceRefs. WC launch packets do not contain the
// weapon slot ID. Two slots can share the same shape, so deduplicate by the
// actual shape/style/target predicate and the visible event ID.
export function wcWeapon(row,lib,ctx,styleFor){
  const {e}=row
  const slots=new Map()
  for(const w of e.weapons.filter(w=>w.enabled!==false)){
    const style=styleFor(e.id,w)
    const targets=w.target==='both'?[false,true]:[w.target==='air']
    for(const targetAir of targets){
      const plan=lib.weaponStyle({sourceKind:e.id,style,targetAir,travelSeconds:w.missileSpeed>0?1:0})
      const shape=plan.shape, color=hex(lib.palette[plan.tone][0])
      const flight=['arc','flame','frost','blight','bolt'].includes(shape)&&w.missileSpeed>0&&w.weaponType!=='instant'&&(shape!=='bolt'||w.attackType==='magic')
      const bullet=shape==='bullet'&&ctx.hasWeaponRef
      if(!flight&&!bullet)continue
      const key=style+'.'+shape
      if(!slots.has(key))slots.set(key,{color,style,shape,flight,refs:new Set(),targets:new Set()})
      const slot=slots.get(key)
      slot.refs.add(w.id)
      slot.targets.add(targetAir)
    }
  }
  for(const {color,style,shape,flight,refs,targets} of slots.values()){
    const match={type:'shot',sourceKind:e.id,style,shape,requireTravel:flight}
    if(targets.size===1)match.targetAir=[...targets][0]
    ctx.bindings.push({template:flight?'bolt':'shot',color,trigger:'shot.'+style+'.'+shape,sourceRefs:[...refs],
      anchor:{kind:'event',point:flight?'projectile.position':'shot.start',shape,match}})
    ctx.evidence.push([...refs].join('/')+' 按 '+style+' / '+shape+' 识别'+(flight?'，只跟随飞行段':'，仅发射瞬间'))
  }
}

export function scEvents(row,lib,ctx){
  const {e}=row,{bindings,evidence,reuse,checks}=ctx
  const shot=(trigger,template,point,color,match={})=>{
    bindings.push({template,trigger,color,anchor:{kind:'event',point,match:{type:'shot',sourceKind:e.id,...match}}})
  }
  const flight=(style,extra={})=>{
    const spec=lib.styles.get(style)
    if(!spec?.color||spec.nonLuminous)return
    shot('shot.'+style,spec.bolt?'bolt':'missile','projectile.position',spec.color,{style,...extra})
    evidence.push(style+' 仅跟随已发射的可见弹体')
  }
  if(e.hero){
    // Hero weapon routing deliberately bypasses the borrowed model's XML.
    for(const w of e.weapons??[]){
      if(w.range<80){evidence.push('近战仅沿用接触表现');continue}
      if(e.race==='protoss')flight('plasma')
      else if(e.race==='zerg')evidence.push('酸液普攻不发光，技能走独立事件')
      else if(e.modelKey==='marauder')flight('grenade')
      else if(e.modelKey==='firebat')reuse.push('火焰中段已有持续照明')
      else if(ctx.hasWeaponRef&&['marine','ghost'].includes(e.modelKey)){
        const s=e.modelKey==='marine'?'gauss':'snipe'
        shot('shot.'+s,'shot','shot.start',s==='gauss'?'#ff9820':'#e61938',{style:s})
        evidence.push(s+' 只取英雄可见枪口，不继承原模攻击序列')
      }
    }
    return
  }
  const xml=lib.sc2DataUnitForKind(e.id)
  for(const slot of xml?.weapons??[]){
    const w=lib.xmlWeapons[slot.weapon]
    if(!w||w.id==='InterceptorLaunch')continue
    const spec=lib.missiles.get(w.effect),style=lib.weaponStyles.get(w.id)
    const key=w.effect
    // Resolve higher priority branches before consulting missile specs.
    if(style==='void_beam'||style==='thermal_lance'){
      shot(key,'beam','beam.midpoint',style==='thermal_lance'?'#ff4e14':'#18b4ff',{style,weaponEffect:key})
      evidence.push(key+' 截取已生成的可见光束，整束共享一处，断束即停')
    }else if(style==='psionic_shock')reuse.push(key+' 已有冲击爆光')
    else if(style==='spine')evidence.push(key+' 是沿地尖刺和尘土，不点亮潜地位置')
    else if(style==='melee')evidence.push(key+' 近身接触不生成照明')
    else if(spec?.nonLuminous||spec?.trail==='gooball_1'){
      evidence.push(key+' 使用非加色有机弹或实物尾迹，不转换成能量灯')
    }else if(spec?.color||spec?.trail==='flare1_blue'){
      const guard=key==='PunisherGrenadesLaunchSet'?{exclude:['podAdjacency','podFlight','customSuit']}:null
      shot(key,spec.bolt?'bolt':'missile','projectile.position',spec.color??'#429cff',{weaponEffect:key,...guard})
      evidence.push(key+' 仅跟随'+(spec.color?'独立弹体':'蓝色光尾')+(guard?'，排除邻接弹及替换套件':''))
    }else if(['flame','siege','cannon'].includes(style)||/^(GuassRifle|InfernalFlameThrower|HellionTank|Firebat)$/.test(w.id)){
      reuse.push('已有发射光 '+w.id)
    }else if(style==='plasma')flight(style,{weaponEffect:key})
    else if(lib.attackActor(key)&&ctx.hasWeaponRef){
      reuse.push(key+' 已有通用发射光，避免重复照亮枪口')
    }else if(w.range>=2)checks.push('尚未核实武器 '+key+' 的触发方式')
  }
  const ids=row.abilityIds??[]
  if(ids.includes('kd8_charge'))flight('kd8')
  if(ids.includes('emp_round'))flight('emp')
  if(ids.includes('burrow_mine'))flight('missile',{requireReleased:true})
  if(ids.includes('fungal_growth')||ids.includes('blinding_cloud'))reuse.push('acid_burst 已有绿色爆光，云雾不持续增亮')
  if(ids.includes('guardian_shield'))reuse.push('守护盾开场已有闪光')
  if(e.id==='sc2_probe')reuse.push('采集脉冲已照明')
}
