import * as T from 'three'
import {createRenderTarget} from './renderer.mjs'

// The bay's standing water shares the y=0 plane. Mirror the stage view below
// it and draw just the visible physical casters. No HUD, fog sheet, selection
// rings, weather, ground or water surface can enter this reflection texture.
export class PuddleReflection {
 matrix=new T.Matrix4()
 direction=new T.Vector3()
 clear=new T.Color()
 layer=30
 #marked=[]
 #lastCaptureMs=-1
 #lastCamX=NaN
 #lastCamZ=NaN
 #lastCamZoom=NaN
 #activeCamera=null
 #include=node=>{
  if(!node.layers.test(this.#activeCamera.layers)||node.layers.isEnabled(this.layer))return
  if(!node.isLight&&(!node.isMesh||node.material?.transparent||node.material?.depthWrite===false))return
  node.layers.enable(this.layer)
  this.#marked.push(node)
 }
 capture(renderer,scene,camera,terrain,actors,size){
  const scale=Math.min(.45,640/Math.max(size.x,size.y))
  const width=Math.max(1,Math.round(size.x*scale)),height=Math.max(1,Math.round(size.y*scale))
  const now=typeof performance!=='undefined'?performance.now():0
  const camMoved=Math.abs(camera.position.x-this.#lastCamX)+Math.abs(camera.position.z-this.#lastCamZ)>8||camera.zoom!==this.#lastCamZoom
  if(this.target&&this.target.width===width&&this.target.height===height&&!camMoved&&this.#lastCaptureMs>=0&&now-this.#lastCaptureMs<33){
   return this.target.texture
  }
  this.#lastCaptureMs=now
  this.#lastCamX=camera.position.x
  this.#lastCamZ=camera.position.z
  this.#lastCamZoom=camera.zoom
  if(!this.target)this.target=createRenderTarget(width,height,{minFilter:T.LinearFilter,magFilter:T.LinearFilter})
  else if(this.target.width!==width||this.target.height!==height)this.target.setSize(width,height)
  if(!this.view)this.view=camera.clone(false)
  const view=this.view
  view.copy(camera,false)
  view.position.y*=-1
  camera.getWorldDirection(this.direction)
  this.direction.y*=-1
  view.lookAt(this.direction.add(view.position))
  view.updateMatrixWorld(true)
  view.layers.set(this.layer)
  this.matrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse)

  const marked=this.#marked
  marked.length=0
  this.#activeCamera=camera
  const target=renderer.getRenderTarget(),background=scene.background
  const shadows=renderer.shadowMap.autoUpdate,alpha=renderer.getClearAlpha()
  renderer.getClearColor(this.clear)
  try{
   for(const object of scene.children)if(object.isLight)this.#include(object)
   for(const root of terrain)root.traverseVisible(this.#include)
   // ActorLayer contains the player snapshot only. Use the already posed
   // bodies so moving units and articulated parts agree with the main pass.
   for(const actor of actors)if(actor.base.visible)actor.body.root.traverseVisible(this.#include)
   scene.background=null
   renderer.shadowMap.autoUpdate=false
   renderer.setRenderTarget(this.target)
   renderer.setClearColor(0,0)
   renderer.clear()
   renderer.render(scene,view)
  }finally{
   for(let i=0;i<marked.length;i++)marked[i].layers.disable(this.layer)
   marked.length=0
   this.#activeCamera=null
   scene.background=background
   renderer.shadowMap.autoUpdate=shadows
   renderer.setRenderTarget(target)
   renderer.setClearColor(this.clear,alpha)
  }
  return this.target.texture
 }
 dispose(){this.target?.dispose();this.target=null;this.#lastCaptureMs=-1}
}
