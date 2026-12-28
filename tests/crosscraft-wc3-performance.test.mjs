// Exactness and lifecycle checks for the local Warcraft field optimizations.
// Actual frame time is measured in the real browser rather than asserted here.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {compactBodyPalettes,paletteOwner} from '../src/presentation/models/wc3/compact-palette.mjs'
import {attachWc3BodyBatch,canonicalWc3MaterialKey} from '../src/presentation/models/wc3/field-batching.mjs'
import {getObjectWorldMatrix,nodePositionInRoot,rootPointToWorld} from '../src/presentation/models/wc3/pose-cache.mjs'

function fixture(){
  const rig=new T.Group(), model=new T.Group(), bones=[]
  rig.add(model)
  for(let i=0;i<64;i++){
    const bone=new T.Bone()
    bone.position.set(i+.1,3.2,i*.22)
    model.add(bone)
    bones.push(bone)
  }
  rig.updateMatrixWorld(true)
  const skeleton=new T.Skeleton(bones)
  const material=new T.MeshStandardMaterial()
  const meshes=[]
  for(let k=0;k<2;k++){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3))
    g.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,.999999,1e-6,0,0,.5,.5,0,0],4))
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute([7+k,0,0,0,7+k,57,0,0,19+k,51,0,0],4))
    g.setIndex([0,1,2])
    const m=new T.SkinnedMesh(g,material)
    m.name='part'+k
    model.add(m)
    m.bind(skeleton)
    m.castShadow=m.receiveShadow=true
    meshes.push(m)
  }
  return {kind:'wc3_hfoo',entity:{},spec:{},rig,skeleton,meshes,sources:[material,material],flash:new T.Vector3()}
}

test('same-parent field batches keep independent animated visibility, impact and phase fallbacks',()=>{
  const body=fixture()
  const batch=attachWc3BodyBatch(body,{scene:body.rig,animations:[]})
  assert.ok(batch)
  const [a,b,merged]=body.meshes
  assert.equal(merged.wcImpact,body.flash)
  assert.equal(merged.parent,a.parent)
  assert.equal(merged.geometry.index.count,6)
  assert.equal(merged.castShadow,true)
  assert.deepEqual(body.meshes.map(m=>m.visible),[false,false,true])
  const compact=compactBodyPalettes(body)
  assert.ok(compact.savedBytesPerPass>0)
  const combinedSkeleton=merged.skeleton
  batch.sync()
  assert.equal(merged.skeleton,combinedSkeleton)
  assert.equal(paletteOwner(combinedSkeleton),body.skeleton)
  b.scale.setScalar(0);batch.sync()
  assert.deepEqual(body.meshes.map(m=>m.visible),[true,false,false])
  b.scale.setScalar(.99999);batch.sync()
  assert.deepEqual(body.meshes.map(m=>m.visible),[true,true,false])
  b.scale.setScalar(1);body.phase='cloaked';batch.sync()
  assert.deepEqual(body.meshes.map(m=>m.visible),[true,true,false])
  body.phase='';batch.sync()
  assert.deepEqual(body.meshes.map(m=>m.visible),[false,false,true])
  body.dead=true
  batch.dispose()
  assert.equal(merged.parent,null)
  assert.ok(a.visible && b.visible)
  compact.dispose()
  body.skeleton.dispose()
})

test('every nonzero influence retains the original joint and matrix, including tiny weights and a second live body',()=>{
  const a=fixture(),b=fixture()
  const raw=a.meshes[0].geometry
  const original=raw.attributes.skinIndex.array.slice()
  b.meshes[0].geometry=raw
  const first=compactBodyPalettes(a),second=compactBodyPalettes(b)
  assert.ok(first && second)
  assert.equal(a.meshes[0].geometry,b.meshes[0].geometry)
  assert.notEqual(a.meshes[0].skeleton,b.meshes[0].skeleton)
  assert.deepEqual(raw.attributes.skinIndex.array,original)
  for(const x of [1+1e-8,1,20.043,-.427,0,.125]){
    a.skeleton.bones[57].rotation.y=x
    a.skeleton.bones[7].position.x=x
    b.skeleton.bones[57].position.z=x-3
    for(const body of [a,b]){
      body.rig.updateMatrixWorld(true)
      const m=body.meshes[0],{skinIndex,skinWeight}=m.geometry.attributes
      assert.equal(skinWeight,raw.attributes.skinWeight)
      body.skeleton.update()
      m.skeleton.update()
      for(const [i,idx] of skinIndex.array.entries()){
        assert.ok(idx<m.skeleton.bones.length)
        if(skinWeight.array[i]===0)continue
        assert.equal(m.skeleton.bones[idx],body.skeleton.bones[original[i]])
        assert.deepEqual(m.skeleton.boneMatrices.slice(idx*16,idx*16+16),
          body.skeleton.boneMatrices.slice(original[i]*16,original[i]*16+16))
      }
    }
  }
  first.dispose()
  second.dispose()
})

test('never fold distinct source colours or custom rigs into a stock GLB plan',()=>{
  const material=new T.MeshStandardMaterial()
  const other=material.clone()
  assert.equal(canonicalWc3MaterialKey(material),canonicalWc3MaterialKey(other))
  const tint=material.clone()
  tint.color.r-=1e-6
  assert.notEqual(canonicalWc3MaterialKey(material),canonicalWc3MaterialKey(tint))
  const a=fixture()
  a.entity.ugcModel='custom'
  assert.equal(compactBodyPalettes(a),null)
  a.entity={};a.spec.building=true
  assert.equal(compactBodyPalettes(a),null)
  assert.equal(attachWc3BodyBatch(a,{scene:a.rig,animations:[]}),null)
})

test('socket cache follows pivots, reparenting, manual world poses and repeated sampling',()=>{
  const root=new T.Group(),other=new T.Group(),arm=new T.Bone(),weapon=new T.Bone()
  root.add(other,arm);arm.add(weapon)
  root.position.set(42,13,9)
  other.position.set(-9,12,6)
  arm.pivot=new T.Vector3(2,1,3)
  arm.scale.setScalar(.7)
  weapon.position.set(12,15,-3)
  for(const turn of [0,1,.2,.2,-.4,0]){
    arm.rotation.set(turn,.2,1)
    const expected=weapon.getWorldPosition(new T.Vector3())
    const actual=rootPointToWorld(root,nodePositionInRoot(root,weapon,new T.Vector3()))
    assert.ok(actual.distanceTo(expected)<1e-9)
    assert.ok(getObjectWorldMatrix(weapon).equals(weapon.matrixWorld))
    if(turn===1)other.add(arm)
  }
  arm.matrixWorldAutoUpdate=false
  arm.matrixWorld.makeTranslation(-14,4,33)
  const p=weapon.getWorldPosition(new T.Vector3())
  assert.ok(rootPointToWorld(root,nodePositionInRoot(root,weapon,new T.Vector3())).distanceTo(p)<1e-9)
})
