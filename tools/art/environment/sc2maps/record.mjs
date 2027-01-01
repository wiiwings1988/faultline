// Capture only the battlefield canvas of the real local build. No in-game
// debug endpoint, custom renderer, audio capture or alternate boot page.
import {chromium} from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import {WC_SCENES} from '../../../../src/presentation/maps/wc-terrain.mjs'
import {SC2_SCENES} from '../../../../src/presentation/maps/sc2-scenes.generated.mjs'

const [id,destination,planFile]=process.argv.slice(2)
const spec=[...SC2_SCENES,...WC_SCENES].find(s=>s.id===id)
if(!spec||!destination)throw Error('record.mjs <map> <output-directory> [shots.json]')
const shots=planFile?JSON.parse(fs.readFileSync(planFile,'utf8')):spec.views.map(([view])=>({view}))
const out=path.resolve(destination)
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio','--no-first-run','--autoplay-policy=user-gesture-required'],timeout:120000})
const page=await browser.newPage({viewport:process.env.HD_TAKE?{width:1920,height:1348}:{width:1600,height:1152},deviceScaleFactor:1})
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,600))})
page.on('console',m=>{
  if(m.type()==='error'||/validation error|invalid shader|uncaptured error/i.test(m.text())){
    errors.push(m.text().slice(0,700))
    if(errors.length<=4)console.error(errors.at(-1))
  }
})
try{
  await page.addInitScript(()=>{
    // Keep access to the Stage instance inside this isolated review page.
    const slot=Symbol()
    Object.defineProperty(HTMLScriptElement.prototype,'factory',{configurable:true,get(){return this[slot]},set(factory){
      if(!this.src.includes('presentation/stage/index.js')&&(!this.src.includes('blob:')||!factory.toString().slice(0,1600).includes('Stage:()=>'))){
        this[slot]=factory
        return
      }
      this[slot]=function(mod,...rest){
        factory(mod,...rest)
        const proto=mod.exports.Stage?.prototype
        if(!proto)return
        const draw=proto.draw
        proto.draw=function(...args){
          window.reviewStage=this
          return draw.apply(this,args)
        }
      }
    }})
  })
  const url=new URL('../../../../StarCraft3.html',import.meta.url)
  url.search=new URLSearchParams({map:id,ai:'none',view:shots[0].view,daytime:'day',weather:'clear',fog:'0'})
  if(process.env.BENCH_RACE)url.searchParams.set('race',process.env.BENCH_RACE)
  if(process.env.TERRAIN_ART==='1')url.searchParams.set('terrainArt','1')
  else if(spec.finish?.legacyQuery&&process.env.KALDIR_ART==='1')url.searchParams.set(spec.finish.legacyQuery,'1')
  console.log(url.href)
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:110000})
  await page.waitForFunction(id=>(window.reviewStage?.region?.sc2Scene?.profile.id??window.reviewStage?.region?.wcTerrain?.id)===id&&
    window.reviewStage.lastAcceptedFrame?.tick>48&&document.querySelector('#hud-time')?.textContent!=='00:00',id,{timeout:140000})
  await page.evaluate(()=>window.reviewStage.appearanceReady)
  await page.locator('#battle-loader-overlay').waitFor({state:'hidden',timeout:100000})
  await page.waitForTimeout(1400)
  if(process.env.HD_TAKE){
    for(let tries=0;tries<3;tries++){
      const h=await page.evaluate(()=>window.reviewStage.camera.canvas.height)
      if(h===1080)break
      if(Math.abs(h-1080)>60)throw Error('Unexpected canvas height '+h)
      await page.setViewportSize({width:1920,height:page.viewportSize().height+1080-h})
      await page.waitForTimeout(850)
    }
  }
  console.log(await page.evaluate(()=>{
    const s=window.reviewStage,c=s.camera.canvas
    const e=s.environment
    if(!e.following||!(e.belShir?.root.visible||e.themes?.active?.root?.visible))throw Error('Original map surface inactive')
    if(s.region.wcTerrain&&new URLSearchParams(location.search).get('terrainArt')!=='1'&&!e.themes?.active?.surveySurface?.group.visible)throw Error('Missing WC3 native terrain')
    return {size:[c.width,c.height],backend:document.querySelector('#environment-backend-status')?.textContent,
      choices:[...document.querySelectorAll('#environment-map option')].map(e=>e.value),
      views:[...document.querySelectorAll('[data-focus]')].map(e=>e.dataset.focus)}
  }))
  await page.screenshot({path:path.join(out,'entry.png')})
  await page.addStyleTag({content:'body *:not(#arena):not(:has(#arena)){visibility:hidden!important} #arena{visibility:visible!important}'})
  // Review-only. Use the project's basic lighting and compositing presets
  // on the same game scene. No object, layout or camera swaps.
  await page.evaluate(()=>{
    const s=window.reviewStage,lights=s.lighting,film=s.composite
    const update=lights.update,render=film.render
    window.takeMode='production'
    lights.update=function(center,env,flash,bounds,overview,cycle){
      if(window.takeMode==='basic'){
        window.basicLightFrames++
        return update.call(this,center,{...env,scene:'whitebox'},0,bounds,overview,0)
      }
      return update.apply(this,arguments)
    }
    film.render=function(...args){
      if(window.takeMode==='basic'){args[6]=true;window.basicPostFrames++}
      return render.apply(this,args)
    }
  })
  let video
  await page.exposeFunction('saveSceneChunk',base64=>fs.appendFileSync(video,Buffer.from(base64,'base64')))
  for(const shot of shots){
    const name=shot.name||shot.view
    if(!/^[a-z0-9_-]+$/.test(name)||!spec.views.some(v=>v[0]===shot.view))throw Error('Invalid shot '+name)
    const stem=path.join(out,name)
    const settings=await page.evaluate(o=>{
      const s=window.reviewStage,c=s.camera
      window.takeMode=o.mode||'production'
      window.basicLightFrames=window.basicPostFrames=0
      const weather=o.weather||'clear'
      s.configureEnvironment({weather,intensity:o.intensity??.84,daytime:o.daytime??'day',thunder:o.thunder??0})
      s.configureEnvironment({fogVisible:false,...(o.windStrength!=null?{windStrength:o.windStrength,windDirection:o.windDirection}:{})})
      s.focusStorm(o.view)
      c.applyDirective({pitchDeg:o.pitch??(.70*180/Math.PI),zoomFactor:o.zoom??1})
      if(o.center){
        const [x,y,h]=o.center, unit=s.region.wcTerrain?48:32,px=x*unit,py=s.region.size.height-y*unit
        c.look({x:px,y:py-(h==null?s.region.heightAt(px,py):(h-6.5)*32)/Math.tan(c.pitch)})
      }
      const {width,height}=c.rect
      return {name:o.view,center:c.center,pitch:c.pitch,scale:c.scale,span:width/(c.scale*(s.region.wcTerrain?48:32)),aspect:width/height,
        weather:s.environment.frameSettings().weather,daytime:s.environment.frameSettings().daytime}
    },shot)
    console.log(name,settings)
    if(shot.waitCover!=null)await page.waitForFunction(level=>window.reviewStage.environment.snowpack.level>=level,shot.waitCover,{timeout:90000})
    await page.waitForTimeout(shot.settle??700)
    settings.surface=await page.evaluate(()=>{
      const e=window.reviewStage.environment
      const stage=window.reviewStage,L=stage.lighting
      const treatment={mode:window.takeMode,basicFrames:[window.basicLightFrames,window.basicPostFrames],
        lights:Object.fromEntries(['sky','key','rim','front'].map(k=>[k,[L[k].color.getHexString(),L[k].intensity]])),
        direction:L.direction.toArray(),size:[stage.camera.canvas.width,stage.camera.canvas.height],tick:stage.lastAcceptedFrame.tick}
      if(treatment.mode==='basic'&&!treatment.basicFrames.every(n=>n>0))throw Error('Basic preset not applied')
      return {treatment,snow:e.snowpack.level,art:e.belShir?.artRevision??e.themes?.active?.surveySurface?.revision??1,wind:e.frameSettings().windDirection}
    })
    console.log('surface',settings.surface)
    // Preserve the unobstructed native viewport, with no labels or scaling.
    const box=await page.locator('#arena').boundingBox()
    await page.screenshot({path:stem+'.png',clip:{x:Math.round(box.x),y:Math.round(box.y),
        width:settings.surface.treatment.size[0],height:settings.surface.treatment.size[1]}})
    if(shot.seconds){
      video=stem+'.webm'
      fs.writeFileSync(video,'')
      settings.clip=await page.evaluate(async o=>{
        const s=window.reviewStage,c=s.camera
        const stream=c.canvas.captureStream(30)
        const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9',videoBitsPerSecond:20000000})
        let flush=Promise.resolve()
        recorder.ondataavailable=e=>{
          flush=flush.then(async()=>{
            const reader=new FileReader()
            const data=await new Promise((resolve,reject)=>{
              reader.onload=()=>resolve(reader.result.split(',')[1])
              reader.onerror=reject
              reader.readAsDataURL(e.data)
            })
            await window.saveSceneChunk(data)
          })
        }
        const done=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=reject})
        const {x,y}=c.center
        const [dx,dy]=o.pan??[0,0]
        const start=performance.now(),tick=s.lastAcceptedFrame.tick
        let peakFlash=0,peakAt=0
        recorder.start(750)
        await new Promise(resolve=>{
          function pan(t){
            if(s.environment.flash>peakFlash){peakFlash=s.environment.flash;peakAt=(t-start)/1000}
            const f=Math.min(1,Math.max(0,(t-start)/(o.seconds*1000)))
            const move=(.5-.5*Math.cos(f*Math.PI))*(s.region.wcTerrain?48:32)
            c.look({x:x+dx*move,y:y-dy*move})
            if(f<1)requestAnimationFrame(pan)
            else resolve()
          }
          requestAnimationFrame(pan)
        })
        recorder.stop()
        await done
        await flush
        for(const track of stream.getTracks())track.stop()
        return {ticks:s.lastAcceptedFrame.tick-tick,peakFlash,peakAt,snow:s.environment.snowpack.level,weather:s.environment.frameSettings().weather,daytime:s.environment.frameSettings().daytime}
      },shot)
      if(settings.clip.ticks<=0||fs.statSync(video).size<4096)throw Error('No running scene '+name)
    }
    fs.writeFileSync(stem+'.json',JSON.stringify({url:url.href,shot,settings,errors},null,2))
  }
  if(errors.length)throw Error(errors.length+' browser errors')
}catch(e){
  console.error(await page.evaluate(()=>document.body?.innerText.slice(0,350)).catch(String))
  await page.screenshot({path:path.join(out,'failed.png'),timeout:5000}).catch(console.error)
  throw e
}finally{await browser.close()}
