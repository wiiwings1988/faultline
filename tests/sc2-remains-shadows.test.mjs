import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshStandardNodeMaterial,Mesh,BoxGeometry,Texture,WebGPURenderer} from 'three/webgpu'
import {positionLocal,vec4} from 'three/tsl'
import {Remains} from '../src/presentation/effects/remains.mjs'
import {shareRemainsShadows} from '../src/presentation/stage/remains-shadows.mjs'

test('matching remains share the r187 shadow graph but not their age or coverage',t=>{
  const renderer=Object.create(WebGPURenderer.prototype)
  renderer.backend={isWebGPUBackend:true}
  renderer._cacheShadowNodes=new WeakMap()
  const original=renderer._getShadowNodes
  const material=new MeshStandardNodeMaterial()
  const geometry=new BoxGeometry()
  const map=new Texture(),alternate=new Texture()
  material.map=map
  const a=new Mesh(geometry,material),b=new Mesh(geometry,material)
  const one=new Remains(a,false),two=new Remains(b,false)
  t.after(()=>{
    one.dispose()
    two.dispose()
    geometry.dispose()
    map.dispose()
    alternate.dispose()
    material.dispose()
  })
  one.update(.2,.3)
  two.update(1,.9)
  const reset=shareRemainsShadows(renderer)
  const left=renderer._getShadowNodes(a.material)
  assert.ok(left.colorNode?.isNode)
  assert.equal(left,renderer._getShadowNodes(b.material))
  assert.notEqual(a.material,b.material)
  assert.equal(a.material.wreckParams.w,.3)
  assert.equal(b.material.wreckParams.w,.9)
  assert.equal(b.material.wreckParams.x,1)
  assert.notEqual(left,renderer._getShadowNodes(material))
  b.material.map=alternate
  assert.notEqual(left,renderer._getShadowNodes(b.material))
  b.material.map=map
  b.material.colorNode=vec4(1)
  assert.notEqual(renderer._getShadowNodes(a.material),renderer._getShadowNodes(b.material))
  b.material.colorNode=a.material.colorNode
  b.material.positionNode=positionLocal
  assert.equal(renderer._getShadowNodes(b.material).positionNode,positionLocal)
  b.material.positionNode=null
  reset()
  assert.equal(renderer._getShadowNodes,original)
  assert.ok(!Object.hasOwn(renderer,'_getShadowNodes'))
})

test('other backends and renderers without the shadow hook keep their own paths',()=>{
  const fn=()=>{}
  const renderer={backend:{},_getShadowNodes:fn}
  assert.equal(shareRemainsShadows(renderer),undefined)
  assert.equal(renderer._getShadowNodes,fn)
  assert.equal(shareRemainsShadows({backend:{isWebGPUBackend:true}}),undefined)
})
