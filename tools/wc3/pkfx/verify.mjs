// Scoped acceptance using only the root entry and normal stage renderer.
// No injected FX implementation. A separate load pass exercises the full
// local catalogue independent of the current map's roster.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
import {captureStage} from '../bladestorm/arena.mjs'
import {fixture} from '../bladestorm/scenario.mjs'

const gl=process.argv.includes('--webgl')
const full=process.argv.includes('--all')
const entry=new URL('../../../StarCraft3.html',import.meta.url)
const dir=fileURLToPath(new URL('../../../.work/pkfx-all/'+(gl?'gl':'gpu')+'/',import.meta.url))
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--mute-audio']})
const errors=[],warnings=[]
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.on('pageerror',e=>{errors.push(e.stack);console.error(e.stack?.slice(0,420))})
  page.on('console',m=>{if(['error','warning'].includes(m.type()))warnings.push(m.text().slice(0,330))})
  await page.route(/^https?:/,route=>route.abort())
  await page.addInitScript(captureStage)
  entry.search='?test=1&map=training&scene=terrain&ai=none'+(gl?'&backend=webgl2':'')
  await page.goto(entry.href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.bladeStage?.args && window.trainingProbe?.view()?.frame?.tick===0,null,{timeout:90000})
  const data=fixture()
  const init=await page.evaluate(async ({frames,hz,hero})=>{
    const ctx=window.bladeStage
    ctx.controlled=true
    const {stage,draw}=ctx,view=ctx.args[0],camera=stage.camera
    const fx=stage.actors.wcEffects,art=fx.heroArt,player=art.pkb
    const origin=performance.now()
    let step=-1,frame
    function accept(i){
      const f=frames[i]
      frame={...view.frame,tick:f.tick,fx:f.fx,entities:f.entities,playerRace:'wc_orc',aiRace:'wc_human',
        rules:'warcraft',rosterMode:'sc2',viewerTeam:0,winner:undefined,upgrades:[],fog:undefined}
      stage.accept(frame,origin+i*1000/hz,()=>{})
      step=i
    }
    accept(0)
    await Promise.all([...stage.actors.actors.values()].map(a=>a.body?.ready))
    const load=performance.now()
    await stage.actors.prewarmWarcraft(stage.renderer,camera.camera)
    await art.opening
    const warm=performance.now()-load
    const actor=stage.actors.actors.get(hero)
    if(!actor?.body.rig || !player.batch)throw Error('Missing PKB player or actor')
    camera.factor=1.72;camera.resize()
    stage.visibility.mesh.visible=false
    const style=document.createElement('style')
    style.textContent='body *{visibility:hidden!important} canvas#arena,canvas#labels{visibility:visible!important}'
    document.head.appendChild(style)
    ctx.show=(i,f=1)=>{
      while(step<i)accept(step+1)
      camera.look({x:842,y:668})
      stage.previousDraw=null
      const state={...view,frame,selection:[],playerRace:'wc_orc',tutorial:undefined,
        tutorialBase:undefined,modal:undefined,mode:'',cursor:null,view:camera.bounds(),playing:false,speed:1}
      draw.call(stage,state,null,origin+(i+f)*1000/hz,true,()=>{},undefined)
      const b=player.batch
      return {i,spin:actor.body.active?.name,owned:player.activeActors.has(hero),count:b.count,
        errors:b.invalid,dropped:b.dropped,calls:b.drawCalls,states:player.states.size}
    }
    ctx.show(0)
    const r=document.querySelector('#arena').getBoundingClientRect()
    return {warm,backend:stage.renderer.userData.backend,tracks:player.library.tracks.size,
      clip:{x:Math.round(r.x+r.width/2-360),y:Math.round(r.y+r.height/2-210),width:720,height:420}}
  },data)
  console.log('stage',init)
  const {born}=data
  const rows=[]
  for(const i of [born-1,born,born+6,born+34,born+75,born+130,born+140,born+141,born+170]){
    const row=await page.evaluate(i=>window.bladeStage.show(i),i)
    console.log(JSON.stringify(row));rows.push(row)
    if(i===born+34 || i===born+170){
      if(i===born+170)assert.ok(row.count<rows[3].count,'spin did not drain')
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      await page.screenshot({path:dir+'tick-'+i+'.png',clip:init.clip})
      if(i===born+34)assert.deepEqual(await page.evaluate(i=>window.bladeStage.show(i),i),row)
    }
  }
  const timings=await page.evaluate(async()=>{
    const ctx=window.bladeStage,{stage}=ctx
    const player=stage.actors.wcEffects.heroArt.pkb
    const T=ctx.require('vendor/three/build/three.module.js')
    const keys=['searingarrowmissile','flight-moonpriestessmissile','impalemisstarget','@beams']
    const holder=new T.Group()
    await player.prepare(keys)
    player.warm(keys,holder,texture=>stage.renderer.initTexture(texture))
    await stage.renderer.compileAsync(holder,stage.camera.camera,stage.scene)
    holder.clear()
    const p=new T.Vector3(),q=new T.Vector3(),dir=new T.Vector3(1,0,0)
    const times=[]
    let count=0,calls=0,invalid=0,dropped=0
    const ids=new Set(),fail=new Set()
    for(let frame=0;frame<121;frame++){
      const start=performance.now()
      player.begin(stage.camera.camera,null,frame/60,null,true)
      player.limit=128
      for(let j=0;j<64;j++){
        const t=(frame/60+j*.017)%1
        const key=keys[j%4]
        p.set(690+t*236,25,565+4*j)
        q.set(920,22,565+4*j)
        const ok=key==='@beams'?player.beam('CLPB',p,q,t,j):player.render(key,p,dir,t,1,1,j)
        if(ok)ids.add(key)
        else fail.add(key)
      }
      player.finish()
      times.push(performance.now()-start)
      const b=player.batch
      count=Math.max(count,b.count); calls=Math.max(calls,b.drawCalls)
      invalid+=b.invalid; dropped+=b.dropped
    }
    const cold=times.shift()
    times.sort((a,b)=>a-b)
    return {cold,p50:times[60],p95:times[114],max:times.at(-1),count,calls,invalid,dropped,keys:[...ids],fail:[...fail]}
  })
  console.log('64 instances, CPU submission (ms)',timings)
  const extra=await page.evaluate(async()=>{
    const {stage,require}=window.bladeStage
    const T=require('vendor/three/build/three.module.js')
    const player=stage.actors.wcEffects.heroArt.pkb
    const {wcPortraitProvider,portraitPack}=require('presentation/models/wc3/portrait.js')
    const keys=['action-rifleimpact','damage-largebuildingfire1','prop-AObr_0','casualty-humanlargedeathexplode']
    const {BattlefieldIBL}=require('presentation/stage/ibl.js')
    const ibl=new BattlefieldIBL()
    await player.prepare(keys)
    const holder=new T.Group()
    player.warm(keys,holder,t=>stage.renderer.initTexture(t))
    await stage.renderer.compileAsync(holder,stage.camera.camera,stage.scene)
    holder.clear()
    // The real radio always owns a WebGL context and a separate IBL,
    // including when the field uses the WebGPU backend.
    const render=new T.WebGLRenderer({alpha:true,antialias:true})
    render.setSize(192,240,false)
    render.toneMapping=T.ACESFilmicToneMapping
    render.toneMappingExposure=1.14
    const rt=new T.WebGLRenderTarget(192,240)
    render.setRenderTarget(rt)
    const portraits={}
    let portraitQuads=0,portraitPixels=0,inView=0
    const corner=new T.Vector3(),box=new T.Box3()
    const clipSpace=new T.Box3(new T.Vector3(-1,-1,-1),new T.Vector3(1,1,1))
    const a=new Uint8Array(192*240*4),b=new Uint8Array(a.length)
    const paint=render.render
    render.render=function(scene,camera,...rest){
      for(const mesh of scene.children)if(mesh.visible && mesh.name.startsWith('WC3 PKB ')){
        portraitQuads=Math.max(portraitQuads,mesh.geometry.drawRange.count/6)
      }
      const live=scene.children.filter(n=>n.visible && n.name.startsWith('WC3 PKB '))
      if(live.length && !portraitPixels){
        paint.call(this,scene,camera,...rest)
        render.readRenderTargetPixels(rt,0,0,192,240,a)
        for(const mesh of live){
          const {drawRange,attributes,index}=mesh.geometry
          for(let i=drawRange.start;i<drawRange.start+drawRange.count;i+=6){
            box.makeEmpty()
            for(let j=0;j<6;j++){
              corner.fromBufferAttribute(attributes.position,index.getX(i+j)).project(camera)
              box.expandByPoint(corner)
            }
            if(box.intersectsBox(clipSpace))inView++
          }
        }
        for(const n of live)n.visible=false
        paint.call(this,scene,camera,...rest)
        render.readRenderTargetPixels(rt,0,0,192,240,b)
        for(const n of live)n.visible=true
        for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])portraitPixels++
      }
      return paint.call(this,scene,camera,...rest)
    }
    try{
      for(const kind of ['wc3_Hamg','wc3_ngir','wc3_ugol','wc3_obea','wc3_ewsp']){
        const portrait=await wcPortraitProvider.load(player.library.loader,portraitPack(kind))
        const actor=wcPortraitProvider.create(portrait,ibl)
        await player.prepare([portrait.pkbKey])
        portraitQuads=portraitPixels=inView=0
        try{
          for(let step=0;step<90;step++){
            const t=step/15
            actor.paint(render,t,7,0,step>30 && step<70,false,t,
              {kind,race:kind==='wc3_ewsp'?'wc_nightelf':'wc_human',form:''})
          }
          portraits[kind]={portraitQuads,portraitPixels,inView}
        }finally{actor.dispose()}
      }
    }finally{
      render.render=paint
      render.setRenderTarget(null)
      ibl.dispose()
      rt.dispose()
      render.dispose()
    }
    const times=[],point=new T.Vector3(),dir=new T.Vector3(1,0,0),issued=new Set()
    const jobs=player.library.jobs.size
    let peak=0,batches=0,dropped=0,invalid=0
    for(let tick=0;tick<121;tick++){
      const then=performance.now()
      player.begin(stage.camera.camera,null,tick/60,null,true)
      player.limit=128
      for(let i=0;i<64;i++){
        const key=keys[i%4],t=((i+tick)%46)/60
        point.set(720+(i%8)*25,10,550+Math.floor(i/8)*25)
        if(player.render(key,point,dir,t,1,1,i))issued.add(key)
      }
      player.finish()
      times.push(performance.now()-then)
      peak=Math.max(peak,player.batch.count)
      batches=Math.max(batches,player.batch.drawCalls)
      invalid+=player.batch.invalid
      dropped+=player.batch.dropped
    }
    const first=times.shift()
    times.sort((a,b)=>a-b)
    return {portraits,portraitQuads,portraitPixels,first,p95:times[114],peak,batches,invalid,dropped,issued:[...issued],
      loadsDuringDraw:player.library.jobs.size-jobs}
  })
  console.log('additional bindings',extra)
  const summary={init,rows,timings,extra,errors,warnings}
  if(full){
    summary.replay=await page.evaluate(async()=>{
      const {stage,require}=window.bladeStage,player=stage.actors.wcEffects.heroArt.pkb,lib=player.library
      const T=require('vendor/three/build/three.module.js'),origin=new T.Vector3()
      const ids=Object.keys(lib.catalogueData.tracks).map(Number)
      const output=[]
      // Exercise real GPU submission and read back each graph in isolation.
      // Fit an orthographic camera only for coverage, not art comparison.
      const renderer=stage.renderer,scene=new T.Scene(),size=128
      const target=new T.RenderTarget(size,size,{depthBuffer:false})
      const camera=new T.OrthographicCamera(-1,1,1,-1,.01,1e6)
      const box=new T.Box3(),v=new T.Vector3(),center=new T.Vector3()
      const look=stage.camera.camera.getWorldDirection(new T.Vector3())
      const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
      const previous=renderer.getRenderTarget(),auto=renderer.autoClear
      renderer.setClearColor(0,0)
      renderer.autoClear=true
      renderer.setRenderTarget(target)
      async function read(){
        const batch=player.batch
        for(const g of batch.groups)if(g.mesh.parent!==scene)scene.add(g.mesh)
        box.makeEmpty()
        for(let j=0;j<batch.count*4;j++)box.expandByPoint(v.fromBufferAttribute(batch.position,j))
        box.getCenter(center)
        const radius=Math.max(.001,box.getSize(v).length()*.53)
        camera.position.copy(center).addScaledVector(look,-radius*2-2)
        camera.lookAt(center)
        camera.zoom=1/radius
        camera.updateProjectionMatrix()
        renderer.render(scene,camera)
        const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,size,size)
        let lit=0
        for(let j=0;j<pixels.length;j+=4)if(pixels[j] || pixels[j+1] || pixels[j+2] || pixels[j+3])lit++
        return lit
      }
      for(let i=0;i<ids.length;i+=6){
        const group=ids.slice(i,i+6)
        await Promise.all(group.map(id=>lib.request(id)))
        for(const id of group){
          const track=lib.tracks.get(id)
          if(!track)throw Error('Missing PKB '+id)
          const node={path:id}
          let peak=0,invalid=0,dropped=0,lit=0
          const max=Math.max(...track.frames)
          for(let j=0;j<track.frames.length;j++){
            const t=j/track.fps
            origin.x=t*40
            player.begin(stage.camera.camera,null,t,null,true)
            player.limit=32768
            player.play(node,id,origin,18.75,.4,t,j<track.stop)
            player.finish()
            peak=Math.max(peak,player.batch.count)
            invalid+=player.batch.invalid
            dropped+=player.batch.dropped
            if(!lit && player.batch.count && track.frames[j]>=max*.75)lit=await read()
          }
          output.push({id,peak,invalid,dropped,lit})
          lib.tracks.delete(id)
        }
      }
      renderer.setRenderTarget(previous)
      renderer.setClearColor(clear,alpha)
      renderer.autoClear=auto
      target.dispose()
      return output
    })
    const bad=summary.replay.filter(r=>!r.peak||r.invalid||r.dropped||!r.lit)
    console.log('replayed',summary.replay.length,'invalid or empty',bad.length,bad.slice(0,10))
  }
  writeFileSync(dir+'acceptance.json',JSON.stringify(summary,null,2))
  assert.equal(init.backend,gl?'webgl2':'webgpu')
  assert.ok(rows[3].owned && rows[3].count>4 && !rows[0].owned && !rows.at(-1).owned)
  assert.ok(rows.every(r=>!r.errors && !r.dropped))
  assert.equal(timings.invalid+timings.dropped,0)
  assert.equal(timings.keys.length,4)
  assert.equal(extra.invalid+extra.dropped+extra.loadsDuringDraw,0)
  assert.deepEqual(warnings.filter(text=>/GPUValidationError|Invalid (TextureView|CommandBuffer|BindGroup)|GL_INVALID/.test(text)),[])
  assert.ok(extra.portraits.wc3_Hamg.portraitQuads>0)
  for(const sample of Object.values(extra.portraits))if(sample.inView)assert.ok(sample.portraitPixels>0)
  assert.ok(extra.portraitPixels>0 && extra.portraitQuads>0 && extra.peak>0 && extra.issued.length===4)
  if(full)assert.ok(summary.replay.length===823 && summary.replay.every(r=>r.peak && r.lit && !r.invalid && !r.dropped))
  assert.deepEqual(errors,[])
}finally{
  writeFileSync(dir+'console.json',JSON.stringify({errors,warnings},null,2))
  await browser.close()
}
