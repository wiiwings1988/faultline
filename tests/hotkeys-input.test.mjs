import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {Session} from '../src/application/session.ts'
import {ProductionOrders} from '../src/application/production.ts'
import {ConsoleInput} from '../src/presentation/console.ts'
import {controls} from '../src/application/actions.ts'
import {SC2_TERRAN_KINDS,SC2_UPGRADES,isSc2WorkerKind} from '../src/units/sc2-terran.ts'

// Bundle only the input adapter. The event source is local and does not create
// a page, renderer, worker, game loop or browser.
const {outputFiles}=await build({
  entryPoints:['src/presentation/input.ts'],platform:'node',format:'esm',
  bundle:true,write:false,loader:{'.png':'dataurl'},
})
const {BattlefieldInput}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const unit=(id,kind,extra={})=>({id,kind,hp:100,team:0,x:id*30,y:80,angle:0,energy:200,...extra})

function keyboard(t,desk,guard={visible:false}){
  const listeners=new Map()
  const target={
    style:{setProperty(){}},dataset:{},
    addEventListener(event,fn){
      if(!listeners.has(event))listeners.set(event,[])
      listeners.get(event).push(fn)
    }
  }
  const old={window:globalThis.window,document:globalThis.document,Image:globalThis.Image}
  globalThis.window=target
  globalThis.document={
    ...target,documentElement:target,
    querySelector(selector){
      assert.equal(selector,'.hud-guard-host:not([hidden])')
      return guard.visible?target:null
    }
  }
  globalThis.Image=class {}
  const input=new BattlefieldInput(target,desk,{},()=>{}, {})
  t.after(()=>{
    input.dispose()
    for(const [key,value] of Object.entries(old)){
      if(value===undefined)delete globalThis[key]
      else globalThis[key]=value
    }
  })
  return (key,opts={},event='keydown')=>{
    const shiftKey=key.startsWith('Shift+')
    const letter=key.replace('Shift+','')
    for(const fn of listeners.get(event)){
      fn({key:shiftKey?letter:letter.toLowerCase(),shiftKey,preventDefault(){},timeStamp:100,...opts})
    }
  }
}

test('a visible confirmation guard blocks and then restores battlefield shortcuts',t=>{
  const port={ready:true,modal:'',mode:'',frame:{winner:null},scenario:'sc2'}
  const sent=[],guard={visible:true}
  const press=keyboard(t,{port,releaseProduction(){},view:()=>({actions:[{key:'A',id:'attack'}]}),use:id=>sent.push(id)},guard)
  press('A')
  assert.deepEqual(sent,[])
  guard.visible=false
  press('A')
  assert.deepEqual(sent,['attack'])
})

function setup(t,entities,preset='grid'){
  const sent=[]
  const match={command(c){sent.push(c)},reset(){},rate(){}}
  const camera={look(){},bounds:()=>({x:0,y:0,w:960,h:540})}
  const game=new Session(match,camera,{play(){},mute(){}})
  game.reset('sc2','training','custom',false,'terran')
  game.setHotkeyPreset(preset)
  game.accept({tick:1,entities,pop:8,cap:200,money:2000,gas:2000,kills:0,
    winner:null,fx:[],rosterMode:'custom',upgrades:['personal_cloaking']})
  const desk=new ConsoleInput(game,new ProductionOrders(game,match))
  return {game,desk,sent,press:keyboard(t,desk)}
}

