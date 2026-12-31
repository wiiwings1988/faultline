// Project-local media review. The shipping page renders visible snapshots from
// World and Observer, and the real audio graph plays into muted headless Chrome.
// No system volume, source, worker or game rules are changed by the audit.
import {chromium} from 'playwright'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {resolve, join} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {SC_HERO_SPECS} from '../src/units/sc-hero-catalog.ts'
import {heroVoiceKey} from '../src/presentation/voice/sc-heroes.ts'
import {heroSpellCues} from '../src/presentation/voice/skills.ts'

const root=fileURLToPath(new URL('../',import.meta.url))
const out=join(root,'.work/campaign-heroes/media',process.env.REVIEW_ID || String(Date.now()))
await mkdir(out,{recursive:true})
const ids=process.argv.slice(2)
const langs=process.env.LANGS?.split(',')??['zh','en']
const names=Object.keys(SC_HERO_SPECS)
const rows=names.map(k=>[k,undefined]).concat([['scx_hero_bastion','odin'],['scx_hero_weaver','dragoon']])
const selected=rows.filter(([k,f])=>!ids.length||ids.includes(f??k.slice(9)))
if(!selected.length)throw Error('No matching heroes')
console.log('Review folder',out)
const report=[],errors=[],failed=[]
async function saveVoice(name, rate, raw) {
  const pcm=Buffer.from(raw,'base64')
  const head=Buffer.alloc(44)
  head.write('RIFF');head.writeUInt32LE(36+pcm.length,4);head.write('WAVEfmt ',8)
  head.writeUInt32LE(16,16);head.writeUInt16LE(1,20);head.writeUInt16LE(1,22)
  head.writeUInt32LE(rate,24);head.writeUInt32LE(rate*2,28);head.writeUInt16LE(2,32)
  head.writeUInt16LE(16,34);head.write('data',36);head.writeUInt32LE(pcm.length,40)
  await writeFile(join(out,name),Buffer.concat([head,pcm]))
}
function fixture(kind,form,index) {
  const {race,abilities}=SC_HERO_SPECS[kind]
  const seats=[race,'wc_human'].map((race,team)=>({team,side:team,slotIndex:1,kind:'human',name:race,rules:'warcraft',aiProfile:'none',race}))
  const w=new World('training','sc2','sc2',race,'wc_human','04A',seats)
  const eng=new Sc2Engine(w,new Movement(w))
  const view=new Observer()
  const a=w.add(kind,0,{x:800,y:710}), enemy=w.add('wc3_ogru',1,{x:845,y:710})
  const friend=w.add('sc2_roach',0,{x:810,y:780})
  const step=n=>{for(let i=0;i<n;i++){w.tick++;w.heroes.step()}}
  const use=(how,id,pt)=>eng.issue({action:'ability',ability:'hero:'+how+':'+id,ids:[a.id],target:pt?.id,x:pt?.x,y:pt?.y},0)
  w.tick=200
  w.refresh()
  const prefix=kind.slice(9)
  const spell=prefix==='flicker'?abilities[1]:abilities[0]
  use('learn',spell)
  if(form){
    for(let i=0;i<50&&w.heroes.snapshot(a,0)?.level<6;i++){
      const v=w.add('sc2_battlecruiser',1,{x:910,y:750})
      w.heroes.creditHit(a,v);v.hp=0;w.heroes.onDeath(v)
    }
    use('learn',abilities[3])
    a.energy=a.maxEnergy;use('cast',abilities[3]);step(25)
    if(a.scForm!==form)throw Error('Form activation failed '+kind+' '+a.scForm)
  }
  a.energy=a.maxEnergy
  w.refresh()
  const id=form==='odin'?'scx_bastion_oq':form==='dragoon'?'scx_weaver_dq':spell
  const snapshot=()=>view.frame(w,0,{preserveEvents:true})
  w.events.length=0
  w.emit('ready',a)
  const frame=snapshot()
  const offset=(index+1)*1000
  const encode=e=>({...e,id:e.id+offset})
  const fxOf=e=>({...e,id:(e.id??0)+offset,readyUnitId:e.readyUnitId===undefined?undefined:e.readyUnitId+offset,
    shooterId:e.shooterId===undefined?undefined:e.shooterId+offset,targetId:e.targetId===undefined?undefined:e.targetId+offset,
    subject:e.subject?encode(e.subject):undefined})
  const visible=frame.entities.filter(e=>[a.id,enemy.id,friend.id].includes(e.id)).map(encode)
  const caster=visible.find(e=>e.id===a.id+offset)
  const target=visible.find(e=>e.id===enemy.id+offset)
  if(!caster||!target)throw Error('Actor not visible '+kind)
  const ready=frame.fx.filter(f=>f.type==='ready').map(fxOf)
  w.events.length=0
  const point=prefix==='mind'?friend:prefix==='matron'||prefix==='cinder'?{x:760,y:670}:enemy
  use('cast',id,point)
  step(23)
  const skills=snapshot().fx.filter(f=>f.spellId===id&&f.phase==='cast').map(fxOf)
  w.events.length=0
  a.hp=0
  w.emit('blast',a)
  const death=snapshot().fx.filter(f=>f.type==='blast').map(fxOf)
  return {kind,form,key:heroVoiceKey(kind,form),spell:id,caster,target,visible,ready,skills,death,race}
}
const fixtures=selected.map(([kind,form],i)=>fixture(kind,form,i))
for(const x of fixtures)console.log(x.key,x.spell,'ready/cast/death:',x.ready.length,x.skills.length,x.death.length)


