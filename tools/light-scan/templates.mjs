import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import ts from 'typescript'
import {siteTemplates} from './site-plans.mjs'
import {combatTemplates} from './combat-plans.mjs'
import {rules} from './geometry.mjs'
import {bodySignals,bodyTemplates,fieldPose} from './body.mjs'
import {particleSignals} from './particles.mjs'
import {eventTemplates,crossSpells,scEvents,wcWeapon} from './events.mjs'

// Offline suggestions only. Phase and anchor are essential: a launch, a
// travelling bolt and a hit do not constitute three simultaneous site lamps.
export const templates={
  tool:{label:'工具接触闪光',phase:'mine.contact',peak:1.15,radius:42,durationMs:160,maxLights:1,priority:'accent'},
  ...bodyTemplates,...eventTemplates,...siteTemplates,...combatTemplates,
  crystal:{label:'能量晶体',phase:'complete & powered',radiusScale:1.65,priority:'base'},
  engine:{label:'推进尾焰',phase:'airborne & thrust',radiusScale:1.25,priority:'motion'},
  jet:{label:'起飞喷口',phase:'lift / land',radiusScale:1.1,priority:'motion'},
  signal:{label:'警示灯',phase:'complete & active',radiusScale:.7,priority:'accent'},
  surface:{label:'局部发光面',phase:'visible & active',radiusScale:1,priority:'accent'},
  shot:{label:'武器发射',phase:'shot.start',durationMs:75,priority:'combat'},
  missile:{label:'弹体尾焰',phase:'projectile.flight',priority:'combat'},
  bolt:{label:'能量弹',phase:'projectile.flight',priority:'combat'},
  spell:{label:'持续法术',phase:'spell.active',priority:'combat'},
}
export const labels={auto:'自动候选',configured:'已专配',review:'需复核',custom:'待专配',reuse:'沿用已有灯',off:'暂不加灯',missing:'资料不全'}

// Read literal values, never evaluate a packed effect script or copy media.
export function missileSpecs(root,key='WEAPON_MISSILE_SPECS'){
  const name=join(root,'src/presentation/sc2/vfx-runtime.mjs')
  const src=ts.createSourceFile(name,readFileSync(name,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS)
  const d=src.statements.filter(ts.isVariableStatement).flatMap(s=>[...s.declarationList.declarations])
    .find(d=>d.name.getText()===key)
  if(!d||!ts.isObjectLiteralExpression(d.initializer))throw Error('Cannot locate '+key)
  return new Map(d.initializer.properties.map(prop=>{
    const obj=prop.initializer
    if(!ts.isObjectLiteralExpression(obj))throw Error('Unknown projectile specification')
    const fields=Object.fromEntries(obj.properties.map(v=>[v.name.text,v.initializer.getText()]))
    const hex=fields.boltHex??fields.wakeHex
    return [prop.name.text,{color:/^0x[\da-f]{6}$/i.test(hex)?'#'+hex.slice(2):null,
      trail:fields.trail?.slice(1,-1),bolt:!!fields.boltTex,nonLuminous:fields.additive==='false'||fields.trail==="'smokelit'"&&!fields.glb}]
  }))
}

function wcStyle(id,w){
  if(w.weaponType==='normal'||w.range<60)return 'melee'
  if(w.attackType==='siege')return 'wc_lob'
  if(['wc3_hrif','wc3_hgyr'].includes(id))return 'gauss'
  if(['wc3_ucry','wc3_ubsp','wc3_unec'].includes(id))return 'wc_blight'
  if(w.attackType==='pierce'||['wc3_Emoo','wc3_Nbrn'].includes(id))return 'wc_arrow'
  return 'plasma'
}

// Pick up literal switch branches in the same order as the simulation,
// without invoking any combat code. Dynamic branches stay unclassified.
export function weaponStyles(root){
  const file=join(root,'src/domain/sc2-data/weapons.ts')
  const ast=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest)
  const fn=ast.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='shotStyleForWeapon')
  const body=fn?.body.statements.find(ts.isSwitchStatement)
  if(!body)throw Error('Missing shotStyleForWeapon')
  const result=new Map(),pending=[]
  for(const item of body.caseBlock.clauses){
    if(!ts.isCaseClause(item))continue
    pending.push(item.expression.text)
    if(!item.statements.length)continue
    const val=item.statements[0].expression
    const style=val?.properties?.find(p=>p.name.text==='style')?.initializer
    if(style&&ts.isStringLiteral(style))for(const id of pending)result.set(id,style.text)
    pending.length=0
  }
  return result
}
const isFuel=/fire|brazier|flame|torch|lantern/i
const skipEffect=/birth|death|portrait|decay|corpse|hero.?glow|attack|damage|blood|gib|smoke|shadow/i
const ruleSignal=/work.?glow|work.?spark|(^|_)glow\d*$|lightning|magic|energy/i

