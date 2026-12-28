import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {medicPaint,paintKey} from '../../../../models/medic/paint.mjs'

// The authored medic is made of rigid plates. Bind their vertices to the
// original animated joints so the miniature costs one draw per medic, not
// one draw per plate. Use the existing team palette in the room renderer.
export async function loadMiniMedic(loader) {
  const bytes=await loader.loadBinary('presentation/models/packs/medic-01c-low-glb.js')
  const asset=await new GLTFLoader().parseAsync(bytes.slice().buffer,'')
  const {scene}=asset
  scene.updateMatrixWorld(true)
  const paint=medicPaint(0)
  const xyz=[],nrm=[],tint=[],skin=[],weights=[],indices=[]
  const bones=[],pieces=[],joints=new Map()
  const normal=new T.Matrix3(),point=new T.Vector3()
  scene.traverse(o=>{
    if(!o.isMesh)return
    pieces.push(o)
    if(!joints.has(o.parent)){
      joints.set(o.parent,bones.length)
      bones.push(o.parent)
    }
    const bone=joints.get(o.parent)
    const surface=o.material
    const color=paint[paintKey(surface.name,o.name)]?.[0]??surface.color
    const g=o.geometry,base=xyz.length/3
    const {position,normal:axis}=g.attributes
    normal.getNormalMatrix(o.matrixWorld)
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld)
      xyz.push(point.x,point.y,point.z)
      point.fromBufferAttribute(axis,i).applyNormalMatrix(normal)
      nrm.push(point.x,point.y,point.z)
      tint.push(color.r,color.g,color.b)
      skin.push(bone,0,0,0)
      weights.push(1,0,0,0)
    }
    for(let i=0;i<(g.index?.count??position.count);i++)indices.push(base+(g.index?g.index.getX(i):i))
  })
  const geometry=new T.BufferGeometry()
  for(const [key,values] of [['position',xyz],['normal',nrm],['color',tint]]){
    geometry.setAttribute(key,new T.Float32BufferAttribute(values,3))
  }
  geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(skin,4))
  geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  geometry.setIndex(indices)
  const model=new T.SkinnedMesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.4,metalness:.17}))
  model.bind(new T.Skeleton(bones))
  for(const o of pieces){o.removeFromParent();o.geometry.dispose()}
  const textures=new Set()
  for(const m of new Set(pieces.map(o=>o.material))){
    for(const value of Object.values(m))if(value?.isTexture)textures.add(value)
    m.dispose()
  }
  for(const map of textures)map.dispose()
  scene.add(model)
  return {scene,animations:asset.animations}
}
