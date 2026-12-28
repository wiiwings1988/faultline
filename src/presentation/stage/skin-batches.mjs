// Pack compatible opaque GLB primitives into the same 160-matrix palette
// already used by the field. Original objects still drive animations, sockets,
// overlays, culling, picking and team materials. No mesh simplification.
import {BufferGeometry,BufferAttribute,SkinnedMesh,Skeleton,Matrix4,AttachedBindMode,Object3D} from 'three'
import {writeAffineProduct} from './field-matrices.mjs'

const PALETTE=160, MAX_BATCH=12
const offsetMatrix=new Matrix4()

function layout(g){
  const {skinIndex,skinWeight,position}=g.attributes
  if(!skinIndex||!skinWeight||!position||!g.index||g.groups.length||
      position.count>9000||g.drawRange.start||g.drawRange.count<g.index.count||
      Object.keys(g.morphAttributes).length||Object.values(g.attributes).some(a=>a.isInterleavedBufferAttribute||a.isInstancedBufferAttribute||a.isFloat16BufferAttribute||a.count!==position.count))return null
  // A skeleton may have 160 joints, while a primitive only references 15.
  const joints=[],indices=new Map(),packed=new Uint16Array(position.count*4)
  for(let i=0;i<position.count;i++)for(let j=0;j<4;j++){
    const bone=skinIndex.getComponent(i,j)
    if(skinWeight.getComponent(i,j)===0)continue
    if(!indices.has(bone)){indices.set(bone,joints.length);joints.push(bone)}
    packed[i*4+j]=indices.get(bone)
  }
  const capacity=Math.min(MAX_BATCH,Math.floor(PALETTE/joints.length))
  if(!joints.length||capacity<3)return null
  return {capacity,joints,packed}
}
function repeatGeometry(src,{capacity,packed,joints}){
  const g=new BufferGeometry()
  for(const [name,attr] of Object.entries(src.attributes)){
    const indices=name==='skinIndex',a=indices?packed:attr.array
    const stream=new a.constructor(a.length*capacity)
    for(let i=0;i<capacity;i++){
      stream.set(a,i*a.length)
      if(indices)for(let k=i*a.length;k<(i+1)*a.length;k++)stream[k]+=i*joints.length
    }
    const copy=new BufferAttribute(stream,attr.itemSize,attr.normalized)
    copy.gpuType=attr.gpuType
    g.setAttribute(name,copy)
  }
  const n=src.attributes.position.count,indices=src.index.array
  const stream=new (n*capacity>65535?Uint32Array:Uint16Array)(indices.length*capacity)
  for(let i=0;i<capacity;i++)for(let j=0;j<indices.length;j++)stream[i*indices.length+j]=indices[j]+n*i
  g.setIndex(new BufferAttribute(stream,1))
  return g
}

function packet(src,group){
  // SkinnedMesh.bindMatrixInverse normally cancels object.matrixWorld.
  // Supply the same uniform scale for both transforms; translation and
  // rotation are already present in the live bone world matrices.
  // The repeated streams are immutable and shared by all packets and
  // both cameras. Each draw needs its own independent live index range.
  const geometry=new BufferGeometry()
  const streams=group.plan.streams??=repeatGeometry(src.geometry,group.plan)
  geometry.setIndex(streams.index)
  for(const key in streams.attributes)geometry.setAttribute(key,streams.attributes[key])
  const mesh=new SkinnedMesh(geometry,src.material)
  mesh.name='field.packed.'+src.name
  mesh.frustumCulled=false
  mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false
  mesh.castShadow=src.castShadow
  mesh.receiveShadow=src.receiveShadow
  mesh.renderOrder=src.renderOrder
  mesh.layers.mask=src.layers.mask
  mesh.matrixWorld.makeScale(32,32,32)
  mesh.bindMatrixInverse.copy(mesh.matrixWorld).invert()
  const skeleton=new Skeleton()
  skeleton.bones.length=PALETTE
  skeleton.boneMatrices=new Float32Array(PALETTE*16)
  skeleton.update=()=>{}
  mesh.skeleton=skeleton
  mesh.bindMatrix.copy(src.bindMatrix)
  return mesh
}
function uniformRigid(matrix){
  const m=matrix.elements
  const a=m[0]*m[0]+m[1]*m[1]+m[2]*m[2]
  return a>0&&Math.abs(a-(m[4]*m[4]+m[5]*m[5]+m[6]*m[6]))<.001&&
    Math.abs(a-(m[8]*m[8]+m[9]*m[9]+m[10]*m[10]))<.001&&
    Math.abs(m[0]*m[4]+m[1]*m[5]+m[2]*m[6])<.001&&
    Math.abs(m[0]*m[8]+m[1]*m[9]+m[2]*m[10])<.001&&
    Math.abs(m[4]*m[8]+m[5]*m[9]+m[6]*m[10])<.001&&matrix.determinant()>0
}

