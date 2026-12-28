import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three/webgpu'
import {withTerrainImages} from './terrain-images.mjs'

const {EnvironmentComposite}=await withTerrainImages(()=>import('../src/presentation/stage/composite.mjs'))

function fixture(t){
  const view=new T.OrthographicCamera(-200,200,100,-100,10,22000)
  const scene=new T.Scene(),out=new T.RenderTarget(8,8)
  const film=new EnvironmentComposite(),size=new T.Vector2(801,401)
  const frames=[]
  let current=out
  const renderer={
    autoClear:true,toneMapping:T.ACESFilmicToneMapping,outputColorSpace:T.SRGBColorSpace,
    getDrawingBufferSize:v=>v.copy(size),
    getRenderTarget:()=>current,setRenderTarget:rt=>{current=rt},
    render(group){
      if(current?.texture.name==='battlefield.horizonAO'){
        frames.push({target:current,material:group.children[0].material})
      }
    },
  }
  const profile=(aoQuality,postDetail=1)=>film.setQualityProfile({aoQuality,postDetail})
  function draw(settings={map:'training'},whitebox=false,surface=null){
    frames.length=0
    film.render(renderer,scene,view,surface,null,[],whitebox,null,settings)
    assert.equal(current,out)
    assert.equal(renderer.toneMapping,T.ACESFilmicToneMapping)
    assert.equal(renderer.outputColorSpace,T.SRGBColorSpace)
    return frames.length
  }
  t.after(()=>{film.dispose();out.dispose()})
  return {film,u:film.uniforms,view,size,draw,profile,frames,out,renderer}
}

test('orthographic AO uses the actual scene depth, half-size target and world pitch at all three high tiers',t=>{
  const {u,draw,view,size,film,profile,frames}=fixture(t)
  let target,material
  for(const [quality,rays] of [[2,6],[3,8],[4,10]]){
    profile(quality)
    assert.equal(draw(),1)
    target??=frames[0].target
    material??=frames[0].material
    assert.equal(frames[0].target,target)
    assert.equal(frames[0].material,material)
    assert.equal(u.zMap.value,film.target.depthTexture)
    assert.equal(u.aoMap.value,target.texture)
    assert.equal(u.aoQuality.value,quality)
    assert.equal(u.aoRays.value,rays)
    assert.ok(Math.abs(u.aoTurn.value.angle()-2*Math.PI/rays)<1e-6)
    assert.deepEqual([target.width,target.height],[401,201])
    assert.equal(target.texture.type,T.UnsignedByteType)
    assert.equal(target.texture.minFilter,T.NearestFilter)
    assert.equal(target.depthBuffer,false)
    assert.equal(u.depthRange.value,21990)
    assert.ok(Math.abs(u.aoPitch.value.x-400/801)<1e-9)
    assert.ok(Math.abs(u.aoPitch.value.y-200/401)<1e-9)
  }
  size.set(400,200)
  view.zoom=2
  view.updateProjectionMatrix()
  assert.equal(draw({map:'storm'}),1)
  assert.deepEqual([target.width,target.height],[200,100])
  assert.deepEqual(u.aoGrid.value.toArray(),[200,100,.005,.01])
  assert.ok(u.aoPitch.value.distanceTo(new T.Vector2(.5,.5))<1e-9)
})

