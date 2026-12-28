import assert from 'node:assert/strict'
import test from 'node:test'
import {
  GraphicsQualityManager, GRAPHICS_PRESETS, QUALITY_PROFILES, evaluateGraphicsChangeRisk,
  formatQualitySummary, isGraphicsQualityMode,
} from '../src/presentation/quality.ts'
import {renderSettingsModal} from '../src/presentation/ui/shared/settings-modal.ts'

const modes=['auto','low','medium','high','ultra','cinematic']
function browser(t,{cores=12,memory=8,search='',storage={}}={}){
  const entries=new Map(Object.entries(storage))
  const install=(key,value)=>{
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key])
  }
  const location={search,protocol:'file:'}
  install('location',location)
  install('navigator',{hardwareConcurrency:cores,deviceMemory:memory})
  install('localStorage',{
    getItem:key=>entries.get(key)??null,
    setItem:(key,value)=>entries.set(key,value),
    removeItem:key=>entries.delete(key),
  })
  return {entries,location}
}
function device(name,options={}){
  const g=new GraphicsQualityManager()
  const info={description:name}
  const backend={isWebGPUBackend:true,adapter:{info,isFallbackAdapter:options.software}}
  if(options.viaDevice){delete backend.adapter;backend.device={adapterInfo:info}}
  g.detectDevice({renderer:{backend}})
  return g
}
function frames(g,seconds,dt=1000/60,battlefield=true){
  let changes=0
  for(let i=0;i<Math.ceil(seconds*1000/dt);i++)if(g.recordFrame(dt,true,battlefield))changes++
  return changes
}

test('all five lighting grades use matching quality controls and distinct manual labels',t=>{
  browser(t)
  assert.deepEqual(GRAPHICS_PRESETS.map(x=>x.id),modes)
  const g=device('Apple M4 Pro')
  for(const [i,id] of modes.slice(1).entries()){
    const p=QUALITY_PROFILES[id]
    assert.equal(p.indirectQuality,i)
    assert.equal(p.aoQuality,i)
    assert.equal(p.shadowMapSize,[512,1024,2048,3072,4096][i])
    assert.equal(p.maxWidth,[1280,1920,2400,2400,3072][i])
    g.setMode(id)
    const html=renderSettingsModal(true,'grid','en',false,'stream',undefined,g.snapshot())
    assert.deepEqual([...html.matchAll(/data-quality="(\w+)"/g)].map(m=>m[1]),modes)
    assert.ok(html.includes('aria-checked="true" class="sg-seg-btn active" data-ui-cmd="set-graphics-quality" data-quality="'+id+'"'))
    assert.equal(formatQualitySummary(g.snapshot()),p.label+'（手动）')
  }
  assert.equal(QUALITY_PROFILES.high.dprCap,QUALITY_PROFILES.ultra.dprCap)
  assert.equal(QUALITY_PROFILES.high.renderScale,QUALITY_PROFILES.ultra.renderScale)
})

test('quality URL overrides stored mode and tweaks for one launch, without overwriting either',t=>{
  const {entries,location}=browser(t,{storage:{'faultline.graphicsQuality':'cinematic','faultline.graphicsOverrides':'{"shadows":false}'}})
  for(const mode of modes){
    location.search='?quality='+mode
    const g=device('Apple M4 Pro')
    assert.equal(g.mode,mode)
    assert.equal(g.tier,mode==='auto'?'high':mode)
    assert.equal(g.snapshot().hasOverrides,false)
    assert.ok(isGraphicsQualityMode(mode))
  }
  assert.equal(entries.get('faultline.graphicsQuality'),'cinematic')
  assert.equal(entries.get('faultline.graphicsOverrides'),'{"shadows":false}')
  for(const value of ['unsupported','constructor','__proto__','toString']){
    assert.equal(isGraphicsQualityMode(value),false)
    location.search='?quality='+value
    const g=device('Apple M4 Pro')
    assert.equal(g.mode,'cinematic')
    assert.equal(g.profile.shadows,false)
  }
})