const script=()=>{
  const post=Worker.prototype.postMessage
  Worker.prototype.postMessage=function(msg,...rest){
    if(msg?.type==='reset'&&msg.manual)window.reviewWorker=this
    if(msg?.type==='command')window.sent.push(msg)
    return post.call(this,msg,...rest)
  }
  window.sent=[]
  window.media=[]
  const tracks = new WeakMap(), outputs = new WeakMap()
  const decode=BaseAudioContext.prototype.decodeAudioData
  const hex=data=>[...new Uint8Array(data)].map(b=>b.toString(16).padStart(2,'0')).join('')
  BaseAudioContext.prototype.decodeAudioData=function(bytes,...rest){
    const digest=crypto.subtle.digest('SHA-256',bytes).then(hex)
    const ret=decode.call(this,bytes,...rest)
    ret.then(buffer=>tracks.set(buffer,digest)).catch(()=>{})
    return ret
  }
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(dest,...rest){
    outputs.set(this,dest)
    return connect.call(this,dest,...rest)
  }
  const start=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(...args){
    const digest=tracks.get(this.buffer),gain=outputs.get(this)
    // VoiceChannel routes direct to master. World sounds go through a panner
    // or filter before the compressor, and are excluded by the content digest.
    if(gain instanceof GainNode&&outputs.get(gain)===this.context.destination)window.voiceCtx=this.context
    if(digest&&gain instanceof GainNode&&outputs.get(gain)===this.context.destination&&window.tapReady){
      const capture = window.cueTag?.endsWith('/select')
      const samples=capture? Math.min(1.25,this.buffer.duration*.87):.16
      const tap=new AudioWorkletNode(this.context,'radio-level',{numberOfInputs:1,numberOfOutputs:0,
        processorOptions:{capture,samples}})
      connect.call(this,tap)
      const rec={tag:window.cueTag,peak:0,rms:0,frames:0,duration:this.buffer.duration,sampleRate:this.buffer.sampleRate,gain:gain.gain.value}
      window.media.push(rec)
      digest.then(x=>{rec.sha=x})
      tap.port.onmessage=({data})=>{
        if(data.pcm){
          const bytes=new Uint8Array(data.pcm)
          let s=''
          for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
          data.pcm=btoa(s)
        }
        Object.assign(rec,data,{route:this.context.state,gain:gain.gain.value,done:true})
        // The real output was measured on the audio thread. End this line
        // after capture so the next gesture is not subject to radio priority.
        this.stop()
        tap.port.close()
      }
    }
    return start.apply(this,args)
  }
}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files','--mute-audio','--autoplay-policy=no-user-gesture-required','--disk-cache-size=1048576']})
async function language(lang){
  const context=await browser.newContext({viewport:{width:1200,height:800},reducedMotion:'reduce'})
  const page=await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>{errors.push(String(e).slice(0,600));console.warn('error',errors.at(-1))})
  page.on('console',m=>{const msg=m.text()
    if(m.type()==='error'||(/语音|portrait|头像|声音|WebGL: INVALID/.test(msg)&&m.type()==='warning')){
      errors.push(msg.slice(0,400));if(errors.length<=12)console.warn('console',errors.at(-1))
    }
  })
  await page.addInitScript(script)
  await page.goto(pathToFileURL(resolve(root,'StarCraft3.html')).href+'?test=1&scenario=sc2&roster=sc2&skin=sc2&map=training&scene=terrain&backend=webgl&lang='+lang)
  await page.waitForFunction(()=>window.trainingProbe?.view()?.frame&&window.reviewWorker,null,{timeout:65000})
  await page.locator('#loading').waitFor({state:'hidden',timeout:65000})
  const guide=page.locator('[data-action="tutorial:skip"]:visible')
  if(await guide.count())await guide.first().click()
  await page.mouse.click(460,210)
  const state=await page.evaluate(()=>{
    const p=window.trainingProbe
    if(!p.view().playing||!window.voiceCtx){
      const unit=p.view().frame.entities.find(e=>e.team===0&&e.kind==='sc2_scv')
      if(unit){
        p.select([unit.id])
        p.target({x:unit.x+21,y:unit.y+10},undefined,true)
      }
    }
    p.focus({x:800,y:710})
    const v=p.view()
    window.basis=v.frame
    window.counter=v.frame.tick+100
    window.publish=async(x,what)=>{
      const tick=window.counter+=50
      const fx=(x[what]??[]).map((f,i)=>({...f,id:tick*100+i,tick}))
      const frame={...window.basis,playerRace:x.race,rules:'warcraft',winner:null,entities:x.visible.filter(e=>what!=='death'||e.id!==x.caster.id),tick,fx}
      window.reviewWorker.dispatchEvent(new MessageEvent('message',{data:{frame}}))
      for(let i=0;i<15&&p.view().frame.tick!==tick;i++)await new Promise(requestAnimationFrame)
      if(p.view().frame.tick!==tick)throw Error('Worker replay lost')
    }
    return {playing:v.playing,modal:v.modal,muted:v.muted,language:v.voiceLang,view:v.view,ready:v.frame.tick}
  })
  console.log('initial',state)
  await page.waitForFunction(()=>!!window.voiceCtx)
  await page.evaluate(async()=>{
    const source=`class RadioMeter extends AudioWorkletProcessor{
      frames=0
      peak=0
      power=0
      constructor({processorOptions:{capture,samples}}){
        super()
        this.goal=samples*sampleRate
        if(capture)this.pcm=new Int16Array(Math.ceil(sampleRate*1.7))
      }
      process(input){
        const a=input[0]?.[0]
        if(!a)return true
        let at=this.frames
        for(let x of a){
          this.peak=Math.max(this.peak,Math.abs(x))
          this.power+=x*x
          if(this.pcm)this.pcm[at++]=Math.round(Math.min(1,Math.max(-1,x))*32767)
        }
        this.frames+=a.length
        const rms=Math.sqrt(this.power/this.frames)
        if((this.frames>=this.goal&&this.peak>.02&&rms>.002)||this.frames>sampleRate*1.6){
          this.port.postMessage({rms,peak:this.peak,frames:this.frames,pcm:this.pcm?.slice(0,this.frames).buffer})
          return false
        }
        return true
      }
    }
    registerProcessor('radio-level',RadioMeter)`
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
    try { await window.voiceCtx.audioWorklet.addModule(url) } finally {URL.revokeObjectURL(url)}
    window.tapReady=true
  })
  await page.waitForTimeout(4300)
  for(const x of fixtures){
    const id=x.key
    const spec=JSON.parse(await readFile(join(root,'src/units/sc-hero-voices/'+id+'.spec.json'),'utf8'))
    const paths=spec.recordings[lang]
    const registry={}
    for(const [cue,list] of Object.entries(paths)){
      registry[cue]=await Promise.all(list.map(async f=>{
        const name=f.split('/').at(-1).replace(/\.(ogg|wav)$/,'.mp3')
        const data=await readFile(join(root,'assets/placeholder-sc2/crosscraft/voices',lang,id,name))
        return createHash('sha256').update(data).digest('hex')
      }))
    }
    const row={id,lang,spell:x.spell,portrait:null,events:{}}
    report.push(row)
    const run=async(cue,kind=cue)=>{
      const tag=lang+'/'+id+'/'+cue,expect=registry[cue]??[]
      const before=await page.evaluate(tag=>{window.cueTag=tag;return window.media.length},tag)
      if(kind==='ready'){
        await page.evaluate(x=>window.publish(x,'ready'),x)
      }else if(kind==='select'){
        await page.evaluate(x=>window.publish(x,''),x)
        const btn=page.locator('[data-action="focus:'+x.caster.id+'"]:visible')
        if(await btn.count()) {
          await btn.first().click({timeout:3200})
          row.selectVia='heroRail'
        }else {
          await page.evaluate(id=>window.trainingProbe.select([id]),x.caster.id)
          row.selectVia='session'
        }
      }else{
        await page.evaluate(async ({x,kind})=>{
          const p=window.trainingProbe
          await window.publish(x,kind)
          if(kind==='move')p.target({x:755,y:660},undefined,true)
          if(kind==='attack')p.target({x:x.target.x,y:x.target.y},x.target.id,true)
        },{x,kind})
      }
      if(expect.length)await page.waitForFunction(({tag,before})=>window.media.slice(before).some(c=>c.tag===tag&&c.sha&&c.done),{tag,before},{timeout:2700,polling:35}).catch(()=>{})
      await page.waitForTimeout(expect.length?95:260)
      const rec=await page.evaluate(({tag,before})=>window.media.slice(before).filter(c=>c.tag===tag),{tag,before})
      for(const r of rec)if(r.pcm){
        r.sample=lang+'-'+id+'-'+cue+'.wav'
        await saveVoice(r.sample,r.sampleRate,r.pcm)
        delete r.pcm
      }
      const ok=expect.length?rec.some(c=>expect.includes(c.sha)&&c.peak>.003&&c.rms>.0001&&c.gain>0&&c.route==='running'):!rec.length
      row.events[cue]={ok,omitted:!expect.length,rec}
      if(!ok)failed.push(tag)
    }
    await run('ready')
    await run('select')
    const card=page.locator('#hud .radio .glass')
    await page.waitForFunction(({id,expect})=>window.trainingProbe.view().selection.some(e=>e.id===expect)&&window.__FAULTLINE_LOADER__.isLoaded('presentation/sc2/packs/radio-'+id+'.js')&&document.querySelector('#hud .radio .glass canvas:last-of-type:not([hidden])'),{id:x.kind,expect:x.caster.id},{timeout:6500,polling:80}).catch(()=>{})
    await page.waitForTimeout(465)
    row.portrait=await page.evaluate(({id,expect})=>{
      const host=document.querySelector('#hud .radio .glass')
      return {selected:window.trainingProbe.view().selection.map(e=>e.id),heading:document.querySelector('#hud .radio .readout')?.textContent,
        loaded:window.__FAULTLINE_LOADER__.isLoaded('presentation/sc2/packs/radio-'+id+'.js'),
        canvas:[...host.querySelectorAll('canvas')].map(c=>[c.width,c.height,c.hidden]),expected:expect,
        sent:window.sent.slice(-2).map(s=>s.type)}
    },{id:x.kind,expect:x.caster.id})
    if(!row.portrait.loaded||!row.portrait.selected.includes(x.caster.id)||!row.portrait.canvas.some(([w,h,hidden])=>w===192&&h===240&&!hidden))failed.push(lang+'/'+id+'/portrait')
    if(await card.count())await card.first().screenshot({path:join(out,lang+'-'+id+'.png'),timeout:3200}).catch(e=>errors.push(e.message.slice(0,160)))
    await run('move')
    await run('attack')
    await run(heroSpellCues[x.spell],'skills')
    await run('death')
    console.log(lang,id,row.selectVia,row.portrait.heading,row.portrait.canvas, Object.entries(row.events).map(([k,v])=>k+':'+(v.ok?v.omitted?'n/a':'ok':'fail/'+v.rec.length)).join(' '))
    await writeFile(join(out,'media.json'),JSON.stringify({report,errors,failed},null,2))
  }
  await context.close()
}
try{for(const lang of langs)await language(lang)}finally{
 await writeFile(join(out,'media.json'),JSON.stringify({report,errors,failed},null,2))
 await browser.close()
}
console.log('Failures:',failed.length,'warnings/errors:',errors.length)
if(failed.length)process.exitCode=1
