import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {landscapeAssets} from '../src/presentation/stage/environment/wc3-scenery-index.mjs'
import {addFalls,fallDensity,fallFrame,fallLayer,fallSite} from '../src/presentation/stage/environment/warcraft-falls.mjs'

const cliff={waterHeightAt:(x,z)=>2+Math.max(0,Math.min(48,24-z))}
const origin={kindId:'LWw0',x:120,y:0,angle:Math.PI*1.5,scale:1}
const frames=Array.from({length:50},(_,i)=>Math.round(i*1000/30))
const timing={periodMs:1633,frames}

function waterLayer() {
  const motion=Int16Array.from({length:frames.length*4},(_,i)=>Math.floor(i/4)*20)
  return {
    name:'curtain',opacity:1,
    position:[-10,-120,178,-10,120,178,115,-120,-236,115,120,-236],
    uv:[0,-.5,1,-.5,0,.45,1,.45],index:[0,1,2,2,1,3],
    displacements:Buffer.from(motion.buffer).toString('base64'),
  }
}

test('LWw0 chooses the upstream and downstream levels in the authored direction',()=>{
  const site=fallSite(origin,cliff)
  assert.deepEqual([site.high,site.low],[50,2])
  assert.ok(Math.abs(site.lip)<.01)
  assert.equal(fallSite({...origin,angle:Math.PI*.5},cliff),undefined)
  assert.equal(fallSite(origin,{waterHeightAt:()=>7}),undefined)
  const east=fallSite({...origin,angle:0,x:0},{waterHeightAt:(x,z)=>cliff.waterHeightAt(z,x)})
  assert.equal(east.dx,1)
  assert.equal(east.high-east.low,48)
})

test('close parallel waterfalls share coverage and opposite banks remain independent',()=>{
  const a=fallSite(origin,cliff)
  assert.equal(fallDensity(a,[a]),1)
  assert.equal(fallDensity(a,[a,{...a}]),.5)
  assert.equal(fallDensity(a,[a,{...a,dz:-1}]),1)
  assert.equal(fallDensity(a,[a,{...a,x:520}]),1)
})

test('retargeting keeps physical width and moving vertices above the surveyed bed',()=>{
  const site=fallSite({...origin,scaleX:.8,scaleY:1.2,scaleZ:.9},cliff)
  const part=fallLayer(waterLayer(),[site],cliff)
  const pos=part.geometry.attributes.position
  assert.ok(Math.abs(pos.getX(1)-pos.getX(0)-240*.375*1.2)<.001)
  assert.ok(pos.getY(0)>49 && pos.getY(2)<7)
  for(let i=0;i<50;i++){
    part.update(i,50)
    for(let j=0;j<pos.count;j++) assert.ok(pos.getY(j)>cliff.waterHeightAt(pos.getX(j),pos.getZ(j)))
  }
  part.geometry.dispose()
})

test('native time sampling loops on the original 1633 ms sequence',()=>{
  assert.equal(fallFrame(timing,0),0)
  assert.equal(fallFrame(timing,.067),2)
  assert.equal(fallFrame(timing,1.632),49)
  assert.equal(fallFrame(timing,1.633),0)
  assert.equal(fallFrame(timing,15*1.633+.067),2)
})

test('one shared layer follows the stage clock, skips distant cameras and releases all resources',async t=>{
  const textures=[]
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>{
    const texture=new T.Texture()
    texture.addEventListener('dispose',()=>textures.push(texture))
    return texture
  })
  const root=new T.Group(),scene={tileset:'Z',props:[origin,{...origin,x:175}]}
  const sheet={url:'fixture',cols:10,rows:5,width:128,height:128}
  const loader={loadModule:async()=>({default:{...timing,version:1,meshes:[waterLayer()],sheets:{curtain:sheet,normal:sheet}}})}
  landscapeAssets.falls='test'
  t.after(()=>{delete landscapeAssets.falls})
  assert.equal(await addFalls(root,{tileset:'Z',props:[]},cliff,loader),undefined)
  assert.equal(await addFalls(root,{...scene,tileset:'L'},cliff,loader),undefined)
  const layer=await addFalls(root,scene,cliff,loader)
  assert.equal(layer.count,2)
  const group=root.children[0]
  assert.equal(group.children.length,1)
  const mesh=group.children[0]
  assert.equal(mesh.material.depthWrite,false)
  assert.equal(mesh.material.blending,T.NormalBlending)
  const visible={bounds:()=>({x:20,y:-120,w:300,h:300})}
  const remote={bounds:()=>({x:1900,y:1900,w:200,h:200})}
  const pos=mesh.geometry.attributes.position
  layer.update(.15,visible)
  const start=Array.from(pos.array),rev=pos.version
  layer.update(.15,visible)
  assert.equal(pos.version,rev)
  layer.update(.61,remote)
  assert.equal(group.visible,false)
  assert.equal(pos.version,rev)
  layer.update(.61,visible)
  assert.equal(group.visible,true)
  assert.notDeepEqual(Array.from(pos.array),start)
  layer.update(.15+1.633,visible)
  assert.deepEqual(Array.from(pos.array),start)
  layer.dispose()
  assert.equal(root.children.length,0)
  assert.equal(textures.length,2)
})
