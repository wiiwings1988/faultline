import {CylinderGeometry,Mesh,MeshBasicMaterial,Vector3} from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

const from=new Vector3(),to=new Vector3(),axis=new Vector3(),y=new Vector3(0,1,0)

// World-space, depth-tested beam. Only the public, currently visible target
// may supply an endpoint. No tracking through fog or out of a transport.
export class Designator {
  constructor(parent){
    // All 04A designators share the restrained beam. Additive dots used
    // to stack on the target and obscure the first patches of erosion.
    const shaft=this.shaft=new Mesh(new CylinderGeometry(.32,.23,1,5),
      new MeshBasicMaterial({color:0xff3222,transparent:true,opacity:.28,depthWrite:false,toneMapped:false}))
    shaft.name='04A.Designator'
    shaft.renderOrder=RENDER_ORDER.VFX_PROJECTILE
    shaft.raycast=()=>{}
    shaft.visible=false
    parent.add(shaft)
  }
  update(rack,target){
    const {shaft}=this
    shaft.visible=!!target&&rack.opening>.80
    if(!shaft.visible)return
    shaft.parent.worldToLocal(rack.laserPoint(from))
    shaft.parent.worldToLocal(to.copy(target))
    axis.subVectors(to,from)
    shaft.scale.y=axis.length()
    shaft.quaternion.setFromUnitVectors(y,axis.normalize())
    shaft.position.lerpVectors(from,to,.5)
    shaft.material.opacity=Math.min(.28,(rack.opening-.8)*5)
  }
  dispose(){
    this.shaft.removeFromParent()
    this.shaft.material.dispose()
    this.shaft.geometry.dispose()
  }
}