test('AO and indirect light reset on special views and release only owned resources on quality changes',t=>{
  const {draw,profile,frames,u,size}=fixture(t)
  const baked=new T.DataTexture(new Uint8Array(4*8*4),4,8),local=new T.DataTexture(new Uint8Array(4*4*4),4,4)
  const indirect={baked,local,width:512,height:320,window:new T.Vector4(0,0,1,1),
    illumination:new T.Vector3(1,1,1),strength:.5,dynamic:.1}
  const scene={map:'training',indirect}
  let disposed=0,foreign=0
  for(const texture of [baked,local])texture.addEventListener('dispose',()=>foreign++)
  profile(4)
  assert.equal(draw(scene),1)
  const target=frames[0].target
  target.addEventListener('dispose',()=>disposed++)
  assert.equal(u.indirect.enabled.value,1)
  assert.equal(u.indirect.baked.value,baked)
  assert.deepEqual(u.indirect.edge.value.toArray(),[1/8,1/8])
  for(const [current,whitebox] of [[scene,true],[{...scene,map:'lab'},false],[null,false]]){
    assert.equal(draw(current,whitebox),0)
    assert.equal(u.aoQuality.value,1)
    assert.equal(u.indirect.enabled.value,0)
    assert.equal(u.indirect.local.value,u.indirect.empty)
  }
  assert.equal(draw(scene),1)
  assert.equal(frames[0].target,target)
  profile(1)
  assert.equal(draw(),0)
  assert.equal(u.aoQuality.value,1)
  assert.equal(disposed,1)
  assert.notEqual(u.aoMap.value,target.texture)
  assert.equal(foreign,0)
  profile(0)
  assert.equal(draw(),0)
  assert.equal(u.aoQuality.value,0)
  profile(3,0)
  assert.equal(draw(),0)
  assert.equal(u.aoQuality.value,0)
  profile(2)
  size.set(1,1)
  assert.equal(draw(),0)
  size.set(640,360)
  assert.equal(draw(),1)
  assert.notEqual(frames[0].target,target)
  baked.dispose();local.dispose()
})

test('a failed AO submission restores the prior renderer state and remains retryable',t=>{
  const {renderer,out,draw,profile}=fixture(t)
  profile(2)
  const render=renderer.render
  renderer.render=group=>{
    if(renderer.getRenderTarget()?.texture.name==='battlefield.horizonAO')throw Error('AO submission failed')
    render(group)
  }
  assert.throws(()=>draw(),/AO submission failed/)
  assert.equal(renderer.getRenderTarget(),out)
  assert.equal(renderer.toneMapping,T.ACESFilmicToneMapping)
  assert.equal(renderer.outputColorSpace,T.SRGBColorSpace)
  renderer.render=render
  assert.equal(draw(),1)
})

// Exercise Three's real TSL code generation without a GPU or browser.
// This checks shader construction and sampler budgets, not driver compilation.
test('horizon and presentation shaders build WGSL and GLSL within the 16 texture slot budget',t=>{
  const {film,profile,draw,frames}=fixture(t)
  profile(4)
  const field=new T.Texture()
  t.after(()=>field.dispose())
  draw({map:'storm'},false,{stormField:{value:field}})
  const ao=frames[0].material
  draw({map:'lab',labLight:'night'},false,{stormField:{value:field}})
  for(const forceWebGL of [false,true]){
    const renderer=new T.WebGPURenderer({canvas:{width:801,height:401,style:{}},forceWebGL})
    // Supply the device-independent hooks normally attached during init().
    renderer.backend.renderer=renderer
    renderer.hasFeature=()=>false
    renderer._bindings={getSharedBindGroup:group=>group}
    const Builder=forceWebGL?T.GLSLNodeBuilder:T.WGSLNodeBuilder
    for(const material of [ao,film.baseMaterial,film.material,film.stormMaterial,film.nightMaterial]){
      const builder=new Builder(new T.Mesh(film.quad.geometry,material),renderer)
      builder.scene=film.scene
      builder.camera=film.camera
      builder.build()
      const source=builder.fragmentShader
      const slots=source.match(forceWebGL?/uniform [^;\n]*sampler2D\s+\w+\s*;/g:/texture_(?:depth_)?2d\b/g)
      assert.ok(slots?.length>0&&slots.length<=16)
      if(material===ao){
        assert.equal(slots.length,1)
        assert.match(source,/normalize\(/)
        assert.match(source,/for\s*\(/)
      }
    }
  }
})
