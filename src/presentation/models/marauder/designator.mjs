import {AdditiveBlending,CylinderGeometry,Group,Mesh,MeshBasicMaterial,SphereGeometry,Vector3} from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

const from=new Vector3(),to=new Vector3(),axis=new Vector3(),y=new Vector3(0,1,0)
function light(g,color,opacity){
  const node=new Mesh(g,new MeshBasicMaterial({color,transparent:true,opacity,
    depthWrite:false,blending:AdditiveBlending,toneMapped:false}))
  node.renderOrder=RENDER_ORDER.VFX_PROJECTILE
  node.raycast=()=>{}
  return node
}

// World-space, depth-tested beam. Only the public, currently visible target
// may supply an endpoint. No tracking through fog or out of a transport.
export class Designator {
  root=new Group()
  shaft=light(new CylinderGeometry(.32,.23,1,5),0xff3222,.84)
  dot=light(new SphereGeometry(1.28,8,6),0xff6b35,.93)
  constructor(parent){
    this.root.name='04A.Designator'
    this.root.visible=false
    this.root.add(this.shaft,this.dot)
    parent.add(this.root)
  }
  update(rack,target,time){
    this.root.visible=!!target&&rack.opening>.80
    if(!this.root.visible)return
    this.root.worldToLocal(rack.laserPoint(from))
    this.root.worldToLocal(to.copy(target))
    axis.subVectors(to,from)
    this.shaft.scale.y=axis.length()
    this.shaft.quaternion.setFromUnitVectors(y,axis.normalize())
    this.shaft.position.lerpVectors(from,to,.5)
    this.dot.position.copy(to)
    this.dot.scale.setScalar(1+.13*Math.sin(20*time))
    this.shaft.material.opacity=Math.min(.84,(rack.opening-.8)*5)
  }
  dispose(){
    this.root.removeFromParent()
    for(const n of [this.shaft,this.dot]){n.material.dispose();n.geometry.dispose()}
  }
}
