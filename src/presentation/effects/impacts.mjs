import {
  Color, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, MathUtils,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry, Vector3
} from 'three'
import {Fragments} from './fragments/index.mjs'
import {safeCompile} from '../stage/renderer.mjs'

const up=new Vector3(0,1,0)
const styles={
  wood:    {count: 6,colour:0xd5a661,end:0x674026},
  bone:    {count: 5,colour:0xe8dfc0,end:0x918774},
  stone:   {count: 6,colour:0xb9b4a3,end:0x535557},
  spirit:  {count: 6,colour:0xcaeaff,end:0x7a91ee,light:true},
  electric:{count: 8,colour:0xf1ffff,end:0x477bf4,light:true},
  shield:  {count: 8,colour:0xccffff,end:0x228aff,light:true},
  sparks:  {count:10,colour:0xfff9d0,end:0xff4a08},
  singe:   {count: 6,colour:0xffbd33,end:0xca3309},
  blood:   {count: 8,colour:0xc31317,end:0x59080a},
  ichor:   {count: 8,colour:0xb3c52e,end:0x48510f},
  rupture: {count:30,colour:0xa61115,end:0x4a0509},
  shatter: {count:28,colour:0xabb829,end:0x424917}
}

// Sparks, droplets and identifiable body parts have independent lifetimes.
// All time and distance values are match seconds and battlefield units.
class Batch {
  cursor=0
  particles=[]
  pose=new Object3D()
  direction=new Vector3()
  tint=new Color()

  constructor(scene,hot,limit) {
    this.hot=hot
    this.limit=limit
    const geometry=hot ? new OctahedronGeometry(1) : new IcosahedronGeometry(1)
    const material=hot ? new MeshBasicMaterial({toneMapped:false}) :
      new MeshStandardMaterial({roughness:.55,flatShading:true})
    const mesh=this.mesh=new InstancedMesh(geometry,material,limit)
    mesh.name=hot ? 'ImpactSparks' : 'ImpactFragments'
    mesh.setColorAt(0,this.tint)
    mesh.instanceColor.setUsage(DynamicDrawUsage)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    this.reset()
    scene.add(mesh)
  }

  emit(style,point,radius,height,scale,time,next,ground) {
    const spec=styles[style]
    const burst=style==='rupture'||style==='shatter', ember=style==='singe'
    // No hidden attacker coordinates. Use a point on the visible shell.
    const yaw=point.hitAngle == null ? (next()-.5)*2.55 : Math.PI/2-point.hitAngle
    const reach=burst ? 0 : .81*radius
    const x=point.x+Math.sin(yaw)*reach, z=point.y+Math.cos(yaw)*reach
    for(let i=0;i<spec.count;i++) {
      const p=this.particles[this.cursor++%this.limit]??={start:new Color(),end:new Color()}
      const phi=burst ? i*2.4+next() : yaw+(next()-.5)*(this.hot ? 4 : 1.7)
      const velocity=(.42+.68*next())*scale*(ember ? 26 : this.hot ? 134 : burst ? 86 : 59)
      p.x=x
      p.z=z
      p.ground=ground
      p.y=height*(.53+.27*next())
      p.vx=Math.sin(phi)*velocity
      p.vz=Math.cos(phi)*velocity
      p.vy=(ember ? 34+29*next() : -12+next()*(burst ? 104 : 72))*scale
      p.g=ember ? 32 : 275
      p.size=scale*(.58+next())*(this.hot ? .94 : burst ? 2.2 : 1.45)
      p.start.setHex(spec.colour)
      p.end.setHex(spec.end)
      p.born=time+next()*.027
      p.land=(p.vy+Math.sqrt(p.vy*p.vy+2*p.g*p.y))/p.g
      p.life=this.hot ? Math.min(p.land,ember ? .29+.26*next() : .12+.15*next()) :
        p.land+(burst ? 1.4 : .53)+.42*next()
    }
  }

