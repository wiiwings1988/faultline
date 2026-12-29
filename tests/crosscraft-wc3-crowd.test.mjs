import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {WcCrowdBatches} from '../src/presentation/models/wc3/crowd-batches.mjs'
import {FieldProjection} from '../src/presentation/stage/field-projection.mjs'

function fixture(t){
  const batches=new WcCrowdBatches()
  const material=new T.MeshStandardMaterial({alphaTest:.45})
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3))
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute([1,5,2,7,1,7,0,0,5,1,0,0],4))
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute([.6,.4,1e-7,0,.6,.4,0,0,.8,.2,0,0],4))
  geo.setIndex([0,1,2])
  const units=Array.from({length:3},(_,i)=>{
    const root=new T.Group(),mesh=new T.SkinnedMesh(geo,material)
    root.name='wc3_hfoo'
    root.add(mesh)
    const bones=Array.from({length:16},()=>new T.Bone())
    root.add(...bones)
    mesh.bind(new T.Skeleton(bones),new T.Matrix4())
    mesh.castShadow=mesh.receiveShadow=true
    mesh.wcImpact=new T.Vector3()
    mesh.wcCrowdPackable=material
    root.position.set(2+i*43,7,1+i)
    root.scale.setScalar(19)
    root.rotation.y=.32*i
    bones.forEach((b,j)=>b.position.x=j*.1+.23*i)
    root.updateMatrixWorld(true)
    mesh.skeleton.update()
    return mesh
  })
  const compact=(meshes,pass=0)=>{
    const list={opaque:meshes.map(object=>({object,geometry:geo,material:object.material,groupOrder:0,group:null}))}
    batches.compact(list,pass)
    return list.opaque.map(e=>e.object)
  }
  t.after(()=>{
    batches.dispose()
    geo.dispose()
    material.dispose()
    for(const u of units)u.skeleton.dispose()
  })
  return {batches,units,compact,geo}
}

function checkPacket(packet,units){
  assert.equal(packet.geometry.drawRange.count,units.length*3)
  const attrs=packet.geometry.attributes
  for(const [slot,unit] of units.entries()){
    const src=unit.geometry.attributes
    for(let i=0;i<12;i++){
      const w=src.skinWeight.array[i]
      assert.equal(attrs.skinWeight.array[slot*12+i],w)
      if(!w)continue
      const from=src.skinIndex.array[i]*16
      const at=attrs.skinIndex.array[slot*12+i]*16
      assert.deepEqual(packet.skeleton.boneMatrices.slice(at,at+16),unit.skeleton.boneMatrices.slice(from,from+16))
    }
  }
}

test('the shadow camera can have a different first member and the packet shrinks after a death',t=>{
  const {batches,units:[a,b,c],compact}=fixture(t)
  batches.begin()
  const main=compact([a,b]),sun=compact([b,c],1)
  assert.equal(main.length,1)
  assert.equal(sun.length,1)
  assert.notEqual(main[0],sun[0])
  checkPacket(main[0],[a,b])
  checkPacket(sun[0],[b,c])
  batches.begin()
  const [survivor]=compact([b])
  if(survivor!==b)checkPacket(survivor,[b])
})

test('independent flash, remains, phase, UGC, mirrored and custom payloads stay distinct',t=>{
  const {batches,units:[a,b],compact}=fixture(t)
  batches.begin()
  assert.equal(compact([a,b]).length,1)
  for(const change of [
    ()=>b.wcImpact.x=1,
    ()=>b.wcImpact.x=1e-6,
    ()=>b.material={...a.material,transparent:true},
    ()=>b.wcCrowdPackable=false,
    ()=>b.wcCrowdPackable=undefined,
    ()=>b.matrixWorld.scale(new T.Vector3(1,-1,1)),
    ()=>b.matrixWorld.scale(new T.Vector3(1,1.3,1)),
    ()=>b.customDepthMaterial={},
  ]){
    b.wcImpact.setScalar(0)
    b.material=a.material
    b.wcCrowdPackable=a.material
    b.parent.updateMatrixWorld(true)
    change()
    batches.begin()
    assert.equal(compact([a,b]).length,2,change.toString())
  }
  b.customDepthMaterial=undefined
  a.material.wreckParams=new T.Vector4()
  batches.begin()
  assert.equal(compact([a,b]).length,2)
})

