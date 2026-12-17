/** Dispose only resources owned by a detached component, once per instance. */
export function disposeTree(root){
  const geometries=new Set(),materials=new Set(),textures=new Set()
  root.traverse(node=>{
    if(node.geometry)geometries.add(node.geometry)
    for(const material of Array.isArray(node.material)?node.material:node.material?[node.material]:[]){
      materials.add(material)
      for(const value of Object.values(material))if(value?.isTexture)textures.add(value)
    }
  })
  for(const texture of textures)texture.dispose()
  for(const material of materials)material.dispose()
  for(const geometry of geometries)geometry.dispose()
}
