import {projectBeamFaces} from '../sc2/ordered-beams.mjs'
import {SkinBatches} from './skin-batches.mjs'
import {shareRemainsShadows} from './remains-shadows.mjs'
import {PCFShadowMap} from 'three'

// Three r187 normally walks every node again for the shadow camera, even
// non-casting sprites and skeletal joints. Collect the transform-only paths
// once per field draw. Let Three project each actual object, including all
// of its descendants, using its own frustum, material groups and z sorting.
// No changes to Object3D.visible, parent links, layers or render resources.
export class FieldProjection {
  constructor(renderer,scene,mainCamera,shadowCamera){
    this.mainCamera=mainCamera
    this.mask=null
    this.roots=[]
    this.orders=[]
    this.batches=renderer.backend?.isWebGPUBackend?new SkinBatches():null
    const pipe=renderer.drawingPipeline
    if(!pipe?.project||!pipe.isCulled||!pipe.pushRenderItem)return
    this.releaseShadows=shareRemainsShadows(renderer)
    const project=pipe.project
    const self=this
    this.ownProject=Object.hasOwn(pipe,'project')
    this.pipe=pipe
    this.original=project
    this.hook=function(object,camera,order,list,clip){
      if(object!==scene||!self.drawing||order!==0||camera.isArrayCamera)
        return project.call(this,object,camera,order,list,clip)
      const shadow=camera===shadowCamera&&scene.overrideMaterial?.isShadowPassMaterial===true&&
        renderer.shadowMap.type===PCFShadowMap
      if(!shadow&&camera!==mainCamera)return project.call(this,object,camera,order,list,clip)
      if(!scene.visible)return
      if(self.mask!==camera.layers.mask){
        self.roots.length=self.orders.length=0
        self.mask=camera.layers.mask
        self.collect(scene,order)
      }
      for(let i=0;i<self.roots.length;i++){
        const n=self.roots[i]
        if(shadow&&!n.castShadow&&n.children.length===0&&!n.isLight&&!n.isLOD&&!n.isBundleGroup)continue
        project.call(this,n,camera,self.orders[i],list,clip)
      }
      if(shadow||!scene.overrideMaterial){
        self.batches?.compact(list,shadow?1:0)
        self.extraBatches?.compact(list,shadow?1:0)
      }
      if(!shadow&&self.batches&&!scene.overrideMaterial&&list.transparent?.length&&
          !renderer.getRenderObjectFunction?.())projectBeamFaces(list.transparent)
    }
    pipe.project=this.hook
  }
  collect(parent,order){
    const children=parent.children
    for(let i=0;i<children.length;i++){
      const n=children[i]
      if(!n.visible)continue
      if(n.isBone||n.type==='Object3D'){
        if(n.children.length)this.collect(n,order)
      }else if(n.isGroup&&!n.isClippingGroup&&!n.isBundleGroup){
        if(n.children.length)this.collect(n,n.layers.mask&this.mask?n.renderOrder:order)
      }else{
        this.roots.push(n)
        this.orders.push(order)
      }
    }
  }
  prepare(){
    if(!this.pipe)return null
    this.mask=this.mainCamera.layers.mask
    this.roots.length=this.orders.length=0
    return this
  }
  // Optional actor-owned packets consume the same already culled lists.
  // There is still just one projection hook, restored by dispose().
  begin(extraBatches=null){
    this.drawing=true
    if(this.batches){
      this.batches.frame++
      this.extraBatches=extraBatches
      this.extraBatches?.begin()
    }
  }
  end(){
    this.extraBatches=null
    this.mask=null;this.drawing=false;this.roots.length=this.orders.length=0
  }
  dispose(){
    this.end()
    this.releaseShadows?.()
    this.batches?.dispose()
    if(this.pipe&&this.pipe.project===this.hook){
      if(this.ownProject)this.pipe.project=this.original
      else delete this.pipe.project
    }
  }
}
