// Harness hooks installed only in the isolated Playwright context.
// Capture the actual Stage used by the root entry. Keep production files,
// loading, module execution, and the existing camera and rendering pass.
export function captureStage(){
  if(!new URLSearchParams(location.search).has('test'))return
  const scripts=new WeakMap()
  Object.defineProperty(HTMLScriptElement.prototype,'factory',{
    configurable:true,get(){return scripts.get(this)},
    set(factory){
      if(!this.src.split('?')[0].endsWith('/presentation/stage/index.js')){
        scripts.set(this,factory);return
      }
      scripts.set(this,function(...args){
        const ret=factory(...args)
        const Stage=args[0].exports.Stage,draw=Stage.prototype.draw
        const capture=window.bladeStage={draw,require:args[2]}
        Stage.prototype.draw=function(...params){
          capture.stage=this
          capture.args=params
          if(!capture.controlled)return draw.apply(this,params)
        }
        return ret
      })
    },
  })
}

export async function install({scenario,packet}){
  const ctx=window.bladeStage
  const {stage,draw}=ctx
  const T=ctx.require('vendor/three/build/three.module.js')
  const start=performance.now()
  const vm=await window.pkboot(packet)
  const loaded=performance.now()-start
  const {hero,frames,born,hz}=scenario
  ctx.controlled=true
  const view=ctx.args[0],frame=view.frame
  const fx=stage.actors.wcEffects
  const cast=fx.heroArt.cast
  const drawer=window.pkdrawer(T,stage,vm)
  const original=fx.draw
  // Keep the exact same skinning, camera, lights and scene time for A/B.
  const compose=stage.composite.render
  let compositionArgs,fxArgs
  stage.composite.render=function(...args){
    compositionArgs=args
    return compose.apply(this,args)
  }
  const camera=stage.camera
  let current,step=-1,mode='pkb',upstream=0,touched=false
  const pathCosts=[]
  const visibility=stage.visibility.mesh.visible
  fx.heroArt.cast=function(s,t){
    if(s.id==='AOww' && s.source===hero){
      touched=true
      if(mode==='old'){upstream++;return cast.call(this,s,t)}
      return true
    }
    return cast.call(this,s,t)
  }
  fx.draw=function(time,bounds){
    fxArgs=[time,bounds]
    touched=false
    original.call(this,time,bounds)
    if(mode!=='pkb'){drawer.hide();return}
    const active=this.active.find(s=>s.id==='AOww' && s.source===hero)
    const actor=stage.actors.actors.get(hero)
    const start=performance.now()
    drawer.update(actor,time,active?.born)
    if(active)pathCosts.push(performance.now()-start)
  }
  const offset=performance.now()
  function accept(i){
    if(i===0){drawer.stop();step=-1}
    const state=frames[i]
    current={...frame,tick:state.tick,fx:state.fx,entities:state.entities,playerRace:'wc_orc',aiRace:'wc_human',
      rules:'warcraft',rosterMode:'sc2',viewerTeam:0,winner:undefined,upgrades:[],fog:undefined}
    stage.accept(current,offset+i*1000/hz,()=>{})
    step=i
  }
  function render(i,kind='pkb',fraction=1){
    if(i<step)accept(0)
    mode=kind
    while(step<i)accept(step+1)
    camera.look({x:842,y:668})
    stage.previousDraw=null
    const state={...view,frame:current,selection:[],playerRace:'wc_orc',tutorial:undefined,
      tutorialBase:undefined,modal:undefined,mode:'',cursor:null,view:camera.bounds(),playing:false}
    state.speed=1
    draw.call(stage,state,null,offset+(i+fraction)*1000/hz,true,()=>{},undefined)
    const a=stage.actors.actors.get(hero)
    const v=drawer.particles
    const mean=[0,0,0]
    for(let j=0;j<v.length;j+=20){
      if(!Number.isFinite(v[j+2]+v[j+3]+v[j+4]+v[j+5]+v[j+17]))throw Error('Non-finite output')
      for(let k=0;k<3;k++)mean[k]+=v[j+2+k]/(v.length/20)
    }
    return {tick:i,kind,spin:frames[i].spin,clip:a?.body.active?.name,counts:drawer.counts(),steps:drawer.steps,
      own:!!touched,xyz:a?.base.position.toArray(),mean,oldCalls:upstream}
  }
  accept(0)
  await Promise.all([...stage.actors.actors.values()].map(a=>a.body?.ready))
  const heroActor=stage.actors.actors.get(hero)
  if(!heroActor?.body?.rig)throw Error('Battle scene has no Blade Master rig')
  camera.factor=1.72;camera.resize()
  stage.visibility.mesh.visible=false
  const rect=document.querySelector('#arena').getBoundingClientRect()
  ctx.recompose=kind=>{
    mode=kind
    fx.draw(...fxArgs)
    compose.apply(stage.composite,compositionArgs)
    return {counts:drawer.counts(),oldCalls:upstream}
  }
  ctx.render=render
  ctx.drawer=drawer
  ctx.vm=vm
  ctx.costs=pathCosts
  ctx.visibility=visibility
  ctx.mode=()=>mode
  ctx.initial=render(0)
  // Only mask the existing menu/tutorial DOM outside the battlefield canvas.
  const style=document.createElement('style')
  style.textContent='body *{visibility:hidden!important} canvas#arena,canvas#labels{visibility:visible!important}'
  document.head.appendChild(style)
  return {loaded,engine:T.REVISION,backend:stage.renderer.userData.backend,hash:vm.signature,
    summary:vm.summary,scale:heroActor.body.rig.scale.x,activation:born,initial:ctx.initial,
    area:{x:rect.x,y:rect.y,width:rect.width,height:rect.height}}
}