class Group {
  items=[]
  meshes=[]
  ids=[]
  frame=-1
  constructor(sample,plan){
    this.plan=plan
    this.source=sample.geometry
  }
  dispose(){
    for(const m of this.meshes){m.geometry.dispose();m.skeleton.dispose()}
    this.meshes.length=0
    this.items.length=0
  }
  flush(array,frame){
    this.frame=frame
    const {items,meshes}=this
    const {capacity,joints}=this.plan
    const main=this.main?.frame===frame?this.main:null
    this.ids.length=items.length
    for(let start=0,slot=0;start<items.length;start+=capacity,slot++){
      const count=Math.min(capacity,items.length-start)
      // An isolated unit starts on its normal material. Once the group
      // has drawn, keep its palette even for a one-unit tail or survivor.
      // Switching back would build a cold shader during a casualty.
      if(count===1&&!meshes.length)break
      const first=array[items[start]],source=first.object
      const mesh=meshes[slot]??=packet(source,this)
      let out=0
      const target=mesh.skeleton.boneMatrices
      const other=main?.meshes[slot]
      let match=!!other
      for(let i=start;i<start+count;i++){
        const id=array[items[i]].object.id
        this.ids[i]=id
        if(match&&main.ids[i]!==id)match=false
      }
      // The shadow camera often sees exactly the same palette. Reuse only
      // within this render and only when every slot has the same owner.
      if(match)target.set(other.skeleton.boneMatrices)
      for(let i=start;i<start+count;i++){
        const idx=items[i]
        // Compute the original per-bone product once for each palette entry.
        if(!match){
          const {bones,boneInverses}=array[idx].object.skeleton
          for(let j=0;j<joints.length;j++){
            const joint=joints[j],world=bones[joint].matrixWorld,inverse=boneInverses[joint]
            if(!writeAffineProduct(world,inverse,target,out))offsetMatrix.multiplyMatrices(world,inverse).toArray(target,out)
            out+=16
          }
        }
        if(i!==start)array[idx]=null
      }
      mesh.geometry.setDrawRange(0,count*this.source.index.count)
      first.object=mesh
      first.geometry=mesh.geometry
    }
    items.length=0
  }
}

export class SkinBatches {
  groups=new Map()
  layout=new WeakMap()
  active=[]
  frame=0
  compact(list,pass){
    const items=list.opaque
    if(items.length<40)return
    const active=this.active
    for(let i=0;i<items.length;i++){
      const entry=items[i],o=entry.object
      if(!o.isSkinnedMesh||!o.fieldPackable||o.material!==o.fieldPackable||!o.material.userData.sc2Shared||entry.group||
        o.material.transparent||!o.material.depthWrite||o.material.positionNode||!o.material.depthTest||
        o.customDepthMaterial||o.customDistanceMaterial||o.isInstancedMesh||o.morphTargetInfluences||o.bindMode!==AttachedBindMode||
        o.onBeforeRender!==Object3D.prototype.onBeforeRender||o.onAfterRender!==Object3D.prototype.onAfterRender||
        o.onBeforeShadow!==Object3D.prototype.onBeforeShadow||o.onAfterShadow!==Object3D.prototype.onAfterShadow||
        !uniformRigid(o.matrixWorld))continue
      const geom=o.geometry
      let mapping=this.layout.get(geom)
      if(mapping===undefined){mapping=layout(geom);this.layout.set(geom,mapping)}
      if(!mapping)continue
      let byMaterial=this.groups.get(geom)
      if(!byMaterial){
        this.groups.set(geom,byMaterial=new Map())
        const release=()=>{
          geom.removeEventListener('dispose',release)
          for(const pair of byMaterial.values())for(const group of pair)group?.dispose()
          this.groups.delete(geom)
          this.layout.delete(geom)
        }
        byMaterial.release=release
        geom.addEventListener('dispose',release)
      }
      let pair=byMaterial.get(o.material)
      if(!pair)byMaterial.set(o.material,pair=[])
      const group=pair[pass]??=new Group(o,mapping)
      if(pass===1)group.main=pair[0]
      if(!group.items.length){active.push(group);group.first=entry}
      const first=group.first,ref=first.object
      if(ref.castShadow!==o.castShadow||ref.receiveShadow!==o.receiveShadow||ref.renderOrder!==o.renderOrder||
        entry.groupOrder!==first.groupOrder||first.clippingContext!==entry.clippingContext||
        !o.bindMatrix.equals(ref.bindMatrix))continue
      group.items.push(i)
    }
    if(!active.length)return
    for(const group of active){group.flush(items,this.frame);group.first=null}
    let length=0
    for(let i=0;i<items.length;i++)if(items[i])items[length++]=items[i]
    items.length=length
    active.length=0
  }
  dispose(){
    for(const byMaterial of this.groups.values())byMaterial.release()
    this.groups.clear()
  }
}
