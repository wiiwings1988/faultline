import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {LinearFilter, Scene, SRGBColorSpace, Texture, TextureLoader} from 'three'
import {Sc2VfxRuntime} from '../src/presentation/sc2/vfx-runtime.mjs'

const bytes=readFileSync(new URL('../assets/vfx/flipbooks/02/blueboom1-8x4-512.webp',import.meta.url))
const url='data:image/webp;base64,'+bytes.toString('base64')
const sheet={url,cols:8,rows:4,prewarm:true}
function bitmap(width,height){
  return {width,height,closed:0,close(){this.closed++}}
}
function use(t,object,key,value){
  const saved=Object.getOwnPropertyDescriptor(object,key)
  Object.defineProperty(object,key,{value,configurable:true})
  t.after(()=>{if(saved)Object.defineProperty(object,key,saved);else delete object[key]})
}
function field(t,entry=sheet,preview=bitmap(256,256)){
  const paths=[]
  const vfx=new Sc2VfxRuntime({async loadModule(path){
    paths.push(path)
    if(path.endsWith('vfx-terran.js'))return {default:{textures:{blueboom1:preview}}}
    if(path.endsWith('flipbooks-plasma-01.js'))return {default:{textures:{blueboom1:entry}}}
    return {}
  }})
  t.after(()=>vfx.dispose())
  return {vfx,paths,preview}
}

test('local HD sheet decodes from identical compressed bytes and keeps preview live until the swap',async t=>{
  const {vfx,preview,paths}=field(t)
  const start=Promise.withResolvers(),done=Promise.withResolvers()
  const calls=[]
  use(t,globalThis,'createImageBitmap',(input,options)=>{
    calls.push({input,options})
    start.resolve()
    return done.promise
  })
  const dom=t.mock.method(TextureLoader.prototype,'loadAsync',async()=>{throw Error('unexpected second decode')})
  await vfx.ensureLoaded()
  const first=vfx.getFrames('blueboom1',8,8)
  const scene=new Scene()
  vfx.emitHeroExplosion(scene,0,0,0,1,'blue',12,0)
  vfx.draw(.05)
  const effect=scene.children[0]
  assert.equal(effect.material.map.image,preview)
  let disposed=0
  first[0].tex.addEventListener('dispose',()=>disposed++)
  const task=vfx.ensureCombatFlipbooks(['protoss'])
  await start.promise
  assert.equal(vfx.getFrames('blueboom1',8,8),first)
  assert.equal(first.length,64)
  assert.equal(disposed,0)
  assert.equal(calls.length,1)
  const {input,options}=calls[0]
  assert.ok(input instanceof Blob)
  assert.equal(input.type,'image/webp')
  assert.deepEqual(Buffer.from(await input.arrayBuffer()),bytes)
  assert.deepEqual(options,{imageOrientation:'flipY',premultiplyAlpha:'none'})
  const hd=bitmap(2048,1024)
  done.resolve(hd)
  await task
  assert.equal(dom.mock.callCount(),0)
  assert.equal(disposed,1)
  assert.equal(paths.some(p=>p.includes('flipbooks-bio-')),false)
  const frames=vfx.getFrames('blueboom1',8,8)
  assert.equal(frames.length,32)
  const tex=frames[0].tex
  assert.equal(tex.image,hd)
  assert.equal(tex.flipY,false)
  assert.equal(tex.userData.premultipliedHd,true)
  assert.equal(tex.colorSpace,SRGBColorSpace)
  assert.equal(tex.generateMipmaps,false)
  assert.equal(tex.minFilter,LinearFilter)
  assert.equal(tex.magFilter,LinearFilter)
  assert.ok(frames.every(f=>f.tex===tex))
  assert.equal(frames[0].rx,(1-.024)/8)
  assert.ok(frames[0].oy>frames.at(-1).oy)
  vfx.draw(.08)
  assert.equal(effect.material.map,tex)
  await vfx.ensureCombatFlipbooks(['protoss'])
  assert.equal(calls.length,1)
  vfx.dispose()
  assert.equal(hd.closed,1)
})

