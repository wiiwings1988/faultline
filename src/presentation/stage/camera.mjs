import {OrthographicCamera, Vector3} from 'three'
import {mapSize,hasRelief,stormRegion} from '../../domain/shared.ts'

export const elevation=0.70
const sin=Math.sin(elevation), cos=Math.cos(elevation)
// Match StarCraft II core.sc2mod CameraData.xml ZoomTable (Distance 34.0 default/max-out -> 18.0 max-in = 1.89x;
// 1.0x normal spans ~1060x690 wu = 33x21.5 SC2 grid, matching SC2 Distance=34 vFOV=27.8° and SC1 11.6-tile depth).
const MIN_ZOOM_FACTOR=1.0, MAX_ZOOM_FACTOR=34/18
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))

/** HUD coordinates are CSS pixels. The camera keeps the same azimuth, so
 * each pointer ray crosses one column of the surveyed triangular mesh. */
export class FieldCamera {
  camera=new OrthographicCamera(-1,1,1,-1,10,7400)
  center={x:625,y:1070}
  factor=1
  margin=0
  size=mapSize()
  relief=false
  fit=false
  #lookTarget=new Vector3()
  #cachedBounds={x:0,y:0,w:0,h:0}
  #boundsDirty=true
  constructor(canvas) {
    this.canvas=canvas
    this.resize()
  }
  resize() {
    const b=this.rect=this.canvas.getBoundingClientRect()
    const {width:W,height:H}=this.size
    const reference=Math.min(b.width/1060,b.height/(690*sin))
    this.normal=this.relief?Math.max(reference,Math.min(b.width/630,b.height/(1450*sin))):reference
    const coverScale=Math.max(b.width/W,b.height/(H*sin))
    this.overviewScale=this.relief?Math.min(b.width/(W+300),b.height/((H+420)*sin)):coverScale
    this.minScale=Math.max(coverScale,this.normal*MIN_ZOOM_FACTOR)
    this.maxScale=Math.max(this.minScale,this.normal*MAX_ZOOM_FACTOR)
    this.scale=this.fit?this.overviewScale:clamp(this.normal*this.factor,this.minScale,this.maxScale)
    this.factor=this.scale/this.normal
    const w=b.width/this.scale,h=b.height/this.scale
    Object.assign(this.camera,{left:-w/2,right:w/2,top:h/2,bottom:-h/2})
    this.camera.updateProjectionMatrix()
    this.#boundsDirty=true
    this.look(this.center)
  }
  bounds() {
    if(this.#boundsDirty){
      const w=this.rect.width/this.scale,h=this.rect.height/(sin*this.scale)
      this.#cachedBounds={x:this.center.x-w/2,y:this.center.y-h/2,w,h}
      this.#boundsDirty=false
    }
    return this.#cachedBounds
  }
  look(p) {
    const w=this.rect.width/this.scale,h=this.rect.height/(sin*this.scale)
    const {width:W,height:H}=this.size
    const x=w>W+2*this.margin?W/2:clamp(p.x,w/2-this.margin,W-w/2+this.margin)
    const y=h>H+2*this.margin?H/2:clamp(p.y,h/2-this.margin,H-h/2+this.margin)
    this.center={x,y}
    this.#cachedBounds={x:x-w/2,y:y-h/2,w,h}
    this.#boundsDirty=false
    const d=this.relief?10000:3800
    this.camera.position.set(x,sin*d,y+cos*d)
    this.camera.lookAt(this.#lookTarget.set(x,0,y))
    this.camera.updateMatrixWorld()
  }
  setMap(map){
    this.size=mapSize(map)
    this.relief=hasRelief(map)
    this.heightAt=this.relief?stormRegion(map).heightAt:undefined
    this.margin=map==='coastal'?160:0
    this.camera.far=this.relief?22000:7400
    this.reset()
  }
  reset() { this.fit=false;this.factor=1; this.resize() }
  setCloseView(close,minDepth=0) {
    this.fit=false
    this.factor=close?MAX_ZOOM_FACTOR:MIN_ZOOM_FACTOR
    this.resize()
    if(minDepth>this.bounds().h){
      this.factor=Math.max(MIN_ZOOM_FACTOR,this.factor*this.bounds().h/minDepth)
      this.resize()
    }
  }
  overview() {
    this.fit=this.relief;this.factor=MIN_ZOOM_FACTOR;this.resize()
    this.look({x:this.size.width/2,y:this.size.height/2})
  }
  pan(dx,dy) {
    this.look({x:this.center.x+dx/this.scale,y:this.center.y+dy/(sin*this.scale)})
  }
  zoom(cursor,delta) {
    const start=this.ground(cursor)
    this.fit=false
    const minFactor=this.minScale/this.normal
    const maxFactor=this.maxScale/this.normal
    this.factor=clamp(this.factor*Math.exp(-clamp(delta,-140,140)*.002),minFactor,maxFactor)
    this.resize()
    if(this.relief){
      // Anchor zoom to the selected world point, including on a steep lip.
      const q=this.project(start.x,start.y)
      this.pan(q.x-cursor.x,q.y-cursor.y)
      return
    }
    const end=this.ground(cursor)
    this.look({x:this.center.x+start.x-end.x,y:this.center.y+start.y-end.y})
  }
  ground(p) {
    const {left,top,width,height}=this.rect
    const x=this.center.x+(p.x-left-width/2)/this.scale
    const flat=this.center.y+(p.y-top-height/2)/(sin*this.scale)
    if(!this.relief)return {x,y:flat}
    const slope=sin/cos
    // Traverse from the eye to the water plane. Between a row and its
    // diagonal the bed is linear, so the first zero gives the visible face.
    const atX=clamp(x,0,this.size.width), step=16
    const cross=step-atX%step
    let z=Math.min(this.size.height,flat+210/slope)
    const end=Math.max(0,flat-36/slope)
    const gap=v=>(v-flat)*slope-this.heightAt(atX,v)
    if(gap(z)<=0)return {x:atX,y:clamp(z,0,this.size.height)}
    while(z>end){
      const row=(Math.ceil(z/step)-1)*step
      const next=Math.max(end,row+cross<z-1e-7?row+cross:row)
      const e=gap(next)
      if(e<=0){
        // At a clipped bank the water can bisect a triangle.
        let lo=next,hi=z
        for(let i=0;i<13;i++){
          const mid=(lo+hi)*.5
          if(gap(mid)>0)hi=mid
          else lo=mid
        }
        return {x:atX,y:(lo+hi)*.5}
      }
      z=next
    }
    return {x:atX,y:clamp(end,0,this.size.height)}
  }
  project(x,y,h=0) {
    if(this.relief)h+=this.heightAt(x,y)
    const {left,top,width,height}=this.rect
    return {x:left+width/2+(x-this.center.x)*this.scale,y:top+height/2+((y-this.center.y)*sin-h*cos)*this.scale}
  }
}