for(const preset of ['grid','standard']){
  test(preset+' keyboard routes the displayed key to the exact command for every unit and menu',t=>{
    const port={ready:true,modal:'',mode:'',frame:{winner:null},scenario:'sc2'}
    const sent=[]
    let actions=[]
    const press=keyboard(t,{port,releaseProduction(){},view:()=>({actions}),use:id=>sent.push(id)})
    for(const roster of ['custom','sc2'])for(const kind of [...SC2_TERRAN_KINDS,'firebat','medic']){
      const e=unit(1,kind,{cargoCount:2,cargo:4,order:isSc2WorkerKind(kind)?'build':undefined})
      const other=unit(2,kind,{burrowed:true,generatingCreep:true,uprooted:kind.endsWith('_crawler'),
        ghost:kind==='sc2_ghost'&&roster==='custom'?{phase:'prone'}:undefined})
      for(const mode of isSc2WorkerKind(kind)?['','menu:basic','menu:advanced']:['']){
        for(const upgrades of [[],Object.keys(SC2_UPGRADES)]){
          port.mode=mode
          actions=controls([e,other],'sc2',roster,mode,[e,other],upgrades,preset)
          for(const a of actions){
            sent.length=0
            press(a.key)
            assert.deepEqual(sent,[a.id],roster+' '+kind+' '+mode+' '+a.key)
          }
        }
      }
    }
  })

  test(preset+' mixed ghosts deploy and pack distinct subsets via actual input dispatch',t=>{
    const live=unit(1,'sc2_ghost',{ghostKit:true})
    const prone=unit(2,'sc2_ghost',{ghostKit:true,ghost:{phase:'prone'}})
    const {game,press,sent}=setup(t,[live,prone],preset)
    game.choose([prone,live])
    press(preset==='grid'?'R':'V')
    assert.equal(game.mode,'ability:ghost_deploy')
    game.target({x:300,y:80},false,false)
    assert.equal(sent[0].ability,'ghost_deploy')
    assert.deepEqual(sent[0].ids,[live.id])
    press(preset==='grid'?'Shift+R':'Z')
    assert.equal(sent[1].ability,'ghost_pack')
    assert.deepEqual(sent[1].ids,[prone.id])
  })

  test(preset+' targeting cancellation does not destroy queued production',t=>{
    const b=unit(1,'sc2_barracks',{queue:['sc2_marine']})
    const {game,press,sent,desk}=setup(t,[b],preset)
    game.choose([b])
    const rally=desk.view(null).actions.find(a=>a.id==='rally')
    press(rally.key)
    assert.equal(game.mode,'rally')
    press('X')
    assert.equal(game.mode,'')
    assert.deepEqual(sent,[])
    press('X')
    assert.equal(sent[0].action,'cancel')
  })
}

test('preset changes, Tab, modifiers and repeat use the current field selection',t=>{
  const marine=unit(1,'sc2_marine')
  const ghost=unit(2,'sc2_ghost',{ghostKit:true})
  const {game,press,sent}=setup(t,[marine,ghost])
  game.choose([ghost])
  for(const opts of [{ctrlKey:true},{altKey:true},{isComposing:true},{repeat:true}])press('R',opts)
  press('V')
  assert.equal(game.mode,'')
  press('R')
  assert.equal(game.mode,'ability:ghost_deploy')
  press('Escape')
  game.setHotkeyPreset('standard')
  press('R')
  assert.equal(game.mode,'ability:snipe')
  press('Escape')
  game.choose([marine,ghost])
  const initial=game.view(null).activeSubgroup
  press('Tab')
  assert.notEqual(game.view(null).activeSubgroup,initial)
  press('Shift+Tab')
  assert.equal(game.view(null).activeSubgroup,initial)
  assert.deepEqual(sent,[])
})

test('classic B can train a battlecruiser without releasing the held production drawer',t=>{
  const site=unit(1,'sc2_starport')
  const {game,desk,press,sent}=setup(t,[site],'standard')
  game.choose([site])
  press('Backquote',{code:'Backquote'})
  assert.ok(desk.open)
  press('B')
  press('B',{},'keyup')
  assert.equal(sent[0].kind,'sc2_battlecruiser')
  assert.ok(desk.open)
  press('Backquote',{code:'Backquote'},'keyup')
  assert.ok(!desk.open)
})

test('planetary fortress keeps classic SCV production separate from stop',t=>{
  const site=unit(1,'sc2_planetary_fortress')
  const {game,press,sent}=setup(t,[site],'standard')
  game.choose([site])
  press('S')
  press('Shift+S')
  assert.equal(sent.length,2)
  assert.equal(sent[0].kind,'sc2_scv')
  assert.equal(sent[1].action,'stop')
})
