import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, readFileSync} from 'node:fs'
import {controls} from '../src/application/actions.ts'
import {commandMark, commandOperation, commandPictureKey, itemSlot} from '../src/presentation/hud/wc-command-art.ts'

const action = (id,name,fields={}) => ({
  id,name,description:name,targeting:'instant',cost:0,cd:0,...fields,
})
function card(kind,fields={},actions=[]) {
  const unit={id:1,kind,team:0,x:500,y:500,angle:0,hp:100,maxHp:100,build:1,energy:100,
    rules:'warcraft',heroView:{actions},...fields}
  return controls([unit],'sc2','sc2','',[unit],[],'grid')
}
function get(cards,id) {
  const a=cards.find(c=>c.id===id)
  assert.ok(a,id)
  return a
}

test('all four workers distinguish construction, recovery and resource operations',()=>{
  for (const kind of ['wc3_hpea','wc3_opeo','wc3_uaco','wc3_ewsp']) {
    const off=card(kind,{autoRepair:false,cargo:1})
    const on=card(kind,{autoRepair:true,cargo:1})
    const manual=get(off,'ability:repair_target')
    const autoOff=get(off,'ability:auto_repair')
    const autoOn=get(on,'ability:auto_repair')
    assert.equal(commandOperation(manual),undefined)
    assert.equal(commandOperation(autoOff),'auto-off')
    assert.equal(commandOperation(autoOn),'auto-on')
    assert.equal(commandMark(autoOff),'')
    assert.equal(commandMark(autoOn),'')
    assert.notEqual(autoOff.iconKey,autoOn.iconKey)
    assert.equal(autoOff.key,autoOn.key)
    assert.equal(manual.autocastCommand,'auto_repair')
    assert.equal(manual.autocastFamily,'warcraft')
    assert.notEqual(get(off,'menu:basic').iconKey,get(off,'menu:advanced').iconKey)
    assert.notEqual(get(off,'harvest').iconKey,get(off,'return_cargo').iconKey)
  }
})

test('autocast, manual cast and hero learning share identity with different controls',()=>{
  const priest=card('wc3_hmpr',{},[
    action('hero:cast:Ahea','治疗',{targeting:'unit',cd:2}),
    action('hero:auto:Ahea','关闭自动 · 治疗'),
  ])
  const manual=get(priest,'ability:hero:cast:Ahea')
  const auto=get(priest,'ability:hero:auto:Ahea')
  assert.equal(manual.iconKey,'Ahea')
  assert.equal(manual.cooldownSeconds,2)
  assert.equal(auto.iconKey,'wc_action:reverse:Ahea')
  assert.equal(commandOperation(auto),'auto-on')
  assert.equal(commandOperation(manual),'auto-on')
  assert.equal(manual.autocastCommand,'hero:auto:Ahea')
  const mage=card('wc3_Hamg',{},[
    action('hero:cast:AHbz','暴风雪',{level:1,targeting:'point'}),
    action('hero:learn:AHbz','学习 暴风雪',{level:2}),
    action('hero:learn:AHab','学习 辉煌光环',{level:1}),
  ])
  const cast=get(mage,'ability:hero:cast:AHbz'),learn=get(mage,'ability:hero:learn:AHbz')
  assert.equal(cast.iconKey,learn.iconKey)
  assert.equal(commandOperation(cast),undefined)
  assert.equal(commandOperation(learn),'learn')
  assert.equal(get(mage,'ability:hero:learn:AHab').iconKey,'AHab')
  assert.notEqual(cast.key,learn.key)
})

test('visible alternate forms select their destination artwork and preserve action IDs',()=>{
  const examples=[
    ['wc3_ucry','wc3_ucrm','Abur'],
    ['wc3_ugar','wc3_ugrm','Astn'],
    ['wc3_edoc','wc3_edcm','Abrf'],
    ['wc3_edot','wc3_edtm','Arav'],
    ['wc3_ospm','wc3_ospw','Acpf'],
  ]
  for (const [forward,reverse,spell] of examples) {
    const ability=action('hero:cast:'+spell,'切换形态')
    const id='ability:'+ability.id
    const a=get(card(forward,{},[ability]),id)
    const b=get(card(reverse,{},[ability]),id)
    assert.equal(a.iconKey,spell)
    assert.equal(b.iconKey,'wc_action:reverse:'+spell)
    assert.equal(commandOperation(b),'reverse')
    assert.notEqual(a.label,b.label)
  }
  const root=get(card('wc3_eaow',{uprooted:true}),'ability:ancient_root')
  const uproot=get(card('wc3_eaow',{uprooted:false}),'ability:ancient_root')
  assert.equal(root.iconKey,'Aro1')
  assert.equal(uproot.iconKey,'wc_action:reverse:Aro1')
})

test('hero item operations keep item artwork and show operation and backpack number',()=>{
  const inventory=[
    action('hero:use:0:phea','使用 治疗药水'),
    action('hero:drop:0:phea','放下 治疗药水'),
    action('hero:give:0:phea','转交 治疗药水'),
    action('hero:sell:0:phea','出售 治疗药水'),
    action('hero:buy:40:phea','购买 治疗药水'),
    action('hero:use:2:phea','使用 治疗药水'),
    action('hero:loot:100','拾取 治疗药水'),
  ]
  const cards=card('wc3_Hpal',{},inventory)
  const commands=inventory.map(a=>get(cards,'ability:'+a.id))
  assert.deepEqual(commands.map(commandOperation),['use','drop','give','sell','buy','use','loot'])
  assert.deepEqual(commands.map(itemSlot),[1,1,1,1,undefined,3,undefined])
  assert.equal(new Set(commands.slice(0,5).map(commandMark)).size,5)
  assert.ok(commands.slice(0,6).every(c=>commandPictureKey(c,{})==='phea'))
  assert.equal(commandPictureKey(commands.at(-1),{heroLoot:[{id:100,item:'phea'}]}),'phea')
})

test('Berserker recruit and identically illustrated research have different operation marks',()=>{
  const recruit={id:'train:wc3_otbk',kind:'wc3_otbk',key:'Q',label:'狂战士',tip:''}
  const research={id:'research:Robk',iconKey:'Robk',key:'W',label:'狂战士升级',tip:''}
  assert.equal(commandOperation(recruit),undefined)
  assert.equal(commandOperation(research),'research')
  assert.notEqual(commandMark(recruit),commandMark(research))
})

// Local-only development pack: formal source builds can omit the user assets.
const supplemental = new URL('../.work/wc3/command-icons.json',import.meta.url)
test('local supplementary artwork includes passive hero learning and actual reverse icons',
  {skip:!existsSync(supplemental)},()=>{
    const {version,icons}=JSON.parse(readFileSync(supplemental,'utf8'))
    assert.equal(version,1)
    for (const code of ['AEev','AEah','AEar','AHab','AHbh','AHad','ANdb','ANca',
      'AOcr','AOae','AOre','AUts','AUau','AUav','wc_action:reverse:Ahea',
      'wc_action:reverse:Aro1','wc_action:reverse:Adef','wc_action:reverse:Abur',
      'wc_action:reverse:AEim','wc_action:reverse:ANms','wc_action:return-cargo',
      'wc_action:move','wc_action:stop','wc_action:hold','wc_action:patrol',
      'wc_action:advance','wc_action:cancel','wc_action:rally-wc_nightelf']) {
      assert.match(icons[code],/^data:image\/webp;base64,/)
    }
  })
