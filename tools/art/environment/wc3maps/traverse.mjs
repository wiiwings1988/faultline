// Capture only the battlefield canvas of the real local build. No in-game
// debug endpoint, custom renderer, audio capture or alternate boot page.
import {chromium} from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const id='glacial', out=path.resolve('.work/terrain-benchmarks','walk-final')
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio','--no-first-run','--autoplay-policy=user-gesture-required'],timeout:120000})
const page=await browser.newPage({viewport:{width:1600,height:1152},deviceScaleFactor:1})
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
          window.reviewStage=this;window.benchView=args[0];window.framesAtStage=(window.framesAtStage||0)+1
          return draw.apply(this,args)
        }
      }
    }})
  })
  const url=new URL('../../../../StarCraft3.html?map='+id+'&weather=clear&daytime=day&ai=none&fog=0&view=base',import.meta.url)
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000})
  await page.waitForFunction(()=>window.reviewStage?.lastAcceptedFrame?.tick>50,null,{timeout:135000})
  await page.evaluate(()=>window.reviewStage.appearanceReady)
  await page.locator('#battle-loader-overlay').waitFor({state:'hidden',timeout:100000})
  await page.waitForTimeout(1250)
  const report=await page.evaluate(()=>{
    const s=reviewStage,v=benchView,f=s.lastAcceptedFrame,c=s.camera,r=s.region,l=s.environment.themes?.active
    const workers=f.entities.filter(e=>e.team===0&&e.kind==='wc3_hpea'&&e.hp>0)
    const details={map:s.map,rules:f.rules,team:f.playerRace,tick:f.tick,units:f.entities.filter(e=>e.team===0).map(e=>e.kind),art:l?.surveySurface?.revision??s.environment.belShir?.artRevision,screen:c.rect.toJSON(),center:c.center}
    const site=(x,y)=>({x,y:r.size.height-y})
    let checks=[]
    const test=(name,x,y)=>{
      const p=site(x*48,y*48)
      const screen=c.project(p.x,p.y)
      const hit=c.ground(screen),surface=r.fieldAt(p.x,p.y)
      return {name,x,y,height:r.heightAt(p.x,p.y),pass:r.walkable(p,6),build:r.buildable(p,6),field:surface,hit:Math.hypot(p.x-hit.x,p.y-hit.y)}
    }
    if(r.wcTerrain){
      const q=l.surveySurface
      if(!q?.group.visible||!l.root.visible||!s.environment.following)throw Error('WC3 survey surface disabled')
      details.numMeshes=q.group.children.length
      details.legacy=s.environment.storm.ground.root.children.filter(x=>x.name==='storm.terrace'&&x.visible).length
      const survey=s.environment.storm.ground.warcraftSurvey
      for(const [name,x,y,X,Y] of [['south',53,37,55,42],['east',85,56,90,58],['north',100,109,102,114]]){
        const path=[]
        for(let i=0;i<=12;i++){
          const t=i/12
          path.push(test(name,...(X-x===2?[x-1+4*t,(y+Y)/2]:[(x+X)/2,y-1+4*t])))
        }
        checks.push({name,path})
      }
      for(const kind of [1,2]){
        let best=1e9,point
        for(let z=0;z<survey.height;z++)for(let x=0;x<survey.width;x++){
          const k=z*survey.width+x
          if(survey.wet[k]!==kind)continue
          const d=Math.hypot(x-49*3,z-(128-62.75)*3)
          if(d<best){best=d;point={x:(x+.5)/3,y:128-(z+.5)/3}}
        }
        if(point)checks.push(test(kind===1?'shallow':'deep',point.x,point.y))
      }
    }
    let options=[]
    for(const e of workers){
      let screen=c.project(e.x,e.y,8)
      for(let radius=235;radius>115;radius-=24)for(let k=0;k<48;k++){
        const angle=k*Math.PI/24,x=e.x+radius*Math.cos(angle),y=e.y+radius*Math.sin(angle)
        const target=c.project(x,y),hit=c.ground(target)
        if(target.x<110||target.x>c.rect.width-110||target.y<c.rect.top+120||target.y>c.rect.bottom-100||Math.hypot(hit.x-x,hit.y-y)>1)continue
        if(!r.walkable({x,y},26)||f.entities.some(b=>Math.hypot(b.x-x,b.y-y)<74))continue
        if(![.3,.45,.6,.8].every(t=>r.walkable({x:e.x+(x-e.x)*t,y:e.y+(y-e.y)*t},14)&&!f.entities.some(b=>b.team===0&&b.kind!=='wc3_hpea'&&Math.hypot(b.x-e.x-(x-e.x)*t,b.y-e.y-(y-e.y)*t)<90)))continue
        options.push({id:e.id,from:[e.x,e.y],to:[x,y],screen,target,radius})
      }
    }
    options.sort((a,b)=>b.radius-a.radius)
    return {details,checks,choice:options[0],count:options.length}
  })
  console.log(JSON.stringify(report.details),JSON.stringify(report.choice))
  fs.writeFileSync(out+'/survey.json',JSON.stringify(report,null,2))
  await page.screenshot({path:out+'/start.png'})
  if(!report.choice)throw Error('no worker candidate')
  if(report.details.rules!=='warcraft'||report.details.legacy||report.checks.some(a=>a.path?.some(p=>!p.pass||p.hit>.1)))throw Error('Navigation or picking mismatch')
  const {id:worker}=report.choice
  const current=await page.evaluate(id=>{
    const s=reviewStage,e=s.lastAcceptedFrame.entities.find(e=>e.id===id)
    return s.camera.project(e.x,e.y,11)
  },worker)
  console.log('click',current,await page.evaluate(p=>document.elementFromPoint(p.x,p.y)?.id,current))
  await page.mouse.click(current.x,current.y)
  await page.waitForTimeout(250)
  console.log('selection',await page.evaluate(()=>benchView.selection.map(e=>e.id)))
  await page.waitForFunction(k=>benchView.selection.some(e=>e.id===k),worker,{timeout:2600})
  for(const [name,east,north] of [['west',51.3,39.5],['east',56.8,39.5],['return',51.3,39.5],['ford',49.72,57.55],['blocked',49.17,62.5]]){
    const goal=await page.evaluate(({east,north})=>{
      const s=reviewStage,c=s.camera,r=s.region
      const x=east*48,y=r.size.height-north*48
      c.look({x:x,y:y-r.heightAt(x,y)/Math.tan(c.pitch)})
      s.previousDraw=null
      return {x,y,screen:c.project(x,y),walk:r.walkable({x,y},16),ramp:r.fieldAt(x,y).ramp}
    },{east,north})
    await page.waitForTimeout(450)
    let live=await page.evaluate(k=>benchView.selection.some(e=>e.id===k),worker)
    if(!live)throw Error('Worker lost')
    await page.mouse.click(goal.screen.x,goal.screen.y,{button:'right'})
    await page.mouse.move(396,216)
    const path=[]
    if(name==='east'||name==='return'){
      await page.evaluate(()=>{
        const stream=reviewStage.camera.canvas.captureStream(30)
        const r=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9',videoBitsPerSecond:16000000})
        const chunks=[]
        r.ondataavailable=e=>chunks.push(e.data)
        window.finishWalk=()=>new Promise((res,rej)=>{
          r.onstop=()=>{
            const reader=new FileReader()
            reader.onload=()=>{stream.getTracks().forEach(t=>t.stop());res(reader.result.split(',')[1])}
            reader.onerror=rej
            reader.readAsDataURL(new Blob(chunks))
          }
          r.stop()
        })
        r.start()
      })
    }
    let near=false,passed=false
    for(let i=0;i<124;i++){
      await page.waitForTimeout(205)
      const p=await page.evaluate(k=>{
        const s=reviewStage,e=s.lastAcceptedFrame.entities.find(e=>e.id===k),r=s.region
        if(!e)return null
        const {x,y}=e
        return {tick:s.lastAcceptedFrame.tick,x,y,height:r.heightAt(x,y),ramp:r.fieldAt(x,y).ramp,wet:s.environment.storm.ground.warcraftSurvey.sample(x,y),hp:e.hp}
      },worker)
      if(!p)break
      path.push(p)
      if((p.ramp||p.wet)&&!passed){
        passed=true;await page.screenshot({path:out+'/'+name+'-cross.png'})
      }
      if(Math.hypot(p.x-goal.x,p.y-goal.y)<32){near=true;break}
      if(i>25&&Math.hypot(p.x-path[i-15].x,p.y-path[i-15].y)<1)break
    }
    if(name==='east'||name==='return'){
      const clip=await page.evaluate(()=>finishWalk())
      fs.writeFileSync(out+'/'+name+'.webm',Buffer.from(clip,'base64'))
    }
    const end=path.at(-1)
    console.log(name,JSON.stringify({goal,end,near,passed,n:path.length}))
    fs.writeFileSync(out+'/'+name+'.json',JSON.stringify({name,goal,path,near,passed,errors},null,2))
    await page.screenshot({path:out+'/'+name+'.png'})
    if(name==='blocked'){
      if(goal.walk||near||!end||!path.some(p=>p.wet===1)||path.some(p=>p.wet===2))throw Error('Expected blocked channel')
    }else if(!near||((name==='east'||name==='return')&&!path.some(p=>p.ramp))||(name==='ford'&&end.wet!==1)){
      throw Error('Walk incomplete at '+name)
    }
    if(errors.length)throw Error('Unexpected browser errors')
  }
}catch(e){
 console.log(String(e.stack||e).slice(0,500))
 console.log((await page.locator('body').innerText().catch(()=>'' )).slice(0,340))
 await page.screenshot({path:out+'/failure.png',timeout:5000}).catch(()=>{})
 process.exitCode=1
}finally{await browser.close()}
