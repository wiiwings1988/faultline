import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {SkinBatches} from '../src/presentation/stage/skin-batches.mjs'
import {FieldProjection} from '../src/presentation/stage/field-projection.mjs'
import {updateFieldMatrices} from '../src/presentation/stage/field-matrices.mjs'
import {embeddedImages} from '../src/presentation/sc2/embedded-images.mjs'

function makeField(){
  const scene=new T.Scene(),body=new T.Group(),arm=new T.Bone(),joint=new T.Bone()
  const shell=new T.SkinnedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial())
  const lens=new T.Sprite(),lamp=new T.PointLight()
  const size=shell.geometry.attributes.position.count
  shell.geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(Array.from({length:size},()=>[0,1,0,0]).flat(),4))
  shell.geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(Array.from({length:size},()=>[.25,.75,0,0]).flat(),4))
  body.renderOrder=4
  body.position.set(22,-3,37)
  body.scale.setScalar(3)
  body.rotation.set(.42,.16,.57)
  joint.position.y=1.4
  scene.add(body)
  body.add(arm,shell)
  arm.add(joint)
  joint.add(lens,lamp)
  shell.bind(new T.Skeleton([arm,joint]),new T.Matrix4())
  shell.castShadow=true
  return {scene,body,arm,joint,shell,lens,lamp}
}

test('world update and projected group orders survive animated mounts, reparenting and the shadow pass',()=>{
  const a=makeField(),b=makeField()
  const main=new T.OrthographicCamera(),sun=new T.OrthographicCamera()
  function render(object,cam,order,list){
    if(!object.visible)return
    if(object.layers.test(cam.layers)){
      if(object.isGroup)order=object.renderOrder
      else if(object.isMesh||object.isSprite||object.isLight)list.push([object,order])
    }
    for(const child of object.children)this.project(child,cam,order,list)
  }
  const renderer={drawingPipeline:{project:render,pushRenderItem(){},isCulled(){}},shadowMap:{type:T.PCFShadowMap}}
  const view=new FieldProjection(renderer,a.scene,main,sun)
  for(let i=0;i<12;i++){
    for(const {arm,joint,body,lens} of [a,b]){
      arm.rotation.x=i*.13
      body.layers.set(i===3?1:0)
      if(i===8)body.add(lens)
      joint.visible=i!==5
      joint.scale.setScalar((i+1)/8)
    }
    updateFieldMatrices(a.scene,view)
    b.scene.updateMatrixWorld()
    for(const key of ['arm','joint','body','shell','lens','lamp']){
      assert.deepEqual(a[key].matrixWorld.elements,b[key].matrixWorld.elements)
    }
    view.begin()
    const got=[],expected=[],cast=[]
    renderer.drawingPipeline.project(a.scene,main,0,got,null)
    render.call({project:render},a.scene,main,0,expected,null)
    assert.deepEqual(got,expected)
    a.scene.overrideMaterial={isShadowPassMaterial:true}
    renderer.drawingPipeline.project(a.scene,sun,0,cast,null)
    assert.deepEqual(cast,expected.filter(([o])=>o.isLight||o.castShadow))
    a.scene.overrideMaterial=null
    view.end()
  }
  view.dispose()
  assert.equal(renderer.drawingPipeline.project,render)
})

test('bone products match Three after external edits, pivots, manual matrices and ancestor changes',()=>{
  const a=makeField(),b=makeField()
  const check=edit=>{
    edit(a);edit(b)
    updateFieldMatrices(a.scene)
    b.scene.updateMatrixWorld()
    for(const k of ['body','arm','joint','shell','lens','lamp']){
      assert.deepEqual(a[k].matrix.elements,b[k].matrix.elements,k+' local')
      assert.deepEqual(a[k].matrixWorld.elements,b[k].matrixWorld.elements,k+' world')
      assert.equal(a[k].matrixWorldNeedsUpdate,b[k].matrixWorldNeedsUpdate,k+' dirty')
    }
  }
  check(({arm,joint})=>{
    arm.position.set(-5,2,0)
    joint.pivot=new T.Vector3(1,.33,-.82)
    joint.scale.set(-.7,1.8,.51)
    joint.quaternion.set(.21,.36,-.42,.71).normalize()
  })
  check(({arm,joint})=>{
    arm.matrix.makeScale(4,9,-1)
    joint.matrixWorld.makeTranslation(8,7,12)
  })
  check(({body,joint})=>{body.position.x+=15;joint.quaternion.y=-.53})
  check(({body})=>{
    body.matrixAutoUpdate=false
    body.matrix.elements[3]=.001
  })
  check(({body,arm})=>{
    body.matrixAutoUpdate=true
    arm.matrixAutoUpdate=false
    arm.matrix.makeTranslation(11,-14,17)
  })
  check(({arm,joint})=>{
    arm.matrixAutoUpdate=true
    joint.matrixWorldAutoUpdate=false
    joint.matrixWorld.makeRotationX(.42)
  })
  check(({body,joint})=>{joint.matrixWorldAutoUpdate=true;body.add(joint)})
})

