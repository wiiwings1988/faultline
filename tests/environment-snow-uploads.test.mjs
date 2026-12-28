import test from 'node:test'
import assert from 'node:assert/strict'
import {StormSnow} from '../src/presentation/stage/environment/storm/ground-snow.mjs'
import {Group} from 'three'
import {SnowSurface} from '../src/presentation/stage/environment/terrain/snow.mjs'
import {CoastalSnowBed} from '../src/presentation/stage/environment/coastal/snow-bed.ts'

const view=x=>({center:{x,y:256},bounds:()=>({w:1060,h:512})})
const actor=(x,y=116,id=1)=>({id,kind:'sc2_marine',team:0,hp:45,x,y,angle:0,moving:false})

// Emulate Three's version gate and apply the actual writeTexture layout to
// a separate byte buffer. A second full write would invalidate the counts.
function fixture(t){
  const snow=new StormSnow({width:8192,height:512})
  t.after(()=>snow.dispose())
  const writes=[]
  let gpu,state,bytes,resident
  const queue={writeTexture({texture,origin},data,{bytesPerRow},{width,height}){
    assert.equal(texture,gpu)
    assert.ok(width>0&&height>0&&origin.x>=0&&origin.y>=0)
    assert.ok(origin.x+width<=gpu.width&&origin.y+height<=gpu.height)
    assert.ok(data.byteLength>=(height-1)*bytesPerRow+width*4)
    for(let j=0;j<height;j++){
      const offset=j*bytesPerRow
      bytes.set(data.subarray(offset,offset+4*width),4*((origin.y+j)*gpu.width+origin.x))
    }
    writes.push({width,height,origin})
  }}
  const renderer={
    _textures:{get:texture=>texture===resident?state:undefined},
    backend:{isWebGPUBackend:true,device:{queue},get:texture=>texture===resident?{texture:gpu}:undefined},
    initTexture(texture){
      if(texture!==resident){
        resident=texture
        gpu={format:'rgba8unorm',width:texture.image.width,height:texture.image.height}
        state={initialized:true,version:-1,isDefaultTexture:false}
      }
      if(state.version===texture.version)return
      if(texture.source.dataReady){
        bytes=texture.image.data.slice()
        writes.push('full')
      }
      texture.onUpdate?.(texture)
      state.version=texture.version
    }
  }
  const draw=()=>{
    writes.length=0
    const texture=snow.uniform.value,version=texture.version
    snow.flushUploads(renderer)
    snow.flushUploads(renderer)
    assert.equal(texture.source.dataReady,true)
    assert.equal(texture.version,version)
    renderer.initTexture(texture)
    assert.equal(state.version,version)
    assert.equal(Buffer.compare(texture.image.data,bytes),0,'GPU copy must match the entire window')
    return writes.slice()
  }
  return {snow,renderer,draw}
}

test('snow uploads one bounded RGBA rectangle and preserves CPU bytes and texture versions',t=>{
  const {snow,draw}=fixture(t)
  const camera=view(3600)
  snow.update(0,0,[actor(3560),actor(3770,312,2)],camera)
  assert.deepEqual(draw(),['full'])
  const texture=snow.uniform.value,v=texture.version
  snow.update(.24,0,[actor(3564),actor(3766,308,2)],camera)
  const writes=draw()
  assert.equal(texture.version,v+1)
  assert.equal(writes.length,1)
  assert.ok(writes[0].width>85&&writes[0].width<texture.image.width)
  assert.ok(writes[0].height>70&&writes[0].height<texture.image.height)
  snow.update(.24,0,[actor(3564),actor(3766,308,2)],camera)
  assert.equal(texture.version,v+1)
  assert.deepEqual(draw(),[])
})

test('last stationary contact is cleared between raster ticks before its tile is evicted',t=>{
  const {snow,draw}=fixture(t)
  snow.update(0,0,[actor(112)],view(740))
  draw()
  const green=()=>snow.uniform.value.image.data.some((value,i)=>i%4===1&&value>0)
  assert.ok(green())
  snow.update(.05,0,[],view(740))
  const writes=draw()
  assert.equal(writes.length,1)
  assert.ok(writes[0].width>0&&writes[0].width<128)
  assert.equal(green(),false)
  assert.equal(snow.tiles.size,0)
})