test('manual quality persists and is immune to both fast frames and sustained overload',t=>{
  browser(t)
  for(const mode of modes.slice(1)){
    const g=device('Apple M4 Pro')
    g.setMode(mode)
    assert.equal(frames(g,80,50)+frames(g,80,10),0)
    assert.equal(g.tier,mode)
    assert.equal(device('Apple M4 Pro').mode,mode)
  }
})

test('software, integrated graphics, small memory and HTTP WebGL retain conservative ceilings',t=>{
  const {location}=browser(t)
  for(const [name,tier] of [['SwiftShader','low'],['Intel UHD Graphics 630','low'],['Intel Iris Xe','medium'],['GeForce GTX 1650','medium']]){
    const g=device(name)
    assert.equal(g.tier,tier)
    assert.equal(frames(g,120,10),0)
  }
  assert.equal(device('Unknown',{software:true}).tier,'low')
  assert.equal(device('Generic GPU').tier,'high')
  location.protocol='https:'
  const g=new GraphicsQualityManager()
  g.detectDevice({renderer:{backend:{gl:{getParameter:()=> 'WebGL2'}}}})
  assert.equal(g.tier,'medium')
  navigator.deviceMemory=4
  assert.equal(device('Apple M4 Pro').tier,'low')
  navigator.deviceMemory=8
  navigator.hardwareConcurrency=2
  assert.equal(device('NVIDIA GeForce RTX 4090').tier,'low')
})

test('stable live play can promote a capable WebGPU adapter to ultra despite capped deviceMemory',t=>{
  browser(t)
  for(const name of ['Apple M4 Pro','apple metal-3','GeForce RTX 4080','AMD Radeon RX 7900 XT']){
    const g=device(name,{viaDevice:true})
    assert.equal(g.snapshot().detectedTier,'ultra',name)
    assert.equal(g.tier,'high')
    assert.equal(frames(g,25,16,false),0,'menu frame rate cannot validate the battle')
    g.resetWatchdog()
    assert.equal(frames(g,12),0)
    assert.equal(frames(g,3),1)
    assert.equal(g.tier,'ultra')
    g.resetWatchdog()
    assert.equal(frames(g,90,8.33),0)
    assert.equal(g.tier,'ultra')
    assert.equal(g.mode,'auto')
    assert.equal(g.snapshot().autoDowngraded,false)
  }
})

test('the WebGL menu can identify the GPU family without suppressing a later WebGPU probe',t=>{
  browser(t,{cores:8})
  const g=new GraphicsQualityManager()
  const gl={getParameter:()=> 'ANGLE (Apple, Apple M4 Pro)'}
  assert.equal(g.detectDevice({gl}).isWebGPU,false)
  const renderer={backend:{isWebGPUBackend:true,adapter:{info:{vendor:'apple'}}}}
  const snap=g.detectDevice({renderer})
  assert.equal(snap.isWebGPU,true)
  assert.equal(snap.detectedTier,'ultra')
  assert.equal(g.tier,'high')
  assert.equal(frames(g,15),1)
  assert.equal(g.tier,'ultra')
  assert.equal(g.detectDevice({gl}).isWebGPU,true)
  assert.equal(g.tier,'ultra')
})

test('isolated cold frames, hidden tabs and brief pressure do not cause a downgrade',t=>{
  browser(t)
  const g=device('Generic GPU')
  assert.equal(frames(g,3.7,64),0)
  assert.equal(frames(g,7),0)
  for(const dt of [NaN,0,2,70,216,270,9000])assert.equal(g.recordFrame(dt),false)
  assert.equal(frames(g,4),0)
  for(let i=0;i<200;i++)assert.equal(g.recordFrame(60,false),false)
  const original=Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:true}})
  t.after(()=>original?Object.defineProperty(globalThis,'document',original):delete globalThis.document)
  assert.equal(frames(g,20,50),0)
  document.hidden=false
  assert.equal(frames(g,2.5,48),0)
  assert.equal(frames(g,10),0)
  assert.equal(g.tier,'high')
})

