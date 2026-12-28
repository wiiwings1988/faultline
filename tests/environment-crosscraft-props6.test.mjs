// Local PLACEHOLDER_WC3 asset tests. These inspect actual maps and decode
// the private GLB. They do not build assets or render synthetic frames.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {gunzipSync} from 'node:zlib'
import {loadImage} from '@napi-rs/canvas'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {readScenery} from '../scripts/wc3-scenery.mjs'

const read=file=>readFile(new URL('../'+file,import.meta.url))
const pack=JSON.parse(await read('.work/wc3/doodads.json'))
const models=pack.models
const audit=JSON.parse(await read('.work/wc3/scenery/audit.json'))
const original=`AObo:01 APbs:0 APct:0 ARrk:0123456789 AWfl:012 DOjp:01 DOtp:0 LOam:0 LOar:0 LObr:0 LObz:0
LOce:0 LOcg:0 LOch:0 LOgr:0 LOh1:0 LOhb:01234 LOhp:0 LOic:01 LOlp:01 LOo2:0 LOpg:02 LOrb:1 LOsc:0
LOsh:012 LOsk:0123 LOsp:0 LOss:012345 LOsw:0 LOt1:0 LOth:0 LOtr:0 LOwp:0 LPcr:0 LPfp:012 LPlp:0
LPrs:0123 LPwb:0 LPwh:0 LRrk:0123456789 LSeb:1 LTbs:0 LTcr:01 NOfg:0 NOft:0 NWfb:0 NWfp:0 NWpa:0
NWrd:0 NWrw:0 NWsd:0 VOal:0 VOas:0 VOfl:0 YOec:012 YOks:0 YOob:0 YOst:0 YOts:0 YSco:0 ZPfw:01234
ZPsh:012 ZWsw:01234`.split(/\s+/).flatMap(row=>{
  const [code,digits]=row.split(':')
  return Array.from(digits,digit=>code+'_'+digit)
})

test('legacy keys, native families and placement categories survive the expanded HD pack',()=>{
  assert.equal(pack.version,2)
  assert.equal(original.length,120)
  for(const id of original)assert.ok(models[id],id)
  for(const [key,m] of Object.entries(models)){
    assert.equal(key,m.code+'_'+m.variant)
    assert.ok(m.source.startsWith('war3.w3mod:_hd.w3mod:') && m.source.endsWith('.mdx'),key)
    assert.ok(!/^(YT[pfo].|[A-Z]T(tr|lt)|AObd|AWfs|NWwh|ZWsf|ZWfs|LOfl|IWbg|ZWbg|LWw0|CObl)$/.test(m.code))
    assert.equal(typeof m.floats,'boolean')
    assert.equal(typeof m.plant,'boolean')
    if(m.fallback)assert.equal(key,'ARrk_0')
  }
  for(const code of ['BPca','CPms','ZPvp','ZPms','ZPru'])assert.equal(models[code+'_0'].plant,true)
  for(const code of ['NWi2','ITf2','ITf4'])assert.equal(models[code+'_0'].floats,true)
  assert.ok(models.IWie_2.floats && models.IWie_1.floats)
  assert.ok(!models.ZWcl_0.floats && !models.ZWca_0.floats)
  for(const prefix of ['B','Z'])for(let v=0;v<8;v++){
    const large=models[prefix+'Rrs_'+v],small=models[prefix+'Rsp_'+v]
    assert.equal(large.source,small.source)
    // Reforged uses one source file for both sizes. The authored 0.36
    // multiplier is independent of DOO variation. LOD may shift bounds.
    assert.ok(Math.abs(small.max[1]/large.max[1]-.36)<.005)
  }
})

for(const [file,placed,excluded] of [
  ['02-冰封王座官方/(2)glacialthaw.w3x',317,{ZWfs:21,ZWsf:9,IWbg:6,LOfl:4,ZWbg:1}],
  ['02-冰封王座官方/(4)desertstrife.w3x',288,{}],
  ['02-冰封王座官方/(4)paradiseislands.w3x',1732,{LWw0:15,IWbg:2}],
  ['03-官方社区天梯/(8)indigokeeper_s2_v1.2.w3x',693,{CObl:159}],
]){
  test(file+' resolves every static placement to the requested rawcode and variation',async()=>{
    const record=audit.summary.find(item=>item.file===file)
    const {scene,key}=await readScenery(await read('map/wc3/'+file))
    assert.equal(key,record.key)
    const stored=JSON.parse(gunzipSync(await read('.work/wc3/scenery/'+key+'.gz')))
    assert.deepEqual(scene.props,stored.props)
    const unbound={}
    let count=0
    for(const [code,v,x,y,yaw,sx,sy,sz] of scene.props){
      const m=models[code+'_'+v]
      if(!m){unbound[code]=(unbound[code]??0)+1;continue}
      assert.equal(m.fallback,undefined,code+'_'+v)
      assert.equal(m.variant,v)
      assert.ok(m.triangles>0 && [x,y,yaw,sx,sy,sz].every(Number.isFinite))
      count++
    }
    assert.deepEqual(unbound,excluded)
    assert.equal(count,placed)
  })
}

test('Three.js parses every rigid template and decodes embedded WebP colour, normal, ORM and glow maps',async t=>{
  const b=Buffer.from(pack.glb,'base64')
  assert.equal(b.toString('ascii',0,4),'glTF')
  assert.equal(b.readUInt32LE(8),b.length)
  const manifest=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))
  assert.ok(manifest.images.every(img=>img.uri===undefined && img.mimeType==='image/webp'))
  assert.ok(manifest.buffers.every(buf=>buf.uri===undefined))
  assert.ok(!manifest.skins && !manifest.animations)
  // Node has no native window bitmap factory. Use the project's WebP
  // decoder on the exact embedded image bytes supplied by GLTFLoader.
  for(const [key,value] of Object.entries({
    self:globalThis,createImageBitmap:async blob=>loadImage(Buffer.from(await blob.arrayBuffer())),
  })){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key])
  }
  const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')
  const images=new Set()
  for(const [key,meta] of Object.entries(models)){
    const root=scene.getObjectByName(key)
    assert.ok(root,key)
    assert.equal(root.userData.plant,meta.plant)
    assert.equal(root.userData.floats,meta.floats)
    let triangles=0
    root.traverse(node=>{
      if(!node.isMesh)return
      assert.ok(!node.isSkinnedMesh && node.geometry.index)
      triangles+=node.geometry.index.count/3
      const mat=node.material
      for(const texture of [mat.map,mat.normalMap,mat.aoMap,mat.roughnessMap,mat.metalnessMap]){
        assert.ok(texture?.image?.width>0 && texture.image.height>0,key)
        images.add(texture.image)
      }
      if(mat.emissiveMap)images.add(mat.emissiveMap.image)
      if(meta.code==='GOlc')assert.ok(mat.emissiveMap?.image?.width>0)
      if(meta.code==='ZPvp')assert.equal(mat.alphaTest,.5)
    })
    assert.equal(triangles,meta.triangles,key)
  }
  assert.equal(images.size,manifest.images.length)
})
