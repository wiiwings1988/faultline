import {ProductionOrders} from './application/production.ts'
import {ConsoleInput} from './presentation/console.ts'
import {Session} from './application/session.ts'
import {WorkerMatch} from './platform/match.ts'
import {Sound} from './platform/sound.ts'
import {UnitVoices} from './presentation/voice/index.ts'
import {defaultVoicePack,voicePacks,type VoicePackId} from './presentation/voice/bank.ts'
import {createSound} from './platform/heat.mjs'
import {Stage} from './presentation/stage/index.mjs'
import {BattlefieldInput} from './presentation/input.ts'
import {Hud} from './presentation/hud/index.ts'
import {GameShell,type ShellScreen} from './presentation/shell/index.ts'
import {mapLayout,installLocalRegion,hasRelief,type Frame,type MapId,type Pos,type DamageKind,type Scenario} from './domain/shared.ts'
import {makeLocalRegion,type LocalData} from './domain/field-layout.ts'
import {readLocalMap} from './platform/local-map.ts'
import {terrainIndex} from './presentation/map-logic.ts'

const loading=document.getElementById('loading')!
function fail(message:string) {
  loading.hidden=false
  loading.textContent='训练场加载失败，请使用支持 WebGL 2 的桌面浏览器。'+message
}

async function boot() {
  const manual=new URLSearchParams(location.search).get('test')==='1'
  const arena=document.querySelector<HTMLCanvasElement>('#arena')!
  const stage=new Stage(arena,document.querySelector<HTMLCanvasElement>('#labels')!)
  await stage.load()
  const visual=new URLSearchParams(location.search)
  const requested=visual.get('map')
  const initialMap:MapId=requested==='storm'||requested==='coastal'?requested:'training'
  stage.configureEnvironment({scene:visual.get('scene')==='terrain'||initialMap!=='training'&&visual.get('scene')!=='whitebox'?'terrain':'whitebox',
    weather:['clear','rain','snow','sand','wind'].includes(visual.get('weather')??'')?visual.get('weather'):'clear',creep:visual.get('creep')==='1',fogVisible:visual.get('fog')!=='0'})
  const sound=new Sound(), exhaust=createSound()
  const match=new WorkerMatch(manual,accept,fail)
  let currentVoicePack:VoicePackId=visual.get('voice')==='sc2'?'sc2':defaultVoicePack
  const hasVoices=Object.values(voicePacks).some(bank=>Object.keys(bank).length>0)
  const voices=hasVoices ? new UnitVoices(voicePacks[currentVoicePack],sound.voice,point=>{
    const {x,y,w,h}=stage.camera.bounds()
    return point.x>=x && point.x<=x+w && point.y>=y && point.y<=y+h
  }) : undefined
  const session=new Session(match,stage.camera,sound,voices)
  const desk=new ConsoleInput(session,new ProductionOrders(session,match))
  const input=new BattlefieldInput(arena,desk,stage.camera,p=>stage.pick(p),document.getElementById('marquee')!)
  const hudHost=document.getElementById('hud')!
  const hud=new Hud(hudHost,(id,shift)=>desk.use(id,shift),(p,right,append)=>session.map(p,right,append))
  let pendingLayout:LocalData|undefined
  let pendingLocalName=''
  let shell:GameShell|undefined

  async function inspectLocalFile(file:File) {
    const data=await readLocalMap(file,terrainIndex)
    const region=makeLocalRegion(data)
    pendingLayout=data
    pendingLocalName=file.name
    const summary=[(data.columns??512)/4+' × '+(data.rows??512)/4,data.starts.length+' 个出生点',
      data.minerals.length+' 处矿点',data.vents.length+' 处气井'].join(' · ')
    const loaded={name:file.name,summary,region}
    shell?.syncLocal(loaded)
    return loaded
  }

  async function startMatch(map:MapId,scenario:Scenario,autoStart:boolean,mapName='') {
    if(map==='local'){
      if(!pendingLayout)throw Error('请先选择一张本地地图')
      const data=pendingLayout
      const region=makeLocalRegion(data)
      await match.prepareLocal(data,scenario)
      installLocalRegion(region)
    }
    input.clear()
    if(map!=='training')stage.configureEnvironment({scene:'terrain',creep:false})
    const label=mapName||(map==='local'&&pendingLocalName?'本地 · '+pendingLocalName:'')
    if(autoStart)desk.launch(scenario,map,label)
    else{
      session.mapName=label
      desk.selectMap(map)
    }
  }

  stage.mountEnvironmentControls(document.body,async (map:MapId)=>{
    await startMatch(map,session.scenario,false)
  },(cause:DamageKind)=>session.debugDeath(cause),async (file:File)=>{
    return (await inspectLocalFile(file)).summary
  },(team:0|1)=>{
    desk.close()
    session.debugMarine(team)
  },{
    get:()=>currentVoicePack,
    set:(pack:string)=>{
      if(pack!=='sc1'&&pack!=='sc2')return
      currentVoicePack=pack
      voices?.setBank(voicePacks[pack])
    }
  })
  const directKeys=['map','scene','weather','creep','fog','maps','overview','direct']
  const openMenu=visual.get('menu')==='1'||(!manual&&!directKeys.some(k=>visual.has(k)))
  const initialScreen:ShellScreen=openMenu?'home':'battle'
  shell=new GameShell(document.body,{
    async launch({map,scenario,mapName}){await startMatch(map,scenario,true,mapName)},
    async quickTest(){await startMatch('training','training',true)},
    loadLocal:inspectLocalFile,
    toggleMute:()=>session.use('mute'),
    isMuted:()=>session.muted,
    playClick:(error=false)=>sound.play(error?'error':'click'),
    onScreenChange:(screen:ShellScreen)=>{
      const shelled=screen!=='battle'
      desk.shelled=shelled
      hudHost.hidden=shelled
      if(shelled)input.clear()
      stage.resize()
    }
  },initialScreen,initialMap,session.scenario)
  desk.navigate=target=>shell?.open(target,session.scenario,session.mapId)
  if(!openMenu&&visual.get('maps')==='1')stage.controls.openMaps()

  function playAt(name:string,point:Pos) {
    const {x,y,w,h}=stage.camera.bounds()
    if(point.x>=x&&point.x<=x+w&&point.y>=y&&point.y<=y+h) sound.play(name,(point.x-x)*2/w-1)
  }
  function accept(frame:Frame) {
    const fresh=desk.accept(frame)
    if (fresh) { input.clear(); stage.camera.reset() }
    session.accept(frame)
    stage.accept(frame,performance.now(),session.running ? playAt : undefined)
    if(fresh&&frame.map==='coastal')stage.camera.look(mapLayout('coastal').homes[0])
    if(fresh&&hasRelief(frame.map))stage.focusStorm('base')
    if(fresh&&frame.map===initialMap&&frame.map!=='training'&&visual.get('overview')==='1')stage.overview()
    for(const event of frame.fx) {
      if (event.type==='hurt'||event.subject) continue
      if (event.type==='ready') { if(event.team===0) sound.play('ready'); continue }
      playAt(event.type,event)
    }
  }
  const unlock=()=>{sound.unlock();exhaust.unlock()}
  const silence=()=>voices?.silence()
  if(voices) {
    window.addEventListener('blur',silence)
    document.addEventListener('visibilitychange',silence)
  }
  window.addEventListener('pointerdown',unlock,true)
  window.addEventListener('keydown',unlock,true)
  window.addEventListener('resize',()=>stage.resize())
  arena.addEventListener('webglcontextlost',()=>fail('图形上下文已丢失，请重新打开页面。'))
  let last=performance.now(), id=0
  const state=()=>desk.view(input.cursor)
  function render(now:number) {
    const dt=Math.min(.08,Math.max(0,(now-last)/1000))
    last=now
    if (session.ready) {
      input.update(dt)
      session.advance(dt)
      if (desk.shelled && shell) {
        stage.drawMenu(shell.dioramaState,now)
        exhaust.update([],true,0)
      } else {
        const v=state()
        stage.draw(v,session.ping,now,!manual && session.running,session.running ? playAt : undefined)
        hud.render(v)
        exhaust.update(v.frame.entities.flatMap(e=>e.firebat?[e.firebat]:[]),!session.running||session.muted,stage.ventTail)
      }
      loading.hidden=true
    }
    id=requestAnimationFrame(render)
  }
  if (manual) Object.assign(window,{trainingProbe:{
    view:()=>session.ready?state():undefined,
    project:(x:number,y:number,h=0)=>stage.camera.project(x,y,h),
    environment:()=>stage.environmentSnapshot(),
    step:(ticks:number)=>match.step(ticks)
  }})
  window.addEventListener('pagehide',event=>{
    silence()
    if(event.persisted) return
    window.removeEventListener('blur',silence)
    document.removeEventListener('visibilitychange',silence)
    sound.voice.dispose()
    cancelAnimationFrame(id)
    shell?.dispose()
    input.dispose()
    match.dispose()
    stage.dispose()
  })
  if(initialMap!=='training')desk.selectMap(initialMap)
  else session.reset()
  id=requestAnimationFrame(render)
}
boot().catch(error=>{console.error(error); fail(String(error))})