  draw(time,surfaceHeightAt) {
    const {mesh,pose:o,direction:d}=this
    let count=0
    for(const p of this.particles) {
      const age=time-p.born
      if(age<0 || age>=p.life) continue
      const t=Math.min(age,p.land), y=p.y+t*(p.vy-.5*p.g*t)
      const size=p.size*(1-MathUtils.smoothstep(age,this.hot ? .025 : p.life-.34,p.life))
      o.position.set(p.x+p.vx*t,y,p.z+p.vz*t)
      if(age>=p.land) {
        o.scale.set(size*1.43,size*.11,size*1.97)
        o.position.y=.18+o.scale.y
        o.rotation.set(0,Math.atan2(p.vx,p.vz),0)
      } else {
        d.set(p.vx,p.vy-p.g*t,p.vz)
        const trail=Math.min(7,d.length()*(this.hot ? .041 : .018))
        o.scale.set(size,size+trail*Math.min(1,size),size)
        o.quaternion.setFromUnitVectors(up,d.normalize())
      }
      // Launch in the subject's frame, then settle on the local ground at
      // the landing site. Relative flight time must not depend on altitude.
      o.position.y+=!this.hot && t>p.land*.6
        ? MathUtils.lerp(p.ground,surfaceHeightAt(o.position.x,o.position.z),MathUtils.smoothstep(t,p.land*.6,p.land))
        : p.ground
      o.updateMatrix()
      mesh.setMatrixAt(count,o.matrix)
      mesh.setColorAt(count++,this.tint.lerpColors(p.start,p.end,Math.min(1,age/(this.hot ? p.life : p.land))))
    }
    mesh.count=count
    mesh.visible=count>0
    if(count) mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
    else if(this.particles.length && this.particles.every(p=>time>=p.born+p.life)) this.reset()
  }
  reset() {
    this.particles.length=this.cursor=this.mesh.count=0
    this.mesh.visible=false
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}

export class Impacts {
  #prewarmed=false
  constructor(scene,surfaceHeightAt=()=>0) {
    this.surfaceHeightAt=surfaceHeightAt
    this.hot=new Batch(scene,true,512)
    this.droplets=new Batch(scene,false,640)
    this.parts=new Fragments(scene)
  }
  prewarm(renderer,camera,scene,fieldTarget=null) {
    if(this.#prewarmed||!renderer||!camera||!scene) return
    this.#prewarmed=true
    this.parts.ensureBatches()
    const holder=new Object3D()
    const proxies=[]
    const addProxy=(geo,mat,depthMat=null)=>{
      const inst=new InstancedMesh(geo,depthMat?[mat,depthMat]:mat,1)
      inst.frustumCulled=false
      inst.setColorAt(0,new Color(0xffffff))
      holder.add(inst)
      proxies.push(inst)
    }
    addProxy(this.hot.mesh.geometry,this.hot.mesh.material)
    addProxy(this.droplets.mesh.geometry,this.droplets.mesh.material)
    const firstBatch=this.parts.batches.values().next().value?.[0]
    if(firstBatch) addProxy(firstBatch.mesh.geometry,this.parts.surface,this.parts.depth)
    const done=()=>{
      holder.clear()
      for(const p of proxies) p.dispose()
    }
    safeCompile(renderer, holder, camera, scene, fieldTarget).then(done, done)
  }
  emit(style,point,radius,height,seed,time,ground=0) {
    if(!Object.hasOwn(styles,style)) return
    const scale=MathUtils.clamp(radius/20,.78,1.5)
    let state=(Math.imul(seed,2654435761)^Math.round(time*1000))>>>0
    const next=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
    const batch=style==='sparks'||style==='singe'||styles[style].light ? this.hot : this.droplets
    batch.emit(style,point,radius,height,scale,time,next,ground)
    if(style==='rupture'||style==='shatter') this.parts.emit(style,point,scale,height,time,next,ground)
  }
  draw(time) {
    this.hot.draw(time)
    this.droplets.draw(time,this.surfaceHeightAt)
    this.parts.draw(time,this.surfaceHeightAt)
  }
  reset() {this.hot.reset();this.droplets.reset();this.parts.reset()}
  dispose() {this.hot.dispose();this.droplets.dispose();this.parts.dispose()}
}