test('worker bitmaps bypass URL decode and preserve the declared alpha and frame layout',async t=>{
  const hd=bitmap(2048,1024)
  const {vfx}=field(t,{bitmap:hd,cols:8,rows:4,premultiplied:false})
  let calls=0
  use(t,globalThis,'createImageBitmap',()=>{calls++})
  await vfx.ensureLoaded()
  await vfx.ensureCombatFlipbooks(['protoss'])
  const frames=vfx.getFrames('blueboom1')
  assert.equal(frames.length,32)
  assert.equal(frames[0].tex.image,hd)
  assert.equal(frames[0].tex.flipY,false)
  assert.equal(frames[0].tex.userData.premultipliedHd,false)
  assert.equal(calls,0)
})

test('without native base64 conversion the compressed blob still reaches the bitmap decoder',async t=>{
  const {vfx}=field(t)
  use(t,Uint8Array,'fromBase64',undefined)
  const hd=bitmap(2048,1024)
  const inputs=[]
  use(t,globalThis,'createImageBitmap',async input=>{inputs.push(input);return hd})
  await vfx.ensureLoaded()
  await vfx.ensureCombatFlipbooks(['protoss'])
  assert.equal(inputs.length,1)
  assert.deepEqual(Buffer.from(await inputs[0].arrayBuffer()),bytes)
  assert.equal(vfx.getFrames('blueboom1')[0].tex.image,hd)
})

test('native failure falls back to the standard browser uploader with its Y flip intact',async t=>{
  const {vfx}=field(t)
  const expected=new Texture({width:2048,height:1024})
  use(t,globalThis,'createImageBitmap',async()=>{throw Error('unsupported codec')})
  const warn=t.mock.method(console,'warn',()=>{})
  const load=t.mock.method(TextureLoader.prototype,'loadAsync',async()=>expected)
  await vfx.ensureLoaded()
  await vfx.ensureCombatFlipbooks(['protoss'])
  assert.equal(warn.mock.callCount(),1)
  assert.equal(load.mock.callCount(),1)
  assert.equal(load.mock.calls[0].arguments[0],url)
  const frames=vfx.getFrames('blueboom1')
  assert.equal(frames.length,32)
  assert.equal(frames[0].tex,expected)
  assert.equal(expected.flipY,true)
})

test('a failed HD request keeps its old sheet and can be retried',async t=>{
  const {vfx}=field(t)
  use(t,globalThis,'createImageBitmap',undefined)
  const warn=t.mock.method(console,'warn',()=>{})
  const expected=new Texture({width:2048,height:1024})
  let attempts=0
  t.mock.method(TextureLoader.prototype,'loadAsync',async()=>{
    if(++attempts===1)throw Error('missing')
    return expected
  })
  await vfx.ensureLoaded()
  const original=vfx.getFrames('blueboom1',8,8)
  await vfx.ensureCombatFlipbooks(['protoss'])
  assert.equal(warn.mock.callCount(),1)
  assert.equal(vfx.getFrames('blueboom1',8,8),original)
  await vfx.ensureCombatFlipbooks(['protoss'])
  assert.equal(attempts,2)
  assert.equal(vfx.getFrames('blueboom1')[0].tex,expected)
})

test('a late bitmap is closed without reviving a disposed runtime',async t=>{
  const {vfx}=field(t)
  const start=Promise.withResolvers(),done=Promise.withResolvers()
  use(t,globalThis,'createImageBitmap',()=>{start.resolve();return done.promise})
  await vfx.ensureLoaded()
  const task=vfx.ensureCombatFlipbooks(['protoss'])
  await start.promise
  vfx.dispose()
  const hd=bitmap(2048,1024)
  done.resolve(hd)
  await task
  assert.equal(hd.closed,1)
  assert.equal(vfx.getFrames('blueboom1'),null)
  assert.equal(vfx.hasPendingGpuPrewarm(),false)
})