test('skipped versions, viewport changes, WebGL and reset keep full snow uploads',t=>{
  const {snow,renderer,draw}=fixture(t)
  const home=view(740)
  snow.update(0,0,[actor(112)],home)
  draw()
  snow.update(.25,0,[actor(116)],home)
  snow.update(.5,0,[actor(124)],home)
  assert.deepEqual(draw(),['full'])
  snow.update(.75,0,[actor(128)],view(3600))
  assert.deepEqual(draw(),['full'])
  snow.update(1,0,[actor(132)],home)
  assert.deepEqual(draw(),['full'])
  renderer.backend.isWebGPUBackend=false
  snow.update(1.25,0,[actor(136)],home)
  assert.deepEqual(draw(),['full'])
  renderer.backend.isWebGPUBackend=true
  snow.update(1.5,0,[actor(140)],home)
  snow.reset()
  assert.deepEqual(draw(),['full'])
})

for(const coast of [false,true]){
  test(`${coast?'coastal':'training'} patches include boundary texels and leave an idle pack untouched`,t=>{
    const site=coast?new CoastalSnowBed({
      rocks:[],starts:[],shore:[],tufts:[],rockHeightAt:()=>0,
      layout:{width:8,height:8,data:new Uint8Array(8*8*4)},
    }):{rocks:[],pads:[]}
    const snow=new SnowSurface(new Group(),256,192,site)
    t.after(()=>snow.dispose())
    const {texture}=snow,{width,height,data}=texture.image
    assert.deepEqual([width,height],[65,49])
    const bytes=new Uint8Array(data.length),state={initialized:false,version:-1}
    const writes=[],gpu={width,height,format:'rgba8unorm'}
    const queue={writeTexture({origin},source,layout,size){
      assert.equal(layout.bytesPerRow,width*4)
      for(let row=0;row<size.height;row++){
        const from=row*layout.bytesPerRow,to=((row+origin.y)*width+origin.x)*4
        bytes.set(source.subarray(from,from+size.width*4),to)
      }
      writes.push([origin.x+size.width,origin.y+size.height])
    }}
    const renderer={
      _textures:{get:()=>state},
      backend:{isWebGPUBackend:true,device:{queue},get:()=>({texture:gpu})},
      initTexture(tex){
        if(state.version===tex.version)return
        if(tex.source.dataReady){bytes.set(data);writes.push('full')}
        state.initialized=true
        state.version=tex.version
      },
    }
    const pack={weather:'clear',snowCover:1,snowStored:true}
    const draw=()=>{
      writes.length=0
      snow.flushUploads(renderer)
      renderer.initTexture(texture)
      assert.equal(texture.source.dataReady,true)
      assert.deepEqual(bytes,data)
      return writes
    }
    snow.update(0,pack,[])
    assert.deepEqual(draw(),['full'])
    snow.update(.2,pack,[actor(256,192)])
    assert.deepEqual(draw(),[[width,height]])
    const revision=texture.version
    snow.update(.4,pack,[actor(256,192)])
    assert.deepEqual(draw(),[])
    assert.equal(texture.version,revision)
    snow.update(.6,pack,[])
    assert.deepEqual(draw(),[[width,height]])
    snow.update(.8,pack,[actor(112)])
    snow.update(1,pack,[actor(124)])
    assert.deepEqual(draw(),['full'])
    snow.update(1,{...pack,snowStored:false,snowBed:x=>x<64},[actor(124)])
    assert.deepEqual(draw(),['full'])
    snow.update(1,{...pack,snowCover:.45},[actor(124)])
    assert.deepEqual(draw(),['full'])
    renderer.backend.isWebGPUBackend=false
    snow.update(1.2,{...pack,snowCover:.45},[actor(132)])
    assert.deepEqual(draw(),['full'])
    snow.reset()
    assert.deepEqual(draw(),['full'])
    assert.equal(bytes.some(v=>v!==0),false)

    // Widely separated static units should not turn one moving boot into
    // a full upload. draw() compares every byte, including untouched rows.
    renderer.backend.isWebGPUBackend=true
    const squad=x=>[actor(20,20,1),actor(228,170,2),actor(x,84,3)]
    snow.update(2,pack,squad(74))
    draw()
    snow.update(2.2,pack,squad(80))
    draw()
    snow.update(2.4,pack,squad(86))
    const narrow=draw()
    assert.equal(narrow.length,1)
    assert.ok(Array.isArray(narrow[0])&&narrow[0][0]<width/2&&narrow[0][1]<height)
    snow.update(2.6,pack,squad(86))
    draw()
  })
}
