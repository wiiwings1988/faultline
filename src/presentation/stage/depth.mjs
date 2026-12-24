import * as T from 'three'
import {attachDepthTexture, createRenderTarget} from './renderer.mjs'
/** Stage-owned opaque depth pass, using the one battle scene/camera/renderer. */
export class FieldDepth {
  size=new T.Vector2()
  capture(renderer,scene,camera){
    renderer.getDrawingBufferSize(this.size)
    const fullWidth=Math.max(1,Math.round(this.size.x)),fullHeight=Math.max(1,Math.round(this.size.y))
    const width=Math.max(1,Math.round(fullWidth*.5)),height=Math.max(1,Math.round(fullHeight*.5))
    if(!this.target){this.target=createRenderTarget(width,height,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true});attachDepthTexture(this.target,width,height,T.UnsignedIntType)}
    else if(this.target.width!==width||this.target.height!==height)this.target.setSize(width,height)
    const target=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate
    const hidden=[],swapped=[]
    scene.traverseVisible(node=>{
      if(!node.isMesh&&!node.isPoints&&!node.isLine&&!node.isSprite)return
      const mat=node.material
      if(!mat)return
      const writesDepth=Array.isArray(mat)?mat.some(m=>m&&m.depthWrite!==false):mat.depthWrite!==false
      if(!writesDepth){
        if(node.children.length===0){
          node.visible=false
          hidden.push(node)
        }
        return
      }
      if(node.customDepthMaterial){
        swapped.push([node,mat])
        node.material=node.customDepthMaterial
      }
    })
    renderer.shadowMap.autoUpdate=false
    try{renderer.setRenderTarget(this.target);renderer.clear();renderer.render(scene,camera)}finally{
      for(const [node,mat] of swapped)node.material=mat
      for(const node of hidden)node.visible=true
      renderer.setRenderTarget(target);renderer.shadowMap.autoUpdate=auto
    }
    return {texture:this.target.depthTexture,width:fullWidth,height:fullHeight}
  }
  dispose(){this.target?.dispose();this.target=null}
}