function listEntry(object){
  return {object,geometry:object.geometry,material:object.material,group:null,groupOrder:0}
}
function packetField(t){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,0,1,0],3))
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0,0,1,0,0,1,0,0,0],4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,.5,.5,0,0,1,0,0,0],4))
  g.setIndex([0,1,2])
  const mat=new T.MeshStandardMaterial(),field=new SkinBatches()
  mat.userData.sc2Shared=true
  const units=Array.from({length:44},(_,i)=>{
    const mesh=new T.SkinnedMesh(g,mat)
    mesh.fieldPackable=mat
    mesh.position.set(i*3,2,i)
    mesh.rotation.y=i/18
    mesh.scale.setScalar(32)
    const a=new T.Bone(),b=new T.Bone()
    a.add(b)
    mesh.add(a)
    b.position.set(i*.21,0,0)
    b.rotation.x=i*.05
    mesh.bind(new T.Skeleton([a,b],[new T.Matrix4(),new T.Matrix4()]),new T.Matrix4())
    mesh.updateMatrixWorld(true)
    return mesh
  })
  t.after(()=>{field.dispose();mat.dispose();g.dispose()})
  return {field,units,g,mat}
}
function validate(field,units,pass){
  const list={opaque:units.map(listEntry)}
  field.compact(list,pass)
  const draws=list.opaque.map(item=>item.object)
  assert.ok(draws.length<units.length)
  let offset=0
  const v=new T.Vector3(),expected=new T.Vector3(),sample=new T.Vector3(),matrix=new T.Matrix4()
  for(const mesh of draws){
    const geo=mesh.geometry
    assert.equal(mesh.material,units[0].material)
    const count=geo.drawRange.count/3
    for(let i=0;i<count;i++)for(let c=0;c<3;c++){
      const actor=units[offset+i]
      actor.getVertexPosition(c,expected).applyMatrix4(actor.matrixWorld)
      const idx=geo.index.getX(3*i+c)
      v.fromBufferAttribute(geo.attributes.position,idx).applyMatrix4(mesh.bindMatrix)
      sample.set(0,0,0)
      for(let j=0;j<4;j++){
        const joint=geo.attributes.skinIndex.getComponent(idx,j)
        const w=geo.attributes.skinWeight.getComponent(idx,j)
        matrix.fromArray(mesh.skeleton.boneMatrices,joint*16)
        sample.addScaledVector(v.clone().applyMatrix4(matrix),w)
      }
      sample.applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrixWorld)
      assert.ok(sample.distanceTo(expected)<.0001,'animated world vertex')
    }
    offset+=count
  }
  assert.equal(offset,units.length)
  return draws
}
test('color and shadow share only immutable streams, not independent poses or visible ranges',t=>{
  const {field,units,g}=packetField(t)
  const color=validate(field,units,0)
  const shadow=validate(field,units.slice().reverse(),1)
  assert.notEqual(color[0].skeleton,shadow[0].skeleton)
  assert.equal(color[0].geometry.index,shadow[0].geometry.index)
  field.frame++
  units[0].skeleton.bones[1].position.x+=1.2
  units[0].updateMatrixWorld()
  validate(field,units.slice(0,41),0)
  validate(field,units,1)
  g.dispose()
  assert.equal(field.groups.size,0)
})
test('each packed palette slot is the exact Float32 product with its own inverse bind',t=>{
  const {field,units}=packetField(t)
  for(const [i,u] of units.entries()){
    u.skeleton.boneInverses[0].makeRotationY(i*.19).setPosition(i,-.125,.4)
    const inv=u.skeleton.boneInverses[1].makeScale(-.25,.17,1.1)
    if(i===17)inv.elements[3]=.02
    if(i===25)inv.elements[7]=-0
  }
  for(const pass of [0,1]){
    const list={opaque:units.map(listEntry)}
    field.compact(list,pass)
    assert.ok(list.opaque.length<units.length)
    let i=0
    for(const {object} of list.opaque){
      const count=object.geometry.drawRange.count/3
      const actual=object.skeleton.boneMatrices
      let offset=0
      for(let j=0;j<count;j++){
        const {bones,boneInverses}=units[i++].skeleton
        for(let k=0;k<2;k++){
          const m=new T.Matrix4().multiplyMatrices(bones[k].matrixWorld,boneInverses[k])
          assert.deepEqual(actual.subarray(offset,offset+16),Float32Array.from(m.elements))
          offset+=16
        }
      }
    }
    assert.equal(i,units.length)
  }
})
test('material overrides, non-uniform transforms and custom draw hooks retain the single-draw path',t=>{
  const {field,units}=packetField(t)
  units[0].material=new T.MeshBasicMaterial({transparent:true})
  units[1].scale.x=1
  units[1].updateMatrixWorld()
  units[2].onBeforeRender=()=>{}
  const list={opaque:units.map(listEntry)}
  field.compact(list,0)
  assert.deepEqual(list.opaque.slice(0,3).map(i=>i.object),units.slice(0,3))
  units[0].material.dispose()
})

