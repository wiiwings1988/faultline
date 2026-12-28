import * as T from 'three'

const {lerp,smoothstep,degToRad,radToDeg}=T.MathUtils
const approach=2.8, opening=1, crossing=1.8, crane=1.5
const stop=17.05, threshold=12.85, landing=8.5
const near=.065, far=235

// The walk and the door use one clock. Asset loading may hold us at the
// landing, but never contributes elapsed time to the door or crane move.
export function createEntryCamera({reducedMotion=false}={}) {
  const lens=new T.PerspectiveCamera(39,1,near,far)
  const target=new T.Vector3(), hallTarget=new T.Vector3()
  const offset=new T.Matrix4()
  let walk=0, passage=0
  const total=opening+crossing+crane

  function advance(dt,ready) {
    if(reducedMotion) {
      if(ready)passage=total
      return
    }
    const step=Math.min(approach-walk,dt)
    walk+=step
    if(ready)passage=Math.min(total,passage+dt-step)
  }

  // Preserve both columns in narrower windows; limit distortion on very
  // narrow viewports. The entrance close-up frames the 4.6 m tall doors.
  function verticalFov(degrees,minWidth,distance) {
    return Math.min(101,Math.max(degrees,radToDeg(2*Math.atan(minWidth/(2*distance*lens.aspect)))))
  }

  function frame(width,height,hall) {
    lens.aspect=width/height
    const u=smoothstep(walk,0,approach)
    const open=smoothstep(passage,0,opening)
    const pass=smoothstep(passage,opening,opening+crossing)
    const lift=smoothstep(passage,opening+crossing,total)
    const z=lerp(lerp(30,stop,u),landing,pass)
    // Ease the observer toward eye level, then follow the five physical
    // stair treads. A small lateral weight shift dies out on the top landing.
    const steps=smoothstep(20.57-z,0,3.17)
    const stride=steps*Math.PI*5
    const sway=Math.sin(steps*Math.PI)
    const eye=3.05-1.72*smoothstep(30-z,0,9.43)+.8*steps+.022*sway*Math.sin(2*stride)
    // Once through the doorway, clear the visitor at z=6.94 and let the
    // tabletop fill the frame before the overhead cut-away is revealed.
    lens.position.set(.033*sway*Math.sin(stride),lerp(eye,3.52,pass),z)
    const aim=lerp(3.51,2.27,u)
    target.set(0,lerp(aim,1.5,pass),lerp(threshold,1.5,pass))
    // Interpolate the height of the gate in the view, so that even the first
    // step brings the viewer closer instead of being cancelled by a zoom out.
    const distanceToDoor = Math.max(stop,z)-threshold
    const heightAtDoor = lerp(13.06,5.8,u)
    const fov = radToDeg(2*Math.atan(heightAtDoor/(2*distanceToDoor)))
    const street=verticalFov(fov-4*open,lerp(20.8,5.35,u),distanceToDoor)
    const angle=lerp(street,verticalFov(45,7.2,landing-1.5),smoothstep(pass,.24,.86))
    lens.near=near
    lens.far=far
    lens.fov=angle
    if(lift>0) {
      // The original camera looks at a pivot 41 world units down its axis.
      // Read the final pose and asymmetric framing from that live camera,
      // including the left menu clearance and any intervening resize.
      hall.getWorldDirection(hallTarget).multiplyScalar(41).add(hall.position)
      const initialHeight=2*lens.position.distanceTo(target)*Math.tan(degToRad(angle)*.5)
      target.lerp(hallTarget,lift)
      const y=lens.position.y
      lens.position.lerp(hall.position,lift)
      lens.position.y+=.24*(hall.position.y-y)*lift*(1-lift)
      const distance=lens.position.distanceTo(target)
      const span=initialHeight*(2/(hall.projectionMatrix.elements[5]*initialHeight))**lift
      // Smoothly remove perspective convergence without moving the actual
      // camera outside the scene. Moving the optical centre behind the eye
      // and narrowing the lens by the same ratio keeps the focal plane fixed.
      // Shift both clips too: the film pass needs the real projected depth.
      const retreat=Math.min(32768,distance*lift/(1-lift))
      lens.near+=retreat
      lens.far+=retreat
      lens.fov=radToDeg(2*Math.atan(span/(2*(distance+retreat))))
      lens.updateProjectionMatrix()
      lens.projectionMatrix.elements[8]=-hall.projectionMatrix.elements[12]*lift
      lens.projectionMatrix.multiply(offset.makeTranslation(0,0,-retreat))
      lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert()
    } else lens.updateProjectionMatrix()
    lens.lookAt(target)
    lens.updateMatrixWorld()
    return lens
  }

  return {
    advance, frame,
    get door(){return smoothstep(passage,0,opening)},
    // Clear the fully swung leaves before the return crane crosses their plane.
    get inside(){return lerp(stop,landing,smoothstep(passage,opening,opening+crossing))<8.85},
    get finished(){return passage>=total}
  }
}
