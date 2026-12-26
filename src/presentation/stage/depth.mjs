import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {attachDepthTexture, createRenderTarget} from './renderer.mjs'

function makeDepthOnlyMaterial(side, positionNode = null) {
  const mat = new MeshBasicNodeMaterial({
    colorWrite: false,
    depthTest: true,
    depthWrite: true,
    side,
    fog: false,
    toneMapped: false,
  })
  if (positionNode) mat.positionNode = positionNode
  return mat
}

/** Stage-owned opaque depth pass, using the one battle scene/camera/renderer. */
export class FieldDepth {
  size=new T.Vector2()
  #staticDepthMats=new Map()
  #displacedDepthMats=new WeakMap()
  #ownedDepthMats=new Set()
  #hidden=[]
  #swappedNodes=[]
  #swappedMats=[]

  #depthOnlyFor(node, mat){
    // Three r187 MeshBasicNodeMaterial automatically injects skinning() when object.isSkinnedMesh,
    // so opaque skinned units can safely use the depth-only material instead of running full PBR.
    if(node.morphTargetInfluences?.length||Array.isArray(mat))return null
    if(mat.transparent||mat.alphaTest>0||mat.alphaMap||mat.maskNode||mat.displacementMap)return null
    if(mat.userData?.fieldDepthMaterial)return mat.userData.fieldDepthMaterial
    const posNode=mat.positionNode??null
    if(!posNode){
      const side=mat.side??T.FrontSide
      let dm=this.#staticDepthMats.get(side)
      if(!dm){
        dm=makeDepthOnlyMaterial(side)
        this.#staticDepthMats.set(side,dm)
        this.#ownedDepthMats.add(dm)
      }
      return dm
    }
    let dm=this.#displacedDepthMats.get(mat)
    if(!dm){
      dm=makeDepthOnlyMaterial(mat.side??T.FrontSide,posNode)
      this.#displacedDepthMats.set(mat,dm)
      this.#ownedDepthMats.add(dm)
    }
    return dm
  }

  capture(renderer,scene,camera){
    renderer.getDrawingBufferSize(this.size)
    const fullWidth=Math.max(1,Math.round(this.size.x)),fullHeight=Math.max(1,Math.round(this.size.y))
    // Volumetric sand/blizzard fog stops against terrain/cliffs/buildings with 50-90 wu steps;
    // 0.35x resolution halves depth raster cost vs 0.5x while staying visually identical.
    const width=Math.max(1,Math.round(fullWidth*.35)),height=Math.max(1,Math.round(fullHeight*.35))
    if(!this.target){this.target=createRenderTarget(width,height,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true});attachDepthTexture(this.target,width,height,T.UnsignedIntType)}
    else if(this.target.width!==width||this.target.height!==height)this.target.setSize(width,height)
    const target=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate
    const hidden=this.#hidden,swappedNodes=this.#swappedNodes,swappedMats=this.#swappedMats
    hidden.length=0;swappedNodes.length=0;swappedMats.length=0
    scene.traverseVisible(node=>{
      if(!node.isMesh&&!node.isPoints&&!node.isLine&&!node.isSprite)return
      const mat=node.material
      if(!mat)return
      // Skip thin grass, ground-hugging creep, and SkinnedMesh combat infantry from the soft
      // volumetric fog depth pass: ground/cliffs/buildings already occlude the 50-90 wu volume
      // steps, avoiding 2.5M+ triangles and synchronous skinned depth pipeline compiles.
      const skip=Boolean(node.isSkinnedMesh||node.userData?.skipFieldDepth)
      const writesDepth=!skip&&(Array.isArray(mat)?mat.some(m=>m&&m.depthWrite!==false):mat.depthWrite!==false)
      if(!writesDepth){
        if(node.children.length===0){
          node.visible=false
          hidden.push(node)
        }
        return
      }
      if(node.customDepthMaterial){
        swappedNodes.push(node)
        swappedMats.push(mat)
        node.material=node.customDepthMaterial
        return
      }
      if(node.isMesh){
        const dm=this.#depthOnlyFor(node,mat)
        if(dm){
          swappedNodes.push(node)
          swappedMats.push(mat)
          node.material=dm
        }
      }
    })
    renderer.shadowMap.autoUpdate=false
    try{renderer.setRenderTarget(this.target);renderer.render(scene,camera)}finally{
      for(let i=0;i<swappedNodes.length;i++)swappedNodes[i].material=swappedMats[i]
      for(let i=0;i<hidden.length;i++)hidden[i].visible=true
      hidden.length=0;swappedNodes.length=0;swappedMats.length=0
      renderer.setRenderTarget(target);renderer.shadowMap.autoUpdate=auto
    }
    return {texture:this.target.depthTexture,width:fullWidth,height:fullHeight}
  }
  dispose(){
    this.target?.dispose();this.target=null
    for(const dm of this.#ownedDepthMats)dm.dispose()
    this.#ownedDepthMats.clear()
    this.#staticDepthMats.clear()
  }
}
