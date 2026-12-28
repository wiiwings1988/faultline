import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {withTerrainImages} from './terrain-images.mjs'
import {detailSalvage} from '../src/presentation/stage/environment/detail-salvage.mjs'
import {propContact} from '../src/presentation/stage/environment/prop-contact.mjs'

const {finishTerrainPiece,releaseTerrainPieces}=await withTerrainImages(()=>
  import('../src/presentation/stage/environment/terrain-lab.mjs'))

async function salvage(t){
  const file=readFileSync(new URL('../assets/environment/atlas/01/structures.glb',import.meta.url))
  const {scene}=await new GLTFLoader().register(parser=>({
    name:'D35Geometry',
    // Node has no browser image decoder. Keep the material references,
    // accessors and transforms from the actual atlas, including D35-02.
    loadTexture(){return Promise.resolve(new T.Texture())},
    beforeRoot(){
      const {scenes,nodes}=parser.json
      scenes[0].nodes=scenes[0].nodes.filter(i=>/^D35-0[123]$/.test(nodes[i].name))
    },
  })).parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'')
  t.after(()=>releaseTerrainPieces(scene))
  return scene
}

async function footprint(root){
  const assets={
    copy:id=>root.getObjectByName(id).clone(),
    extent(id){
      const box=new T.Box3().setFromObject(this.copy(id))
      return {size:box.getSize(new T.Vector3()),center:box.getCenter(new T.Vector3())}
    },
  }
  const items=[{id:'D35-01',x:126,z:190,k:1.2,yaw:0},{id:'D35-03',x:340,z:150,k:1,yaw:1}]
  const {map}=await propContact(assets,{width:480,height:320},null,{items})
  const values=map.image.data
  map.dispose()
  return values
}

test('D35 hardware preserves the original hull, bounds, contact, mesh batches and shared instances',async t=>{
  const root=await salvage(t)
  const old=new Map(),contact=await footprint(root)
  root.traverse(m=>{if(m.isMesh)old.set(m,{geometry:m.geometry,material:m.material,matrix:m.matrix.clone()})})
  assert.ok(contact.some(Boolean))
  detailSalvage(root)
  const updated=[]
  let count=0
  root.traverse(m=>{
    if(!m.isMesh)return
    count++
    const ref=old.get(m),g=m.geometry,original=ref.geometry
    assert.equal(m.material,ref.material)
    assert.deepEqual(m.matrix,ref.matrix)
    if(g===original)return
    updated.push(m.parent===root?m.name:m.parent.name)
    assert.deepEqual(g.groups,original.groups)
    assert.deepEqual(g.boundingBox,original.boundingBox)
    assert.equal(g.userData.contactIndexCount,original.index.count)
    assert.equal(g.index.array.constructor,original.index.array.constructor)
    assert.deepEqual(g.index.array.subarray(0,original.index.count),original.index.array)
    for(const [name,a] of Object.entries(original.attributes)){
      const next=g.attributes[name]
      assert.equal(next.itemSize,a.itemSize)
      assert.equal(next.normalized,a.normalized)
      assert.equal(next.data?.stride,a.data?.stride)
      assert.equal(next.offset,a.offset)
      assert.deepEqual(next.array.subarray(0,a.array.length),a.array)
      assert.equal(next.count,g.attributes.position.count)
    }
  })
  assert.equal(count,old.size)
  assert.deepEqual(updated.sort(),['D35-01','D35-03'])
  assert.deepEqual(await footprint(root),contact)
  const copy=root.clone()
  detailSalvage(root)
  for(const m of old.keys())assert.equal(copy.getObjectByName(m.name).geometry,m.geometry)
})

test('D35 hardware adds valid atlas triangles and keeps the shared weather and shadow material path',async t=>{
  const root=await salvage(t)
  detailSalvage(root)
  const parts=[]
  root.traverse(m=>{if(m.geometry?.userData.contactIndexCount)parts.push(m)})
  assert.equal(parts.length,2)
  for(const mesh of parts){
    const geometry=mesh.geometry,index=geometry.index.array,start=geometry.userData.contactIndexCount
    const {position,normal,uv,color}=geometry.attributes
    assert.ok(index.length>start&&index.length%3===0&&position.count<65536)
    const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3()
    for(let i=start;i<index.length;i++){
      const id=index[i]
      assert.ok(id<position.count)
      assert.equal(color.getW(id),1)
      assert.ok(Math.abs(n.fromBufferAttribute(normal,id).length()-1)<.01)
      for(const value of [uv.getX(id),uv.getY(id)])assert.ok(value*3%1>.03&&value*3%1<.97)
      if(i%3!==0)continue
      a.fromBufferAttribute(position,id)
      b.fromBufferAttribute(position,index[i+1]).sub(a)
      c.fromBufferAttribute(position,index[i+2]).sub(a)
      assert.ok(b.cross(c).dot(n)>1e-6)
    }
  }
  const uniforms={coastalSnow:{value:.3},stormTracks:{value:new T.Texture()},stormSnowArea:{value:new T.Vector4()},
    noiseMap:{value:new T.Texture()},terrainWet:{value:1},terrainTime:{value:0},filmDrift:{value:new T.Vector2()},standingWater:{value:1}}
  finishTerrainPiece(root,uniforms,null)
  assert.equal(parts[0].material,parts[1].material)
  for(const mesh of parts){
    assert.ok(mesh.castShadow&&mesh.receiveShadow)
    assert.ok(mesh.material.isMeshStandardNodeMaterial&&mesh.material.colorNode&&mesh.material.roughnessNode)
  }
})
