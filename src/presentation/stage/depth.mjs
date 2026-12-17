import * as T from 'three'
/** Stage-owned opaque depth pass, using the one battle scene/camera/renderer. */
export class FieldDepth {
  size=new T.Vector2()
  capture(renderer,scene,camera){
    renderer.getDrawingBufferSize(this.size)
    const width=Math.max(1,Math.round(this.size.x)),height=Math.max(1,Math.round(this.size.y))
    if(!this.target){this.target=new T.WebGLRenderTarget(width,height,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true});this.target.depthTexture=new T.DepthTexture(width,height,T.UnsignedIntType)}
    else if(this.target.width!==width||this.target.height!==height)this.target.setSize(width,height)
    const target=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate=false
    try{renderer.setRenderTarget(this.target);renderer.clear();renderer.render(scene,camera)}finally{renderer.setRenderTarget(target);renderer.shadowMap.autoUpdate=auto}
    return {texture:this.target.depthTexture,width,height}
  }
  dispose(){this.target?.dispose();this.target=null}
}
