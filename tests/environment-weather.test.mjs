import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {WindField} from '../src/presentation/stage/environment/weather/wind-field.mjs'
import {Weather} from '../src/presentation/stage/environment/weather/index.mjs'
import {withTerrainImages} from './terrain-images.mjs'
const {Vegetation}=await withTerrainImages(()=>import('../src/presentation/stage/environment/vegetation/index.mjs'))
const event={x:700,z:600,start:4,life:5,radius:260,strength:6,speed:520,width:50}
function field(){const wind=new WindField({strength:0});wind.add(event);return wind}
test('local air preserves particle birth history and residual displacement',()=>{
 const wind=field(),p=[780,600],born=3
 assert.equal(wind.particle(4.2,p,20,4.2).x,0)
 assert.equal(wind.particle(5,p,20,4.9).x,0)
 let last=0
 for(let t=3;t<=10;t+=.05){const v=wind.particle(t,p,20,born,'snow');assert.ok(v.x>=last-1e-8);last=v.x}
 assert.ok(last>10)
 const a=wind.particle(6,p,20,born,'snow'),b=wind.particle(8,p,20,born,'snow')
 assert.ok(b.x>=a.x&&b.vx<a.vx)
 assert.equal(wind.particle(5,[1100,600],0,born).x,0)
})
test('material responses and attached supports differ without changing global wind',()=>{
 const wind=field(),p=[780,600]
 const rain=wind.particle(5.3,p,20,3,'rain'),snow=wind.particle(5.3,p,20,3,'snow')
 assert.ok(snow.x>rain.x*1.8)
 assert.equal(wind.sample(4.2).strength,0)
 const values=Array.from({length:51},(_,i)=>wind.spring(4+i*.04,p,'flag').x)
 assert.ok(values.some(x=>x>.01)&&values.some(x=>x<-.01))
 assert.ok(Math.abs(wind.spring(8,p,'flag').x)<.01)
})
test('visual components consume detached visible blast snapshots and release owned objects',()=>{
 const scene=new Scene(),wind=field(),weather=new Weather(scene,wind),plants=new Vegetation(scene,wind,{rocks:[{x:300,y:500,r:40}]})
 const snapshot={tick:5,fx:[{type:'blast',x:250,y:350,team:0},{type:'hurt',x:250,y:350,team:0}]},before=JSON.stringify(snapshot)
 weather.accept(snapshot,.25);weather.accept(snapshot,.25)
 assert.equal(wind.events.length,2)
 assert.equal(wind.events.at(-1).z,350)
 assert.equal(JSON.stringify(snapshot),before)
 weather.update(3,{weather:'snow',intensity:.9,windStrength:2})
 plants.update(3,{windStrength:2})
 assert.ok(weather.precipitation.snow.visible&&!weather.precipitation.rain.visible)
 assert.ok(weather.stats().volume)
 weather.reset();assert.equal(wind.events.length,0)
 weather.dispose();plants.dispose();assert.equal(scene.children.length,0)
})
