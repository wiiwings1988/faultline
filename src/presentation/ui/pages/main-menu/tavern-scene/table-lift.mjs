import * as T from 'three'
import {festival} from './venue.mjs'

const {lerp,smoothstep,smootherstep}=T.MathUtils
const {sin,cos,hypot,min,max}=Math
const startPitch=.70, radius=2.644, deck=.975, duration=3.6

/**
 * The table is a plane seen by an orthographic camera. Project its two axes
 * into CSS pixels and let the compositor carry both real battlefield layers.
 * No WebGL readback or re-upload is needed. The camera and both sets of 3D
 * actors continue moving in their own renderers.
 * @param {any} atlas
 * @param {HTMLElement} field
 * @param {(scale:number,pitch:number,center:number)=>boolean} draw
 */
export function createTableLift(atlas,field,draw){
  const camera=new T.OrthographicCamera(-1,1,1,-1,.5,98)
  const aim=new T.Vector3(),endAim=new T.Vector3(),center=new T.Vector3()
  const style=field.style
  let elapsed=0,covered=false
  let lastField=-1,fieldReady=true
  function frame(dt,width,height,hall){
    elapsed=Math.min(duration,elapsed+dt)
    const u=elapsed/duration
    const rise=smootherstep(u,0,1)
    const pan=smootherstep(u,.36,1)
    const aspect=width/height
    // At the first frame, the four viewport corners are just inside the
    // glass. This relation compensates for foreshortening and aspect ratio.
    const firstHeight=2*radius*.965/hypot(aspect,1/sin(startPitch))
    const firstWidth=firstHeight*aspect
    const lastHeight=hall.top-hall.bottom
    const span=firstHeight*(lastHeight/firstHeight)**rise
    const widthAtEye=span*aspect
    hall.getWorldDirection(endAim).negate()
    const pitch=lerp(startPitch,Math.asin(endAim.y),pan)+.205*sin(Math.PI*rise)
    const yaw=lerp(0,Math.atan2(endAim.x,endAim.z),pan)
    const offset=-(hall.left+hall.right)*.5/(hall.right-hall.left)*pan
    endAim.multiplyScalar(-hall.userData.focusDistance).add(hall.position)
    aim.set(festival.x,deck,festival.z).lerp(endAim,pan)
    const distance=lerp(5.9*sin(startPitch),hall.position.y-endAim.y,rise)/sin(pitch)
    camera.userData.focusDistance=distance
    camera.position.set(aim.x+distance*sin(yaw)*cos(pitch),aim.y+distance*sin(pitch),aim.z+distance*cos(yaw)*cos(pitch))
    camera.left=-widthAtEye*(.5+offset)
    camera.right=widthAtEye*(.5-offset)
    camera.top=span*.5
    camera.bottom=-span*.5
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    const dissolve=smoothstep(u,.47,.68)
    const lensScale=max(min(firstWidth,firstHeight/sin(pitch))/(2*radius),firstHeight/span)
    // Once the table has taken over, the remaining circle is a shrinking
    // detail. Keep its transform and the 3D table on every animation frame,
    // but avoid rendering a second full viewport for every tiny lens update.
    if(fieldReady&&dissolve<1&&(dissolve===0||elapsed-lastField>=1/30-.001)){
      fieldReady=draw(lensScale,pitch,smootherstep(u,.24,.54))
      lastField=elapsed
    }
    const visible=fieldReady&&dissolve<1
    covered=false
    if(visible){
      center.set(festival.x,deck,festival.z).project(camera)
      const k=firstHeight/(span*lensScale)
      const a=k*cos(yaw),b=k*sin(pitch)*sin(yaw),c=-k*sin(yaw)/sin(pitch)
      const x=center.x*width*.5,y=-center.y*height*.5
      const rx=radius*lensScale*(1-dissolve)/firstWidth
      const ry=radius*lensScale*sin(pitch)*(1-dissolve)/firstHeight
      const edges=rx*100+'% '+ry*100+'%'
      style.transform='matrix('+[a,b,c,a,x,y].join(',')+')'
      style.clipPath='ellipse('+edges+' at center)'
      style.setProperty('--lens',edges)
      style.setProperty('--rim',String(smoothstep(u,.09,.36)))
      covered=pan===0&&hypot(.5/rx,.5/ry)<k*.995
    }else{
      style.visibility='hidden'
    }
    atlas.setProjection(visible?smootherstep(u,.46,.67):1)
    return u===1?hall:camera
  }
  return {
    frame,
    get progress(){return elapsed/duration},
    get finished(){return elapsed>=duration},
    get covered(){return covered},
    dispose(){
      style.removeProperty('transform')
      style.removeProperty('clip-path')
      style.removeProperty('--lens')
      style.removeProperty('--rim')
      style.removeProperty('visibility')
      atlas.setProjection(1)
    }
  }
}
