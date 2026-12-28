import {DoubleSide, FrontSide, Mesh, Object3D} from 'three'

// Each unlit ribbon is two intersecting planes. Three normally draws the
// back faces and then the front faces of *each* transparent object. Preserve
// that order with two runs of indices and hardware back-face culling. Sorting
// is still done on the original item, including its group, depth and ID.
export function prepareBeamFaces(geometry) {
  const n = geometry.attributes.position.count
  const order = new Uint16Array(2*n)
  for (let i=0;i<n;i+=3) {
    order[i]=i; order[i+1]=i+2; order[i+2]=i+1
    order[n+i]=i; order[n+i+1]=i+1; order[n+i+2]=i+2
  }
  const faces = geometry.clone().setIndex(Array.from(order))
  geometry.fieldBeamFaces = faces
  geometry.addEventListener('dispose', () => faces.dispose())
  return geometry
}

// Only the field WebGPU color pass uses this private draw representation.
// The original double-sided objects remain available to other cameras,
// warm-up, previews and the effect pool, with no shared state changes.
const ribbons = new WeakMap()
export function projectBeamFaces(items) {
  for (let i=0; i<items.length; i++) {
    const item=items[i], faces=item.geometry?.fieldBeamFaces
    if (!faces) continue
    const {object,material}=item
    if (item.group || object.geometry!==item.geometry || object.material!==material ||
        !object.isMesh || object.isInstancedMesh || object.isSkinnedMesh ||
        !material.isMeshBasicMaterial || material.isNodeMaterial || !material.transparent ||
        material.depthWrite || material.side!==DoubleSide || material.forceSinglePass ||
        object.onBeforeRender!==Object3D.prototype.onBeforeRender ||
        object.onAfterRender!==Object3D.prototype.onAfterRender) continue
    let entry=ribbons.get(object)
    if (!entry || entry.source!==material || entry.mesh.geometry!==faces) {
      entry?.release()
      const mat=material.clone()
      mat.side=FrontSide
      const mesh=new Mesh(faces,mat)
      mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false
      const release=()=>{
        material.removeEventListener('dispose',release)
        ribbons.delete(object)
        mat.dispose()
      }
      material.addEventListener('dispose',release)
      entry={mesh,source:material,version:material.version,release}
      ribbons.set(object,entry)
    }
    const {mesh}=entry, mat=mesh.material
    if (material.version!==entry.version || mat.map!==material.map) {
      mat.copy(material)
      mat.side=FrontSide
      mat.needsUpdate=true
      entry.version=material.version
    }
    mat.color.copy(material.color)
    mat.opacity=material.opacity
    mesh.matrixWorld.copy(object.matrixWorld)
    mesh.renderOrder=object.renderOrder
    item.object=mesh
    item.material=mat
    item.geometry=faces
  }
}
