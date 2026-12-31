import * as T from 'three'
import {stampedeLane} from '../../domain/shared.ts'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

// Secondary limits and paths share one reusable draw. The native cursor
// textures continue to mark the primary selection and casting distance.
const STEPS=96
export function castDetails() {
  const geometry=new T.BufferGeometry()
  // Maximum of three secondary circles, seven 24-step arrows or one capsule.
  const position=new T.BufferAttribute(new Float32Array(3*STEPS*6*3),3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.setDrawRange(0,0)
  const material=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    color:0xffe4a1,transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,fog:false,
  }),6.9)
  material.forceSinglePass=true
  const mesh=new T.Mesh(geometry,material)
  mesh.renderOrder=9
  mesh.visible=false
  mesh.frustumCulled=false
  mesh.raycast=()=>{}
  let index=0,sample
  function vertex(x,y) {
    position.setXYZ(index++,x,(sample?.(x,y) ?? 0)+1.3,y)
  }
  function segment(ax,ay,bx,by,half=1.15) {
    const length=Math.hypot(bx-ax,by-ay)
    if (length<.001) return
    const x=(ay-by)*half/length,y=(bx-ax)*half/length
    vertex(ax+x,ay+y);vertex(ax-x,ay-y);vertex(bx+x,by+y)
    vertex(bx+x,by+y);vertex(ax-x,ay-y);vertex(bx-x,by-y)
  }
  function arc(center,r,start=0,count=STEPS) {
    let x=center.x+r*Math.cos(start),y=center.y+r*Math.sin(start)
    for (let i=1;i<=count;i++) {
      const t=start+2*Math.PI*i/STEPS
      const nx=center.x+r*Math.cos(t),ny=center.y+r*Math.sin(t)
      segment(x,y,nx,ny)
      x=nx;y=ny
    }
  }
  function line(x,y,dx,dy,length,arrow=false) {
    const n=24
    for (let i=0;i<n;i++) {
      const d=length*i/n,s=length*(i+1)/n
      segment(x+dx*d,y+dy*d,x+dx*s,y+dy*s)
    }
    if (arrow) {
      const endX=x+dx*length,endY=y+dy*length
      for (const sign of [-1,1]) segment(endX,endY,endX-dx*16+dy*sign*9,endY-dy*16-dx*sign*9,1.6)
    }
  }
  function draw(plan,heightAt,nativeDirection=false) {
    index=0
    sample=heightAt
    if (plan.rings) for (const {center,radius} of plan.rings) arc(center,radius)
    if (plan.bandOrigin && nativeDirection) {
      // The SCX strip supplies the longitudinal edges and direction. Pin
      // only its two flat end caps to the exact collision coordinates.
      const {x,y}=plan.bandOrigin
      const {dx,dy,near,far,reach}=plan.wave
      line(x+dy*near,y-dx*near,-dy,dx,2*near)
      line(x+dx*reach+dy*far,y+dy*reach-dx*far,-dy,dx,2*far)
    }
    if (plan.lanes) {
      const {center,radius,dx,dy}=plan.lanes
      for (let i=0;i<7;i++) {
        const {side,half}=stampedeLane(radius,i)
        line(center.x-side*dy-half*dx,center.y+side*dx-half*dy,dx,dy,half*2,true)
      }
    }
    if (plan.flight) {
      const {start,to,radius}=plan.flight
      const angle=Math.atan2(to.y-start.y,to.x-start.x)
      const dx=Math.cos(angle),dy=Math.sin(angle)
      const length=Math.hypot(to.x-start.x,to.y-start.y)
      arc(start,radius,angle+Math.PI/2,STEPS/2)
      arc(to,radius,angle-Math.PI/2,STEPS/2)
      for (const side of [-radius,radius]) line(start.x-side*dy,start.y+side*dx,dx,dy,length)
      if (!nativeDirection) line(start.x,start.y,dx,dy,length,true)
    }
    mesh.visible=index>0
    if (!index) return
    geometry.setDrawRange(0,index)
    position.needsUpdate=true
    material.opacity=plan.approach ? .44 : .82
  }
  return {mesh,draw,dispose(){
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
  }}
}