test('embedded bitmap decode shares one source and preserves GLTF MIME, sampling flags and metadata',async t=>{
  const original=globalThis.createImageBitmap
  t.after(()=>{if(original)globalThis.createImageBitmap=original;else delete globalThis.createImageBitmap})
  let decodes=0,external=0
  globalThis.createImageBitmap=async(blob,opts)=>{
    decodes++
    assert.equal(blob.type,'image/webp')
    assert.equal(opts.colorSpaceConversion,'none')
    assert.equal(opts.premultiplyAlpha,'none')
    return {width:2,height:2}
  }
  const parser={sourceCache:{},json:{images:[{bufferView:2,mimeType:'image/webp',extras:{hdUri:'wave'}},{uri:'external.png'}]},
    getDependency:async()=>new Uint8Array([1,2,3]),loadImageSource(){external++;return 'ordinary'}}
  embeddedImages(parser)
  const loader={isImageBitmapLoader:true,options:{premultiplyAlpha:'none'}}
  const [a,b]=await Promise.all([parser.loadImageSource(0,loader),parser.loadImageSource(0,loader)])
  assert.equal(decodes,1)
  assert.notEqual(a,b)
  assert.equal(a.source,b.source)
  assert.deepEqual(a.userData,{mimeType:'image/webp',hdUri:'wave'})
  assert.equal(parser.loadImageSource(1,loader),'ordinary')
  assert.equal(external,1)
})

test('a one-unit tail and the final survivor retain the already compiled palette and current pose', t => {
  const {field,units}=packetField(t)
  // The field optimizer runs only in populated views. Keep a full set of
  // unrelated, non-batched entries in view as the squad loses members.
  const scenery=Array.from({length:40},()=>listEntry(new T.Object3D()))
  function project(actors,pass) {
    const list={opaque:[...actors.map(listEntry),...scenery]}
    field.compact(list,pass)
    assert.deepEqual(list.opaque.slice(-40),scenery)
    return list.opaque.slice(0,-40).map(entry=>entry.object)
  }
  assert.equal(project([units[0]],0)[0],units[0],'an initially lone unit needs no packed streams')
  field.frame++
  const initial=validate(field,units,0)
  field.frame++
  const tail=project(units.slice(0,13),0)
  assert.equal(tail.length,2)
  assert.equal(tail[1],initial[1])
  assert.equal(tail[1].geometry.drawRange.count,3)
  field.frame++
  units[12].skeleton.bones[1].position.z+=2
  units[12].updateMatrixWorld(true)
  const [last]=project([units[12]],0)
  assert.equal(last,initial[0])
  assert.equal(last.geometry.drawRange.count,3)
  const skin=units[12].skeleton
  const matrix=new T.Matrix4().multiplyMatrices(skin.bones[1].matrixWorld,skin.boneInverses[1])
  assert.deepEqual(last.skeleton.boneMatrices.slice(16,32),Float32Array.from(matrix.elements))
  assert.equal(project([units[12]],1)[0],units[12],'the shadow camera has no packed draw yet')
})
