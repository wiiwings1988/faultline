import {DataTexture, LinearFilter, Vector3, Vector4} from 'three'
import {bakeIndirect} from './indirect-bake.mjs'
import {LocalBounce} from './indirect-local.mjs'
import {indirectSurvey} from './indirect-survey.mjs'

const pitches=[48,32,24,16,12]
const cancelled=Symbol('discarded survey')

// A match owns at most two finished fields. Static transport is independent
// of weather and view, so moving, pausing or changing rain never rebakes it.
export class IndirectLighting {
  cache=new Map()
  serial=0
  ready=false
  constructor(schedule,redraw){
    this.schedule=schedule
    this.redraw=redraw
  }
  suspend(){
    if(this.key==null)return
    // A whitebox can detach a theme during the first yield. Invalidate
    // its unfinished survey without discarding the other completed fields.
    this.serial++
    this.key=null
    this.ready=false
    this.current=null
    this.error=null
  }
  clear(){
    this.suspend()
    for(const field of this.cache.values()){
      field.baked.dispose()
      field.grid.dispose()
    }
    this.cache.clear()
  }
  request(env,plants){
    const q=env.qualityProfile?.indirectQuality??2
    const key=[env.map,env.themes?.style||'base',env.following,plants,q].join('/')
    if(this.key===key)return
    const ticket=++this.serial
    const layer=env.themes?.active
    this.key=key
    this.error=null
    this.ready=false
    // A quality change can keep its current lighting until the next
    // resolution is ready. Never project an old biome over a new one.
    if(this.current?.layer!==layer||this.current?.plants!==plants)this.current=null
    const install=field=>{
      field.grid.lastTime=-Infinity
      this.current=field
      this.ready=true
      this.cache.delete(key)
      this.cache.set(key,field)
      if(this.cache.size>2){
        const [oldKey,old]=this.cache.entries().next().value
        old.baked.dispose()
        old.grid.dispose()
        this.cache.delete(oldKey)
      }
      this.redraw()
    }
    const previous=this.cache.get(key)
    if(previous){install(previous);return}
    const prepare=async()=>{
      const budget=this.schedule?.()
      const check=()=>{if(ticket!==this.serial)throw cancelled}
      const yieldFrame=budget?async()=>{await budget.yieldFrame();check()}:undefined
      if(yieldFrame)await yieldFrame()
      check()
      const survey=indirectSurvey(env,pitches[q],plants)
      const result=await bakeIndirect({...survey,yieldFrame,shouldYield:budget?.shouldYield})
      check()
      // Lower-hemisphere transfer is packed beside the sky-facing one.
      // A single sampler handles both lobes, including WebGL2.
      const packed=new Uint8Array(result.data.length*2)
      packed.set(result.data)
      packed.set(result.upward,result.data.length)
      const baked=new DataTexture(packed,result.cols,result.rows*2)
      baked.name='indirect.static'
      baked.minFilter=baked.magFilter=LinearFilter
      baked.needsUpdate=true
      const {width,height,step}=survey
      const grid=new LocalBounce({width,height,step,cols:result.cols,rows:result.rows,
        albedo:result.albedo,heights:result.heights,
        data:packed.subarray(0,result.data.length),upward:packed.subarray(result.data.length)},q)
      install({layer,plants,q,width,height,step,baked,grid,local:grid.local,window:grid.window,
        bakedSun:new Vector3().fromArray(survey.sunDirection).normalize(),
        lightDelta:new Vector3(),horizon:new Vector4(0,0,0,0),
        illumination:new Vector3(1,1,1),strength:1,dynamic:0,obstacles:survey.obstacles.length})
    }
    this.pending=prepare().catch(error=>{
      if(error===cancelled)return
      if(ticket===this.serial)this.error=String(error)
      console.error('地表间接光预计算失败',error)
    })
  }
  invalidateLocal(){
    if(this.current)this.current.grid.lastTime=-Infinity
  }
  update(time,camera,lights,entities,settings){
    const field=this.current
    if(!field||camera.fit)return null
    field.grid.update(time,camera.bounds(),lights,entities)
    const {rain=0,snow=0,sand=0}=settings.weatherBlend??{}
    const strength=1-.56*rain-.25*snow-.17*sand
    let ir=1.30-.55*rain,ig=1.01-.20*rain,ib=.81+.25*rain+.23*snow
    let fStrength=1.04-.19*rain-.25*snow
    const dc=settings.scene!=='whitebox'&&settings.map!=='lab'?settings.dayCycle:null
    field.lightDelta.set(0,0,0)
    field.horizon.set(0,0,0,0)
    if(dc){
      const sunVis=Math.max(.32,1-.58*rain-.28*snow)
      // Measure against this field's bake, including during quality swaps.
      // Reuse the height channel of the existing snapped window for a
      // short, soft visibility check towards the actual key light.
      const key=settings.keyDirection
      if(key){
        const delta=field.lightDelta.subVectors(key,field.bakedSun)
        const turn=Math.min(1,delta.length()*1.6)
        if(field.q>=2 && turn>.001){
          const reach=64
          field.horizon.set(key.x*reach*field.window.z,key.z*reach*field.window.w,
            Math.max(0,key.y)*reach,turn*sunVis*.48)
        }
        delta.multiplyScalar(.46*sunVis)
      }
      if(dc.morning>0){
        const m=dc.morning*sunVis
        ir+=.11*m
        ib-=.06*m
        fStrength*=1-.10*dc.morning
      }
      if(dc.dusk>0){
        const d=settings.duskGlow??dc.dusk*sunVis
        ir+=.55*d
        ig+=.025*d
        ib-=.39*d
        fStrength*=1-.16*dc.dusk
      }
      if(dc.night>0){
        const n=dc.night
        const moon=settings.moonlight??n
        ir=ir*(1-.88*n)+.085*moon
        ig=ig*(1-.78*n)+.17*moon
        ib=ib*(1-.68*n)+.40*moon
        fStrength*=1-.53*n
      }
    }
    field.illumination.set(ir,ig,ib).multiplyScalar(2.15*strength)
    field.strength=fStrength
    field.dynamic=field.q?1:0
    return field
  }
  stats(){
    const f=this.current
    return {ready:this.ready,error:this.error,key:this.key,cache:this.cache.size,level:f?.q,
      grid:f?[f.grid.field.cols,f.grid.field.rows]:null,obstacles:f?.obstacles,
      local:f?.grid.side,emitters:f?.grid.emitters,patches:f?.grid.patches,updates:f?.grid.updates,uploads:f?.grid.uploads}
  }
}
