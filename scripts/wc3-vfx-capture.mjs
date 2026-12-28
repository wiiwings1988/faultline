// Browser capture of actual ability commands on the production stage. Run after
// the local build. No alternative player, terrain renderer, or HTML page.
import {chromium} from 'playwright'
import {writeFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {World} from '../src/domain/world.ts'
import {Observer} from '../src/domain/observer.ts'
import {Movement} from '../src/domain/movement.ts'
import {Sc2Combat} from '../src/domain/sc2-combat.ts'
import {Sc2Engine} from '../src/domain/sc2-economy.ts'

const output='.work/wc3-vfx/'
mkdirSync(output,{recursive:true})
const seats=['wc_human','wc_undead'].map((race,team)=>({team,side:team,slotIndex:1,name:race,race,kind:'human',rules:'warcraft',aiProfile:'none'}))
function practice(mode) {
  const w=new World('training','sc2','sc2','wc_human','wc_undead','04A',seats)
  const move=new Movement(w), engine=new Sc2Engine(w,move),combat=new Sc2Combat(w,move),observer=new Observer()
  const spells=[],pairs=[]
  const add=(id,x,y,team=0)=>{
    const a=w.add('wc3_'+id,team,{x:1280+x,y:832+y})
    a.angle=team?Math.PI:0
    a.energy=a.maxEnergy
    return a
  }
  const duel=(id,name,x,y,foe,point=false)=>{
    const caster=add(id,x-90,y+60)
    const enemy=add(foe,x+90,y,1)
    if(name)spells.push({caster,name,enemy,point})
    else pairs.push({caster,enemy})
  }
  if(mode==='fields'){
    duel('Hamg','AHbz',-210,-95,'uabo',true)
    duel('Hblm','AHfs',100,-95,'ogru',true)
    duel('Ekee','AEer',-220,135,'otau')
    duel('Ulic','AUfn',80,135,'hkni')
  }else if(mode==='missiles'){
    duel('Hmkg','AHtb',-180,-130,'otau')
    duel('Udea','AUdc',130,-130,'hfoo')
    duel('esen',null,-220,120,'ogru')
    duel('ucry',null,100,120,'edoc')
    pairs[0].enemy.x-=112
  }else{
    duel('Ofar','AOcl',-240,-125,'ugho')
    add('ucry',-73,-136,1)
    add('ugho',-8,-92,1)
    duel('Nngs','ANfl',125,-125,'ogru')
    duel('Udre','AUcs',-220,110,'hkni',true)
    duel('Hpal','AHhb',100,110,'uabo')
  }
  w.refresh()
  const initial=observer.frame(w,0)
  for(const {caster,enemy} of pairs){
    engine.issue({ids:[caster.id],action:'attack',target:enemy.id},0)
    combat.engage(caster)
  }
  const frames=[]
  for(let tick=1;tick<=22;tick++){
    w.tick=tick
    combat.stepWeapons()
    if(tick===10)for(const {caster,name,enemy,point} of spells){
      for(const op of ['learn','cast'])engine.issue({action:'ability',ids:[caster.id],ability:'hero:'+op+':'+name,
        ...(point?{x:enemy.x,y:enemy.y}:{target:enemy.id})},0)
    }
    w.heroes.step()
    frames.push(observer.frame(w,0))
  }
  const used=frames.flatMap(f=>f.fx.filter(x=>['spell','shot'].includes(x.type)))
  console.log(mode,used.map(f=>[f.tick,f.spellId??f.sourceKind,f.phase??f.travelSeconds]))
  for(const {name} of spells)assert.ok(used.some(f=>f.spellId===name),name+' did not cast')
  return {initial,frames}
}
const samples=['fields','missiles','arcs'].map(mode=>({mode,...practice(mode)}))
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files']})
const page=await browser.newPage({viewport:{width:1344,height:812}})
const errors=[]
page.on('console',m=>{if(m.type()==='error'||m.text().includes('本地法术模型'))errors.push(m.text().slice(0,280))})
page.on('pageerror',e=>errors.push(e.stack?.slice(0,360)))
try {
  await page.addInitScript(()=>{
    const factories=new WeakMap()
    Object.defineProperty(HTMLScriptElement.prototype,'factory',{
      get(){return factories.get(this)},
      set(factory){
        factories.set(this,function(...args){
          const result=factory.apply(this,args)
          const Stage=args[0].exports?.Stage
          if(Stage?.prototype?.accept && Stage?.prototype?.draw){
            const create=Stage.create
            Stage.create=async function(...params){
              const stage=await create.apply(this,params)
              window.reviewStage=stage
              window.reviewRequire=args[2]
              return stage
            }
          }
          return result
        })
      }
    })
  })
  await page.goto(pathToFileURL('StarCraft3.html').href+'?test=1&backend=webgl&scene=terrain&ai=none')
  await page.waitForFunction(()=>window.reviewStage && window.trainingProbe?.view()?.frame,null,{timeout:36000})
  for(const {mode,initial,frames} of samples){
    await page.evaluate(async initial=>{
      const stage=window.reviewStage
      if(!window.originalDraw){
        window.originalDraw=stage.draw.bind(stage)
        stage.draw=()=>{}
      }
      stage.accept(initial,performance.now())
      stage.camera.factor=1.29
      stage.camera.resize()
      stage.camera.look({x:1280,y:832})
      await stage.actors.wc3.awaitLivePendingLoads()
      await Promise.all(stage.actors.wcEffects.models.pending)
      window.renderFrame=f=>{
        const view={...window.trainingProbe.view(),frame:f,selection:[],speed:1,modal:null,mode:null,view:stage.camera.bounds()}
        window.originalDraw(view,null,performance.now(),false)
      }
      window.renderFrame(initial)
    },initial)
    const shot=await page.evaluate(async({mode,frames})=>{
      const stage=window.reviewStage
      const layer=stage.actors.wcEffects
      const target=mode==='fields'?19:mode==='missiles'?14:13
      for(const f of frames.slice(0,target)) stage.accept(f,performance.now())
      await Promise.all(layer.models.pending)
      window.renderFrame(frames[target-1])
      return {png:stage.renderer.domElement.toDataURL(),effects:layer.active.length,
        vertices:layer.b.light.count,meshes:layer.models.count,terrain:stage.environmentSnapshot().scene}
    },{mode,frames})
    const {png,...stats}=shot
    console.log(mode,stats)
    assert.ok(stats.effects>0 && stats.vertices>0)
    writeFileSync(output+mode+'.png',Buffer.from(png.split(',')[1],'base64'))
  }
  assert.deepEqual(errors,[])
} finally {
  if(errors.length)console.log(errors.slice(0,4))
  await browser.close()
}