export function classify(row,model,source,lib){
  const {e,scope}=row
  const bindings=[],checks=[],special=[],reuse=[],evidence=[]
  const issue=(reason)=>special.push(reason)
  function result(){
    const status=special.length?'custom':checks.length?'review':bindings.length?'auto':reuse.length?'reuse':'off'
    return {status,bindings,checks,special,reuse,evidence}
  }
  if(row.procedural){
    issue('程序生成疾病云，无战场网格。按云团生命周期决定是否需要受光')
    return result()
  }
  if(!model)return {...result(),status:'missing'}
  const wc=row.source==='PLACEHOLDER_WC3'
  const authored=row.source==='authored'
  if(scope==='resource'){
    reuse.push('矿气已有局部反弹光')
    return result()
  }
  if(model.lights.length)issue('已有 glTF 灯节点，需先检查实际挂载与重复照明')
  if(wc&&!source)checks.push('未找到原始 MDX，粒子信号不全')
  if(source?.emitters.some(v=>v.tag==='LITE'))issue('原始模型含灯光轨，核实转换后是否保留')
  const ctx={bindings,checks,special,reuse,evidence,
    hasWeaponRef:model.anchors.some(a=>/^(ref[ _]weapon|weapon[ _]ref|muzzle)/i.test(a.name))}
  const pose=fieldPose(row,model,lib)
  const work=wc?lib.selectWc3Clip(new Map(model.poses.map(p=>[p.name.toLowerCase(),p])),e,'stand work',{}):null
  const fx=(source?.emitters??[]).filter(v=>!skipEffect.test(v.name))
  const flames=fx.filter(v=>isFuel.test(v.name+' '+(v.particle??'')))
  const others=fx.filter(v=>!flames.includes(v)&&ruleSignal.test(v.name))
  ctx.workingSparks=source?.emitters.some(f=>/smokesparks/i.test(f.name)&&f.positiveClips.includes(work?.name))
  const attached=pose&&particleSignals(row,model,source,pose,work,ctx)
  const fixed=attached||bodySignals(row,model,pose,ctx)
  if(e.building&&e.race==='protoss')evidence.push('原折跃灯保留，仅评估完成态')
  if(!fixed&&(flames.length||others.length)){
    const signals=flames.length?flames:others
    const clips=[...new Set(signals.flatMap(s=>s.positiveClips))].filter(s=>/stand|work/i.test(s))
    const msg=signals[0].name+' ×'+signals.length+(clips.length?'，'+clips.slice(0,3).join(' / '):'')
    if(e.building)issue(msg+'。按原始动作和粒子位置单独选择主光源')
    else if(signals.every(s=>/spell|attack/i.test(s.name)))evidence.push(msg+'，技能专属，禁止常亮')
    else checks.push(msg+'。核实是否只用于装饰或技能')
  }
  if(wc)wcWeapon(row,lib,ctx,wcStyle)
  else if(authored){
    if(e.id==='medic'||e.id==='firebat')reuse.push(e.id==='medic'?'治疗光束':'喷火持续光')
    else if(row.parent==='sc2_marauder')issue('挂架和原骨架组合，需按套件检查发射口与禁播状态')
    else if(ctx.hasWeaponRef||model.surfaces.some(s=>s.coverage>=rules.minCoverage))checks.push('独立蒙皮，需要确认自身发射口或发光面')
  }else{
    if(e.id==='sc2_carrier')issue('航母由截击机开火，舰身推进与子机武器分开选点')
    if(e.id==='sc2_thor'||e.id==='sc2_viking_assault')issue('分组武器挂点需区分左右和武器槽，核对空格转下划线')
    scEvents(row,lib,ctx)
  }
  if(wc||e.hero)crossSpells(row,lib,ctx)
  const hazards=(row.abilityIds??[]).filter(id=>['psi_storm','purification_nova'].includes(id))
  if(lib.absentPulse&&hazards.length)issue(hazards.join('/')+' 的区域光调用缺少对应接口，需接通事件灯')
  if(scope==='variant'&&e.id.startsWith('transition@'))checks.push('仅变形过渡，避免源和目标重复照明')
  if(!fixed&&!authored&&!special.length){
    const area=model.surfaces.filter(s=>!pose?.hidden.includes(s.node)&&!pose?.mixed.includes(s.node)&&s.samples>=rules.minSamples&&s.coverage>=rules.minCoverage)
    const lit=area[0]
    if(lit&&(e.building||e.hero||lit.coverage>=.015)){
      if(bindings.length||reuse.length)evidence.push('离散或大面积自发光留在材质，事件灯独立跟随')
      else if(/cloaked/i.test(lit.name)||row.abilityIds?.includes('archon_warp')||e.attributes?.includes('Summoned'))
        evidence.push('隐匿或召唤体只保留原材质')
      else checks.push('发光区域无唯一稳定位置，需核对来源')
    }
  }
  // A candidate has to carry a concrete positive binding. No-light and
  // reuse decisions are separate even when all questions have been resolved.
  if(e.hero&&!bindings.length&&!special.length&&!checks.length&&!reuse.length)checks.push('英雄技能和形态尚无可绑定阶段')
  for(const b of bindings){
    b.guards=['visibleSnapshot','sameModel','notHidden','notCloaked','notBurrowed','alive','built']
    if(b.anchor.kind==='event')b.guards=['visibleEvent','oncePerEventAndPhase','stopOnEndOrLostTarget']
    if(b.anchor.kind!=='event'){
      if(!b.guards.includes('notMorphing'))b.guards.push('notMorphing')
      if(wc)b.pose=pose?.name
    }
    if(e.id==='sc2_liberator_ag'&&b.template==='engine'){
      b.trigger='flight.defenseHover'
      b.anchor.gateClip='Stand Work'
      b.parameters={phase:'hold & active defense',gain:.35,requireMoving:false}
      evidence.push('防卫形态仅在可见悬停工作动作启用，不要求位移')
    }
    if(b.trigger==='structure.work')b.workWhen={actorClip:'Stand Work',visibleStateAny:['research','queue.length > 0']}
    if(e.id==='scx_hero_shade'&&b.trigger==='shot.snipe')b.anchor.dispatch='WarcraftEffects.shot:shade-rifle'
  }
  return {...result(),pose:pose?.name,work:work?.name}
}
