import {DynamicDrawUsage,InstancedMesh,Matrix4,Vector3} from 'three'
import {cloudMaterial, releaseCloudMaterial} from '../../effects/cloud.mjs'
import {RENDER_ORDER} from '../../render-order.mjs'

const lifetime=.32,interval=.06,capacity=2*Math.ceil(lifetime/interval)

// Short, cool puffs at the two jet impact points. Store detached dust in
// battlefield space so the trail doesn't pivot with the pack during a turn.
export class JetDust {
  particles=Array.from({length:capacity},()=>({
    position:new Vector3(),velocity:new Vector3(),born:-Infinity
  }))
  states=new Float32Array(2*capacity)
  inverse=new Matrix4()
  transform=new Matrix4()
  flow=new Vector3()
  next=0
  cursor=0
  spray=0
  constructor(volume,parent){
    const material=cloudMaterial(volume,0x998e7f,this.states,'char')
    const mesh=this.mesh=new InstancedMesh(volume.box,material,capacity)
    mesh.name='Reaper ground wash'
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.renderOrder=RENDER_ORDER.VFX_SMOKE
    mesh.raycast=()=>{}
    mesh.visible=false
    parent.add(mesh)
  }
  reset(){
    for(const puff of this.particles)puff.born=-Infinity
    this.mesh.visible=false
    this.cursor=this.next=this.spray=0
    this.last=undefined
  }
  update(time,windAt,pads,force){
    if(time<this.last||time-this.last>.35)this.reset()
    const mesh=this.mesh,parent=mesh.parent
    if(!force&&!mesh.visible)return
    parent.updateWorldMatrix(true,false)
    const world=parent.matrixWorld
    this.inverse.copy(world).invert()
    const dt=Math.max(0,time-(this.last??time))
    this.last=time
    const wind=windAt?.(world.elements[12],world.elements[14])
    if(wind?.gust>0)this.flow.set(wind.x,0,wind.z).multiplyScalar(54*wind.gust/(1+.41*wind.gust))
    else this.flow.set(0,0,0)
    if(force>0&&time>=this.next){
      // Both boots lift at once. Fan dust out from the two impact points;
      // forward motion alone leaves the detached puffs behind the suit.
      const angle=1.22*Math.sin(this.spray++*2.4)
      for(const pad of pads){
        const pressure=force*pad.pressure
        if(pressure<.06)continue
        const p=this.particles[this.cursor%capacity]
        p.position.copy(pad.contact).applyMatrix4(world)
        p.velocity.set(pad.sign*Math.cos(angle),0,Math.sin(angle))
          .transformDirection(world).multiplyScalar(24+18*pressure)
        p.born=time
        p.size=.92+.34*pressure
        p.seed=-.1-(++this.cursor*.618034)%1
      }
      this.next=time+interval
    }
    let count=0
    for(const p of this.particles){
      const age=(time-p.born)/lifetime
      if(age>=1)continue
      const step=Math.min(dt,time-p.born),follow=1-Math.exp(-step*8)
      p.position.addScaledVector(p.velocity,follow/8).addScaledVector(this.flow,step-follow/8)
      p.velocity.lerp(this.flow,follow)
      p.position.y+=step*4.5
      const span=(10+12*age)*p.size
      this.transform.makeScale(span,span*.21,span).setPosition(p.position)
      mesh.setMatrixAt(count,this.transform.premultiply(this.inverse))
      this.states[2*count]=age
      this.states[2*count+1]=p.seed
      count++
    }
    mesh.visible=count>0
    mesh.count=count
    if(count){
      mesh.frustumCulled=false
      mesh.instanceMatrix.needsUpdate=true
    }
  }
  dispose(){
    this.mesh.removeFromParent()
    releaseCloudMaterial(this.mesh.material)
    this.mesh.dispose()
  }
}
