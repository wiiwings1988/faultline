import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {withTerrainImages} from './terrain-images.mjs'

const [{Lighting,fieldDaylight},{STAGE_LIGHT_UNIFORMS},{EnvironmentComposite}]=await withTerrainImages(()=>Promise.all([
  import('../src/presentation/stage/environment/index.mjs'),
  import('../src/presentation/stage/environment/tsl-material.mjs'),
  import('../src/presentation/stage/composite.mjs'),
]))

const field={map:'storm',style:'road',scene:'terrain',weather:'clear'}
const mixRain=x=>({...field,weather:'rain',weatherBlend:{weights:{rain:x,snow:0,sand:0},rain:x*.9,snow:0,sand:0}})
test('daylight lowers broad fill while preserving the reflection and rim budgets',t=>{
  const scene=new T.Scene(),rig=new Lighting(scene)
  t.after(()=>rig.dispose())
  const read=(settings,overview)=>{
    rig.update({x:2432,y:4736},settings,0,undefined,overview)
    return [rig.sky.intensity,rig.front.intensity,rig.rim.intensity,scene.environmentIntensity]
  }
  for(const settings of [field,{...field,style:'facility'},mixRain(.6),
    {...field,weather:'snow'},{...field,weather:'sand'},field]){
    const baseline=read(settings,true),lit=read(settings,false),day=fieldDaylight(settings)
    for(const [i,cut] of [.26,.41,.075,.095].entries()){
      assert.ok(Math.abs(lit[i]-baseline[i]*(1-cut*day))<1e-7,
        `${settings.weather}/${settings.style} light ${i} at ${day}`)
    }
    assert.ok(Math.abs(STAGE_LIGHT_UNIFORMS.skyIntensity.value-baseline[0]*(1-.17*day))<1e-7)
    assert.deepEqual(read(settings,true),baseline)
    assert.equal(STAGE_LIGHT_UNIFORMS.skyIntensity.value,baseline[0])
  }
})

test('weather weights fade daylight continuously without changing the light direction or flash',t=>{
  const scene=new T.Scene(), rig=new Lighting(scene)
  t.after(()=>rig.dispose())
  const draw=(settings,flash=0,overview=false)=>{
    rig.update({x:120,y:360},settings,flash,undefined,overview)
    return [rig.key.intensity,rig.sky.intensity,rig.front.intensity,rig.key.position.toArray(),scene.environmentIntensity]
  }
  const clear=draw(field), ungraded=draw(field,0,true)
  assert.ok(clear[0]>ungraded[0]&&clear[1]<ungraded[1]&&clear[2]<ungraded[2])
  assert.deepEqual(clear[3],ungraded[3])
  assert.ok(clear[4]<ungraded[4])
  assert.equal(STAGE_LIGHT_UNIFORMS.daylight.value,0)
  assert.deepEqual(draw(mixRain(0)),clear)
  assert.ok(Math.abs(draw(field,1)[0]-clear[0]-4.5)<1e-8)
  for(let i=0;i<=20;i++){
    const f=mixRain(i/20)
    draw(f)
    const w=STAGE_LIGHT_UNIFORMS.daylight.value
    assert.equal(w,fieldDaylight(f))
    assert.ok(Math.abs(w-(1-i/20*.942))<1e-6)
  }
  for(const settings of [{...field,scene:'whitebox'},{...field,map:'lab',labLight:'night'}]){
    assert.equal(draw(settings)[4],ungraded[4])
    assert.equal(STAGE_LIGHT_UNIFORMS.daylight.value,0)
  }
  assert.deepEqual(draw(field),clear)
})

test('film grade follows the actual field, resets for excluded views and survives low detail',t=>{
  const film=new EnvironmentComposite(), scene=new T.Scene(), camera=new T.OrthographicCamera(-5,5,5,-5,1,100)
  t.after(()=>film.dispose())
  let current=null
  const renderer={autoClear:true,getDrawingBufferSize:v=>v.set(160,90),getRenderTarget:()=>current,
    setRenderTarget:target=>{current=target},render(){}}
  const draw=(settings,whitebox=false)=>{
    film.render(renderer,scene,camera,null,null,[],whitebox,null,settings)
    return film.uniforms.fieldGrade.value.toArray()
  }
  for(const postDetail of [0,1]){
    film.setQualityProfile({aoQuality:0,postDetail})
    assert.deepEqual(draw(field),[1,1,0,1])
    assert.equal(draw(mixRain(.5))[2],.45)
    for(const style of ['orbital','facility','glacier','desert','volcanic','twilight','jungle','badlands','tree','road']){
      const s={...field,style}
      assert.equal(draw(s)[1],fieldDaylight(s))
    }
    assert.deepEqual(draw(null),[0,0,0,0])
    assert.deepEqual(draw({...field,map:'lab'}),[0,0,0,0])
    assert.deepEqual(draw(field,true),[0,0,0,0])
    assert.deepEqual(draw(field),[1,1,0,1])
  }
})