test('continuous pressure steps down one grade, cools down, and recovers only proven grades',t=>{
  const {entries}=browser(t)
  const g=device('Generic GPU')
  const changes=[]
  g.subscribe(s=>changes.push(s.effectiveTier))
  g.setOverride('resolution','1600x900')
  g.setOverride('postDetail',0)
  changes.length=0
  frames(g,13)
  // Align the first complete one-second sample so each cooldown starts
  // on the boundary between calls and can be checked independently.
  g.resetWatchdog(0)
  assert.equal(frames(g,4,20),1)
  assert.equal(g.tier,'medium')
  assert.equal(g.snapshot().autoDowngraded,true)
  g.resetWatchdog(0)
  assert.equal(frames(g,13,40),0)
  assert.equal(frames(g,6,40),1)
  assert.equal(g.tier,'low')
  assert.equal(frames(g,24),0)
  assert.equal(frames(g,4),1)
  assert.equal(g.tier,'medium')
  assert.equal(frames(g,14),1)
  assert.equal(g.tier,'high')
  assert.deepEqual(changes,['medium','low','medium','high'])
  assert.equal(g.profile.maxWidth,1600)
  assert.equal(g.profile.postDetail,0)
  assert.equal(g.profile.aoQuality,0)
  assert.equal(g.snapshot().hasOverrides,true)
  assert.equal(entries.has('faultline.graphicsQuality'),false)
})

test('repeated stalls remain visible when long frames dominate a running battle',t=>{
  browser(t)
  const g=device('Generic GPU')
  g.resetWatchdog(0)
  assert.equal(g.recordFrame(5000),false)
  assert.equal(frames(g,5),0)
  assert.equal(frames(g,6,300),1)
  assert.equal(g.tier,'medium')
})

test('a failed auto promotion is not retried after another stable period',t=>{
  browser(t)
  const g=device('Apple M4 Pro')
  frames(g,16)
  assert.equal(g.tier,'ultra')
  assert.equal(frames(g,7,25),1)
  assert.equal(g.tier,'high')
  assert.equal(frames(g,120),0)
  const prev=g.captureState()
  g.setMode('cinematic',false)
  g.restoreState(prev,false)
  assert.equal(g.tier,'high')
  assert.equal(frames(g,120),0)
})

test('manual trials restore the previous automatic grade, including custom overrides',t=>{
  browser(t)
  const g=device('Generic GPU')
  g.setOverride('shadows',false)
  frames(g,14)
  frames(g,6,20)
  const prev=g.captureState()
  assert.equal(g.tier,'medium')
  assert.equal(evaluateGraphicsChangeRisk({kind:'mode',mode:'cinematic'},g.snapshot()).risky,true)
  g.setMode('cinematic',false)
  assert.equal(g.profile.shadows,true)
  g.restoreState(prev,false)
  assert.equal(g.mode,'auto')
  assert.equal(g.tier,'medium')
  assert.equal(g.profile.shadows,false)
})

test('excessive settings on an interrupted boot reset to a safe automatic tier',t=>{
  const {entries}=browser(t)
  const before=device('Intel UHD Graphics 630')
  assert.equal(evaluateGraphicsChangeRisk({kind:'mode',mode:'ultra'},before.snapshot()).severity,'high')
  before.setMode('cinematic')
  before.armBootGuard()
  assert.equal(entries.get('faultline.graphicsBootGuard'),'pending')
  const after=device('Intel UHD Graphics 630')
  assert.equal(after.mode,'auto')
  assert.equal(after.tier,'low')
  assert.equal(after.snapshot().safeBootRecovered,true)
  assert.equal(entries.get('faultline.graphicsQuality'),'auto')
})
