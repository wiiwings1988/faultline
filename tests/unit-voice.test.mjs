import assert from 'node:assert/strict'
import test from 'node:test'
import {Session} from '../src/application/session.ts'
import {UnitVoices} from '../src/presentation/voice/index.ts'
import {priority} from '../src/presentation/voice/bank.ts'
import {VoiceChannel} from '../src/platform/voice.ts'

const firebat=(id,mode='idle',heat=0)=>({
  id, kind:'firebat', team:0, hp:240, x:100, y:80, angle:0, order:'idle',
  firing:mode==='push'||mode==='basic', firebat:{mode,heat,yaw:0,timer:0}
})
const lines=Object.fromEntries(Object.keys(priority).map(cue=>[cue,[cue]]))
function setup(units,bank={firebat:lines,ranger:lines}) {
  const played=[], stopped=[]
  const voices=new UnitVoices(bank,{
    play(id,clip){ played.push([id,clip]); return true },
    stop:id=>stopped.push(id)
  },point=>point.x>=0)
  const session=new Session({rate(){},command(){},reset(){}},{look(){}},{play(){},mute(){}},voices)
  const frame=(tick,entities=units,fx=[])=>session.accept({tick,entities,fx,winner:null})
  frame(0)
  session.use('start')
  return {session,frame,played,stopped}
}

test('a mixed group answers once per action, ignoring automatic selection and acquisition',()=>{
  const ranger={...firebat(2),kind:'ranger',firebat:undefined}
  const group=[ranger,firebat(3)]
  const {session,frame,played}=setup(group)
  frame(1,[ranger,firebat(3,'basic')])
  assert.deepEqual(played,[])
  session.box(group,false,false)
  session.target({x:250,y:80},true,false)
  session.use('advance')
  session.target({x:280,y:90},false,false)
  assert.deepEqual(played,[[2,'select'],[2,'move'],[2,'attack']])
  frame(50,[...group,firebat(4),firebat(5)],[{type:'ready',team:0},{type:'ready',team:0}])
  assert.deepEqual(played.slice(3),[[4,'ready']])
})

test('repeated idle clicks unlock one quip, mute and restart discard pending state',()=>{
  const group=[firebat(1)]
  const {session,frame,played,stopped}=setup(group)
  frame(1)
  for(let i=0;i<5;i++) session.choose(group)
  assert.deepEqual(played,[[1,'select'],[1,'repeat']])
  stopped.length=0
  session.use('mute')
  assert.deepEqual(stopped,[undefined])
  session.choose(group)
  frame(20,[firebat(1,'push',.1)])
  session.use('mute')
  frame(21,[firebat(1,'push',.11)])
  assert.equal(played.length,2)
  session.reset()
  frame(0)
  session.use('start')
  frame(1)
  session.choose(group)
  assert.deepEqual(played.slice(2),[[1,'select']])
})

test('Q speaks on confirmed edges only, separating early release from forced venting',()=>{
  const {session,frame,played}=setup([firebat(7)])
  session.use('push')
  session.target({x:200,y:80},false,false)
  assert.deepEqual(played,[])
  const step=(tick,mode,heat)=>frame(tick,[firebat(7,mode,heat)])
  step(1,'push',.01)
  step(20,'idle',.14)
  step(40,'push',.01)
  step(110,'push',.59)
  assert.deepEqual(played.map(p=>p[1]),['skillStart','skillCancel','skillStart'])
  step(111,'push',.6)
  step(159,'push',1)
  step(160,'vent',1)
  step(190,'vent',.25)
  step(200,'idle',0)
  step(220,'idle',0)
  assert.deepEqual(played.slice(3),[[7,'skillPeak'],[7,'skillExhausted'],[7,'skillReady']])
})

test('loss interrupts its own speaker and uses the cause, even without a registered clip',()=>{
  const units=[1,2,3,4].map(id=>firebat(id))
  const {frame,played,stopped}=setup(units)
  stopped.length=0
  for(const [i,cause] of ['impact','fire','explosive','impact'].entries()){
    frame(20*(i+1),units.slice(i+1),[{type:'blast',team:0,subject:units[i],cause,x:i===3?-1:100,y:80}])
  }
  assert.deepEqual(stopped,[1,2,3,4])
  assert.deepEqual(played,[[1,'death'],[2,'burnt'],[3,'exploded']])
  const empty=setup(units,{firebat:{select:[]}})
  empty.session.choose(units)
  empty.frame(1,[],[{type:'blast',team:0,subject:units[0],cause:'impact',x:100,y:80}])
  assert.deepEqual(empty.played,[])
  assert.equal(empty.stopped.at(-1),1)
  assert.deepEqual(empty.stopped.filter(id=>id!==undefined),[1])
})

test('a simultaneous pickup and casualty interrupt their own lines, not unrelated infantry',()=>{
  const units=[1,2,3,4].map(id=>firebat(id))
  const {frame,session,played,stopped}=setup(units)
  session.choose([units[1]])
  assert.deepEqual(played,[[2,'select']])
  stopped.length=0
  frame(1,[],[{type:'blast',team:0,subject:units[0],cause:'impact',x:100,y:80}])
  assert.deepEqual(stopped,[2,1])
  assert.deepEqual(played.at(-1),[1,'death'])
})

test('a rejected response does not consume the first variant or its cooldown',()=>{
  const calls=[], unit=firebat(1)
  const voices=new UnitVoices({firebat:{move:['first','second']}},{
    play(id,clip){ calls.push(clip); return calls.length>1 },stop(){}
  },()=>true)
  voices.accept({tick:1,entities:[unit],fx:[],winner:null},true)
  for(let i=0;i<3;i++) voices.input('move',[unit])
  assert.deepEqual(calls,['first','first'])
})

test('muting during decode cancels playback, empty and remote clips never reach the decoder',async()=>{
  const voice=new VoiceChannel(), decoded=[], started=[]
  voice.bind({
    state:'running', decodeAudioData:()=>new Promise(resolve=>decoded.push(resolve)),
    createBufferSource:()=>({connect(){},start(){started.push(true)}})
  },{})
  assert.equal(voice.play(1,'data:audio/wav;base64,',1),false)
  assert.equal(voice.play(1,'https://example.invalid/voice.wav',1),false)
  assert.equal(decoded.length,0)
  assert.equal(voice.play(1,'data:audio/wav;base64,AA==',1),true)
  assert.equal(decoded.length,1)
  voice.mute(true)
  voice.mute(false)
  decoded[0]({})
  await Promise.resolve()
  assert.deepEqual(started,[])
})
