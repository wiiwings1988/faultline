// Authored in the hero camera's world coordinates. Keep the original
// surfaces, scale and origin, including the space between the two soles.
export class Marine10Stage {
  constructor({scene}){
    this.root=scene
    scene.traverse(part=>{
      if(part.isMesh)part.castShadow=part.receiveShadow=true
    })
  }
  create(){
    const root=this.root
    return {root,sample(){},dispose(){root.removeFromParent()}}
  }
  dispose(){
    const resources=new Set(),images=new Set()
    this.root.traverse(part=>{
      if(!part.isMesh)return
      resources.add(part.geometry)
      for(const material of [part.material].flat()){
        if(resources.has(material))continue
        resources.add(material)
        for(const map of Object.values(material))if(map?.isTexture){
          resources.add(map)
          if(map.image?.close)images.add(map.image)
        }
      }
    })
    for(const item of resources)item.dispose()
    for(const image of images)image.close()
    this.root.clear()
  }
}
