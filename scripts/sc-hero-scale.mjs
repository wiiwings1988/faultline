// Compare real, animated in-game rigs in the same camera. No alternate renderer,
// unit overrides, DOM sizing changes or per-character camera adjustments.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'
import {Movement} from '../src/domain/movement.ts'
import {D} from '../src/domain/shared.ts'
import {SC_HERO_UNIT_KINDS as K} from '../src/units/sc-hero-catalog.ts'
const name=process.argv[2]??String(Date.now())
if(!/^[\w-]+$/.test(name))throw Error('invalid run name')
const out='.work/campaign-heroes/scale/'+name+'/'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--allow-file-access-from-files','--ignore-gpu-blocklist','--enable-unsafe-swiftshader','--mute-audio','--disk-cache-size=4096000']})
const page=await browser.newPage({viewport:{width:1680,height:1010},deviceScaleFactor:1})
const errors=[],records={}
page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,200))})
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
try{
 await page.addInitScript(()=>{
  const factories=new WeakMap()
  Object.defineProperty(HTMLScriptElement.prototype,'factory',{get(){return factories.get(this)},set(factory){
    factories.set(this,function(...args){
      const r=factory.apply(this,args),m=args[0].exports
      if(m?.Stage?.prototype?.accept && m.Stage.prototype.draw){
        const create=m.Stage.create
        m.Stage.create=async function(...params){const st=await create.apply(this,params);window.stage=st;return st}
      }
      return r
    })
  }})
  const post=Worker.prototype.postMessage
  Worker.prototype.postMessage=function(msg,...rest){if(msg?.type==='reset'&&msg.manual)window.reviewWorker=this;return post.call(this,msg,...rest)}
 })
 await page.goto(pathToFileURL('StarCraft3.html').href+'?test=1&scenario=sc2&map=training&scene=terrain&ai=none&backend=webgl')
 await page.waitForFunction(()=>window.stage&&window.trainingProbe?.view()?.frame&&window.reviewWorker,null,{timeout:80000})
 await page.locator('#loading').waitFor({state:'hidden',timeout:40000})
 const guide=page.locator('[data-action="tutorial:skip"]:visible')
 if(await guide.count())await guide.first().click()
 records.camera=await page.evaluate(async()=>{
   const st=window.stage,eye=st.camera,draw=st.draw.bind(st)
   st.draw=()=>{}
   eye.reset();eye.look({x:1280,y:832})
   const data=(a)=>{
     const meshStats=[],root=a.body.root
     root.updateWorldMatrix(true,true)
     const pos=eye.project(a.base.position.x,a.base.position.z,a.base.position.y+(a.flyLift||0))
     const canvas=document.createElement('canvas')
     canvas.width=canvas.height=420
     const ctx=canvas.getContext('2d',{willReadFrequently:true})
     const v=root.position.clone()
     let minY=Infinity,maxY=-Infinity
     root.traverseVisible(o=>{
       if(!o.isMesh||o.material?.visible===false||o.material?.opacity===0) return
       const mat=o.material?.name??''
       if(o.isSprite||(!o.isSkinnedMesh && o.material?.transparent && !o.material?.alphaTest) || /glow|splat|team.?circle|smoke|decal|shadow|flare|ribbon|hero.?light|aura|beam|particle|distort/i.test(mat))return
       const geo=o.geometry,attr=geo.attributes.position,num=geo.index?.count??attr.count
       if(num<=6)return
       const coords=[]
       const sky=a.base.position.y+(a.flyLift||0)
       o.skeleton?.update()
       for(let j=0;j<attr.count;j++){
         o.getVertexPosition(j,v);v.applyMatrix4(o.matrixWorld)
         minY=Math.min(minY,v.y-sky);maxY=Math.max(maxY,v.y-sky)
         const p=eye.project(v.x,v.z,v.y)
         coords.push(p.x-pos.x+210,p.y-pos.y+210)
       }
       ctx.beginPath()
       for(let i=0;i<num;i+=3){
         const at=j=>(geo.index?geo.index.getX(j):j)*2
         let ia=at(i),ib=at(i+1),ic=at(i+2)
         const ax=coords[ia],ay=coords[ia+1],bx=coords[ib],by=coords[ib+1],cx=coords[ic],cy=coords[ic+1]
         if((bx-ax)*(cy-ay)-(by-ay)*(cx-ax)<0){ctx.moveTo(ax,ay);ctx.lineTo(bx,by);ctx.lineTo(cx,cy)}
         else{ctx.moveTo(ax,ay);ctx.lineTo(cx,cy);ctx.lineTo(bx,by)}
         ctx.closePath()
         if(i%1800===1797){ctx.fill();ctx.beginPath()}
       }
       ctx.fill()
       meshStats.push([mat,attr.count])
     })
     let area=0
     const px=ctx.getImageData(0,0,420,420).data,xs=Array(420).fill(0),ys=xs.slice()
     for(let i=3;i<px.length;i+=4)if(px[i]>100){area++;xs[(i>>2)%420]++;ys[Math.floor((i>>2)/420)]++}
     const q=(a,p)=>{let s=0;return a.findIndex(x=>(s+=x)>=area*p)}
     return {id:a.e.id,kind:a.e.kind,tag:a.modelTag,form:a.e.heroView?.scForm,scale:root.scale.x,pos,height:1+q(ys,.99)-q(ys,.01),width:1+q(xs,.99)-q(xs,.01),area,minY,maxY,meshes:meshStats}
   }
   window.showSample=async(f,prime)=>{
     reviewWorker.dispatchEvent(new MessageEvent('message',{data:{frame:f}}))
     if(st.lastAcceptedFrame?.tick!==f.tick)throw Error('Did not receive observer frame')
     const view={...trainingProbe.view(),frame:f,view:eye.bounds(),speed:1,modal:null,mode:null,selection:[]}
     for(let i=0;i<(prime?9:3);i++){
       if(prime)await st.actors.awaitPendingLoads()
       st.previousDraw=undefined
       draw(view,null,performance.now(),false)
       if(i!== (prime?8:2))await new Promise(r=>requestAnimationFrame(r))
     }
     const jpg=st.renderer.domElement.toDataURL('image/jpeg',.95)
     return {jpg,rows:[...st.actors.actors.values()].filter(a=>!a.e.hidden).map(data),factor:eye.factor,center:eye.center}
   }
   return {factor:eye.factor,scale:eye.scale,w:st.renderer.domElement.width,h:st.renderer.domElement.height}
 })
 const seats=['terran','wc_human'].map((race,team)=>({team,side:team,slotIndex:1,name:race,race,kind:'human',rules:'warcraft',aiProfile:'none'}))
 const w=new World('training','sc2','sc2','terran','wc_human','04A',seats)
 const obs=new Observer(),engine=new Sc2Engine(w,new Movement(w))
 const wc=['Emoo','Hmkg','Oshd','Hamg','Edem','Ofar','Ekee','Otch','Hpal','Obla','Ulic','Ucrl']
 const loc=(col,row)=>({x:1280+(col-3.5)*118,y:832+(row-1.5)*165+26})
 const heroes=K.map((k,i)=>w.add(k,0,loc(i%4*2+1,i>>2)))
 const refs=wc.map((id,i)=>w.add('wc3_'+id,0,loc(i%4*2,i>>2)))
 const other=['wc3_Hblm','wc3_Ewar','wc3_Udea','wc3_Udre','sc2_marine','wc3_hfoo','sc2_zealot','wc3_ogru'].map((k,i)=>w.add(k,0,loc(i,3)))
 const all=[...heroes,...refs,...other]
 const save=async(tag,actors,angle=1.15,prime=false)=>{
    for(const a of actors){a.angle=angle;a.hullAngle=angle}
    for(let i=0;i<6;i++){w.tick++;w.heroes.step()}
    const f=obs.frame(w,0)
    const res=await page.evaluate(([f,prime])=>showSample(f,prime),[f,prime])
    const image=Buffer.from(res.jpg.split(',')[1],'base64')
    await writeFile(out+tag+'.jpg',image)
    if(image.length<45000)throw Error('Missing battlefield '+tag)
    delete res.jpg
    const r=actors.map(a=>({...res.rows.find(b=>a.id===b.id),name:D[a.kind].name}))
    records[tag]={...res,rows:r}
    console.log(tag,JSON.stringify(r.map(a=>[a.name,a.width,a.height,a.area])))
    await writeFile(out+'metrics.json',JSON.stringify({records,errors},null,2))
    return r
 }
 w.refresh()
 console.log('camera',records.camera)
 await save('front',all,1.15,true)
 await save('side',all,.18)
 await save('rear',all,3.94)
 // Use a flat, navigable patch for the annotated pairing. Nameplates are
 // review overlays on the live browser canvas; there is no scene replacement.
 const labeled=async(tag,rows,extra,caption)=>{
   await page.evaluate(({rows,extra,caption})=>{
     const st=stage,el=st.renderer.domElement
     const wrap=document.createElement('div')
     wrap.id='measure-HUD'
     wrap.style.cssText='position:fixed;left:0;top:0;isolation:isolate;z-index:2147483647;pointer-events:none;overflow:hidden;width:'+el.width+'px;height:'+el.height+'px;font:600 16px "PingFang SC",sans-serif;color:#fff;'
     document.body.append(wrap)
     // Hide the normal HUD only on annotated captures, by lifting the live scene
     // canvas above it. This leaves the projection and the model transforms intact.
     el.style.setProperty('position','fixed')
     el.style.setProperty('z-index','2147483646')
     el.style.setProperty('left','0px')
     el.style.setProperty('top','0px')
     document.querySelector('#hud')?.style.setProperty('visibility','hidden')
     const nodes=[...document.querySelectorAll('body *')].filter(node=>node!==el&&node!==wrap&&!node.contains(el)&&!node.contains(wrap))
     for(const node of nodes)if(node.getBoundingClientRect().width>0&&node.getBoundingClientRect().height>0){
       node.dataset.priorVisibility=node.style.visibility
       node.style.visibility='hidden'
     }
     const label=(x,y,str,color,style='')=>{
       const a=document.createElement('div');a.textContent=str
       a.style.cssText='white-space:nowrap;position:absolute;transform:translateX(-50%);text-align:center;left:'+x+'px;top:'+y+'px;color:'+color+';background:#0a1522e6;padding:3px 12px 4px;border-radius:3px;'+style
       wrap.append(a)
     }
     const wc='#ffda93',sc='#8ff1fb'
     label(840,0,'','#fff','width:100%;height:61px;border-bottom:1px solid #74909970')
     label(220,12,caption,'white','font-size:23px;letter-spacing:1px;background:transparent')
     label(990,16,'魔兽 III',wc)
     label(1150,16,'星际争霸',sc)
     label(1453,16,'同场实拍   /   1.0×   /   训练场', '#d4e7f2','background:transparent')
     for(const [i,r] of rows.entries()){
       const wcUnit=r.kind.startsWith('wc3_')
       label(r.pos.x,r.pos.y+(extra?48:31),extra?['奥丁','龙骑士','莽兽','利维坦','休伯利安号'][i]??r.name:r.name,wcUnit?wc:sc,'border-bottom:2px solid currentColor;')
     }
     label(840,el.height-49,extra?'上排为星际变身与召唤单位，下排为魔兽大型单位参照':'每组左侧为魔兽英雄，右侧为星际英雄。按对战职责配对，画面标签仅供比较。','#d5e4ef','font-weight:400;padding:7px 16px')
   },{rows,extra,caption})
   await page.screenshot({path:out+tag+'.jpg',quality:95,clip:{x:0,y:0,width:1680,height:760}})
   await page.evaluate(()=>{
     document.querySelector('#measure-HUD').remove()
     for (const n of document.querySelectorAll('[data-prior-visibility]')){n.style.visibility=n.dataset.priorVisibility;delete n.dataset.priorVisibility}
     document.querySelector('#hud')?.style.removeProperty('visibility')
     for(const k of ['position','left','top','z-index'])stage.renderer.domElement.style.removeProperty(k)
   })
 }
 for(const a of other)a.hidden=true
 for(let i=0;i<12;i++){
   const y=372+(i>>2)*182,x=1280+(i%4-1.5)*242
   Object.assign(heroes[i],{x:x+49,y})
   Object.assign(refs[i],{x:x-49,y})
 }
 w.refresh()
 await page.evaluate(()=>stage.camera.look({x:1280,y:538}))
 const rowset=await save('paired',[...heroes,...refs],1.38)
 await labeled('heroes',rowset,false,'星际三族英雄与魔兽英雄体量对照')
 for(const a of other)a.hidden=false
 await page.evaluate(()=>stage.camera.look({x:1280,y:832}))
 // Mixed infantry with the same camera scale.
 for(let i=0;i<12;i++){
   Object.assign(heroes[i],{x:975+i%4*175,y:366+(i>>2)*164})
   Object.assign(refs[i],{x:1050+i%4*175,y:374+(i>>2)*164})
 }
 for(let i=0;i<8;i++)Object.assign(other[i],{x:1012+(i%4)*175,y:457+(i>>2)*164})
 w.refresh()
 await page.evaluate(()=>stage.camera.look({x:1280,y:530}))
 await save('group',all,1.15)
 await page.evaluate(()=>stage.camera.look({x:1280,y:832}))
 for(let i=0;i<12;i++)Object.assign(heroes[i],loc(i%4*2+1,i>>2))
 heroes.forEach(a=>{let h=w.heroes.heroes.get(a.id);h.level=6;h.points=6;a.energy=a.maxEnergy})
 const extra1=w.add('sc2_hydralisk',0,{x:heroes[6].x+65,y:heroes[6].y}),extra2=w.add('sc2_mutalisk',0,{x:heroes[6].x-65,y:heroes[6].y})
 const activate=(i,b)=>{
   let a=heroes[i],id='scx_'+a.kind.slice(9)+'_r'
   if(!w.heroes.heroes.get(a.id).ranks.has(id))engine.issue({action:'ability',ability:'hero:learn:'+id,ids:[a.id]},0)
   engine.issue({action:'ability',ability:'hero:cast:'+id,ids:[a.id],target:b?.id,x:b.x,y:b.y},0)
 }
 activate(0,{x:1100,y:705});activate(6,extra1);activate(11,heroes[11]);activate(1,heroes[1])
 for(let i=0;i<25;i++){w.tick++;w.heroes.step()}
 heroes[6].abilityCds.clear();heroes[6].energy=heroes[6].maxEnergy
 activate(6,extra2)
 for(let i=0;i<38;i++){w.tick++;w.heroes.step()}
 const ship=w.actors.find(a=>a.kind==='scx_hyperion')
 const forms=[heroes[1],heroes[11],extra1,extra2,ship]
 assert.deepEqual(forms.map(a=>a?.scForm),['odin','dragoon','brutalisk','leviathan','hyperion'])
 const escorts=['ninf','hmtm','otau','ufro','hgry'].map((k,i)=>w.add('wc3_'+k,0,loc(i,0)))
 const test=[...forms,...escorts]
 for(const a of w.actors)if(!test.includes(a))a.hidden=true
 for(let i=0;i<5;i++){
   Object.assign(forms[i],{x:1280+(i-2)*200,y:i===4?680:675})
   Object.assign(escorts[i],{x:1280+(i-2)*200,y:960})
 }
 const shipFlight=w.heroes.combat.campaign.army.flights[0]
 shipFlight.start=shipFlight.to={x:1680,y:675}
 w.refresh()
 await save('forms',test,1.15,true)
 for(let i=0;i<5;i++)Object.assign(forms[i],{x:1280+(i-2)*200,y:728})
 shipFlight.start=shipFlight.to={x:1680,y:728}
 for(let i=0;i<5;i++)Object.assign(escorts[i],{x:1280+(i-2)*200,y:1008})
 w.refresh()
 await page.evaluate(()=>stage.camera.look({x:1280,y:787}))
 await labeled('special',await save('paired-forms',test,1.15,true),true,'变身与召唤单位体量对照')
 console.log('errors',errors)
 assert.equal(errors.length,0)
} finally {await browser.close()}
