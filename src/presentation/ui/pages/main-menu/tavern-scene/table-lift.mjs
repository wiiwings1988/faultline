import * as T from 'three'
import {festival} from './venue.mjs'
import {glassRadius} from './atlas.mjs'
import {scaleX as tableScale} from './mini-battle.mjs'

const {lerp,smoothstep,smootherstep}=T.MathUtils
const {sin,cos,hypot,min,max}=Math
const startPitch=.70, deck=.975
// The old spiral travelled 233° before fading. Spend 30% of that arc
// equally on the clockwise pull and a slower return to the glass.
const bankAngle=T.MathUtils.degToRad(35)
export const liftDuration=2.4

/**
 * Keep the battle in the eye of the spiral. Match the two live views on
 * the glass before pulling away from the table to reveal the room.
 * @param {any} atlas
 * @param {HTMLElement} field
 * @param {(scale:number,pitch:number,center:number)=>boolean} draw
 */
export function createTableLift(atlas,field,draw){
  const camera=new T.OrthographicCamera(-1,1,1,-1,.5,98)
  const aim=new T.Vector3(),endAim=new T.Vector3(),center=new T.Vector3()
  const rift=new T.Vector4()
  const style=field.style
  let elapsed=0,covered=false
  let lastField=-1,fieldReady=true,lens=1
  function frame(dt,width,height,hall){
    elapsed=min(liftDuration,elapsed+dt)
    const u=elapsed/liftDuration
    const aspect=width/height
    // Hold on the whole table through the sound's impact at .68.
    const land=smootherstep(u,.09,.46)
    const rise=smootherstep(u,.68,1)
    const pan=smootherstep(u,.73,1)
    const lastHeight=hall.top-hall.bottom
    const firstHeight=min(lastHeight,max(8.0,7.4/aspect))
    const span=firstHeight*(lastHeight/firstHeight)**rise
    const widthAtEye=span*aspect
    hall.getWorldDirection(endAim).negate()
    const pitch=lerp(lerp(1.49,.81,land),Math.asin(endAim.y),rise)
    const yaw=lerp(.13,Math.atan2(endAim.x,endAim.z),rise)
    const offset=-(hall.left+hall.right)*.5/(hall.right-hall.left)*pan
    endAim.multiplyScalar(-hall.userData.focusDistance).add(hall.position)
    aim.set(festival.x,deck,festival.z).lerp(endAim,pan)
    const distance=lerp(9,hall.position.y-endAim.y,rise)/sin(pitch)
    camera.userData.focusDistance=distance
    camera.position.set(aim.x+distance*sin(yaw)*cos(pitch),aim.y+distance*sin(pitch),aim.z+distance*cos(yaw)*cos(pitch))
    camera.left=-widthAtEye*(.5+offset)
    camera.right=widthAtEye*(.5-offset)
    camera.top=span*.5
    camera.bottom=-span*.5
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    // The CSS ellipse and the spiral share the projected brass ring.
    // Never contract past the glass or obscure the centre with a flash.
    const tilt=sin(pitch)
    const corner=.5*hypot(aspect,1/tilt)
    const aperture=lerp(glassRadius/span,corner*1.035,(1-smoothstep(u,0,.44))**1.65)
    center.set(festival.x,deck,festival.z).project(camera)
    rift.set(.5+.5*center.x,.5+.5*center.y,u,aperture)
    covered=fieldReady&&aperture>=corner
    const dissolve=smoothstep(u,.45,.56)
    if(fieldReady&&dissolve<1){
      // Arrive level, with zero angular velocity, before the .45 dissolve.
      const bank=bankAngle*(smootherstep(u,.057,.215)-smootherstep(u,.215,.44))
      const cs=cos(bank),sn=sin(bank)
      const cover=cs+sn*max(aspect*tilt,1/(aspect*tilt))
      const diameter=2*aperture/min(aspect,1/tilt)
      const fit=tableScale/(span*min(aspect/1080,1/495))
      const zoom=lerp(1,fit,smoothstep(u,.01,.405))
      // Keep the bank at display rate. Even on a missed refresh, leave a
      // frame for the room between field draws while the images overlap.
      const age=elapsed-lastField
      if(u<.23||age>=.040||(age>=1/30-.001 && age>dt+.001)){
        lens=zoom/min(cover,diameter*1.06)
        fieldReady=draw(lens,lerp(startPitch,1.12,land),smoothstep(u,.03,.29))
        lastField=elapsed
      }
      const k=max(min(cover,diameter*1.005),zoom/lens)
      const edges=aperture*100/(k*aspect)+'% '+aperture*100*tilt/k+'%'
      const x=center.x*width*.5,y=-center.y*height*.5
      style.transform='matrix('+[k*cs,k*tilt*sn,-k*sn/tilt,k*cs,x,y].join(',')+')'
      style.clipPath='ellipse('+edges+' at center)'
      style.setProperty('--lens',edges)
      style.setProperty('--rim',String(.64*smoothstep(u,.04,.19)*(1-land)))
      style.setProperty('--seam',String(1-smoothstep(u,.13,.32)))
      style.opacity=String(1-dissolve)
    }else{
      style.visibility='hidden'
    }
    atlas.setProjection(smootherstep(u,.28,.48))
    return u===1?hall:camera
  }
  return {
    frame,rift,
    get drewField(){return lastField===elapsed},
    get progress(){return elapsed/liftDuration},
    get finished(){return elapsed>=liftDuration},
    get covered(){return covered},
    dispose(){
      for(const property of ['transform','clip-path','--lens','--rim','--seam','opacity','visibility']){
        style.removeProperty(property)
      }
      atlas.setProjection(1)
    }
  }
}