test('the main projection remains the only hook and the WebGL fallback is unaffected',()=>{
  for(const gpu of [true,false]){
    const scene=new T.Scene(),camera=new T.Camera(),shadow=new T.Camera()
    const project=()=>{},pipeline={project,pushRenderItem(){},isCulled(){}}
    const renderer={backend:{isWebGPUBackend:gpu},drawingPipeline:pipeline,shadowMap:{type:T.PCFShadowMap}}
    const layer=new FieldProjection(renderer,scene,camera,shadow)
    const passes=[]
    const extra={begin(){passes.push('begin')},compact(list,pass){passes.push(pass)}}
    layer.begin(extra)
    const list={opaque:[],transparent:[]}
    pipeline.project(scene,camera,0,list,null)
    scene.overrideMaterial={isShadowPassMaterial:true}
    pipeline.project(scene,shadow,0,list,null)
    layer.end()
    assert.deepEqual(passes,gpu?['begin',0,1]:[])
    layer.dispose()
    assert.equal(pipeline.project,project)
  }
})

test('a reordered or larger shadow batch cannot overwrite a pending main draw',t=>{
  const {batches,units:[a,b,c],compact}=fixture(t)
  const texture=new T.Texture()
  t.after(()=>texture.dispose())
  a.material.map=texture
  batches.begin()
  const [view]=compact([a,b])
  checkPacket(view,[a,b])
  const before=view.skeleton.boneMatrices.slice()
  const [sun]=compact([b,a,c],1)
  checkPacket(sun,[b,a,c])
  assert.equal(sun.material.map,texture)
  assert.equal(sun.material.alphaTest,.45)
  checkPacket(view,[a,b])
  assert.deepEqual(view.skeleton.boneMatrices,before)
  batches.begin()
  const [changed]=compact([a,b])
  const [reversed]=compact([b,a],1)
  checkPacket(changed,[a,b])
  checkPacket(reversed,[b,a])
  // A second projection in the same frame cannot assume unchanged members.
  b.skeleton.bones[1].position.x+=.62
  b.parent.updateMatrixWorld(true)
  b.skeleton.update()
  checkPacket(compact([a,b],1)[0],[a,b])
})

test('a live instance retains its own impact and cutout after nested shadow submission',t=>{
  const {batches,units:[a,b],compact}=fixture(t)
  batches.begin()
  const [view]=compact([a,b])
  const [shadow]=compact([a,b],1)
  checkPacket(view,[a,b])
  checkPacket(shadow,[a,b])
  batches.begin()
  a.wcImpact.set(.72,.13,.11)
  const separate=compact([a,b])
  assert.equal(separate.length,2)
  assert.deepEqual(separate[0].wcImpact,a.wcImpact)
  assert.deepEqual(separate[1].wcImpact,b.wcImpact)
  const cast=compact([a,b],1)
  assert.equal(cast.length,1)
  checkPacket(cast[0],[a,b])
  assert.deepEqual(separate[0].wcImpact,a.wcImpact)
  assert.deepEqual(separate[1].wcImpact,b.wcImpact)
  batches.begin()
  const other=b.material.clone()
  t.after(()=>other.dispose())
  other.alphaTest=.3
  b.material=other
  b.wcCrowdPackable=other
  assert.equal(compact([a,b],1).length,2)
  b.material=b.wcCrowdPackable=a.material
  b.customDepthMaterial=other
  assert.equal(compact([a,b],1).length,2)
})
