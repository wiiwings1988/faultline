import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, MathUtils,
  MeshDepthMaterial, MeshStandardMaterial, Object3D, RGBADepthPacking
} from 'three'
import {humanParts} from './human.mjs'
import {chitinParts} from './chitin.mjs'

const recipes={rupture:humanParts,shatter:chitinParts}
const limit=96, gravity=304, tau=Math.PI*2

// Like intact remains, fragments dissolve at full size. The same local-space
// pattern cuts out their shadows, and separate deaths can fade independently.
function coverage(shader) {
  shader.vertexShader='attribute float partCoverage; varying float vCoverage;\n'+
    shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCoverage=partCoverage;')
  shader.fragmentShader='varying float vCoverage;\n'+
    shader.fragmentShader.replace('#include <alphahash_fragment>',
      'diffuseColor.a*=vCoverage;\n#include <alphahash_fragment>')
}

// One fixed ring per silhouette. No individual actor, timer or physics body
// survives a loss. Sample ballistic flight, a short rebound and skid directly
// from the match clock so a skipped frame cannot miss a collision.
class PartBatch {
  pose=new Object3D()
  pieces=[]
  cursor=0
  constructor(scene,{name,geometry,hard},surface,depth) {
    this.hard=hard
    this.floor=-geometry.boundingBox.min.y
    this.halfLength=geometry.boundingBox.max.x
    this.fade=new InstancedBufferAttribute(new Float32Array(limit),1).setUsage(DynamicDrawUsage)
    geometry.setAttribute('partCoverage',this.fade)
    const mesh=this.mesh=new InstancedMesh(geometry,surface,limit)
    mesh.name=name
    mesh.customDepthMaterial=depth
    mesh.castShadow=mesh.receiveShadow=true
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    this.reset()
    scene.add(mesh)
  }
  throwPart(point,scale,height,time,angle,next,ground,spread=0,delay=0,sizeMul=1) {
    const p=this.pieces[this.cursor++%limit]??={}
    p.born=time+delay
    p.ground=ground
    p.size=scale*sizeMul*(.84+.38*next())
    p.floor=this.floor*p.size+.17
    p.dx=Math.cos(angle)
    p.dz=Math.sin(angle)
    const radial=scale*4.5+spread*(.25+.75*next())
    p.x=point.x+p.dx*radial
    p.z=point.y+p.dz*radial
    p.rise=Math.max(2,height*(.32+.52*next())-p.floor)
    p.vy=(42+next()*78)*Math.min(1.45,Math.sqrt(scale))
    p.speed=(this.hard?86:56)*(.78+next()*.78)*Math.min(1.5, .68+.42*scale)
    const impact=Math.sqrt(p.vy*p.vy+2*gravity*p.rise)
    p.hit=(p.vy+impact)/gravity
    p.hop=2*impact*(this.hard ? .26+.14*next() : .07+.04*next())/gravity
    p.hop2=this.hard ? p.hop*(.42+.16*next()) : 0
    p.skid=this.hard ? .24+.16*next() : .09
    p.end=p.hit+p.hop+p.hop2+p.skid+3.4+next()*1.1
    p.yaw=tau*next()
    p.twist=(next()-.5)*9.5
    p.spin=(next()<.5?-1:1)*(this.hard?14+10*next():7+6*next())
  }
  draw(time,surfaceHeightAt) {
    const {mesh,pose}=this
    let count=0
    for(const p of this.pieces) {
      const age=time-p.born
      if(age<0 || age>=p.end) continue
      const t=Math.min(age,p.hit)
      const hop=MathUtils.clamp(age-p.hit,0,p.hop)
      const hop2=MathUtils.clamp(age-p.hit-p.hop,0,p.hop2)
      const slide=MathUtils.clamp(age-p.hit-p.hop-p.hop2,0,p.skid)
      // Ground friction brings the last slide to rest with zero velocity.
      const drift=hop+.55*hop2+slide*(1-.5*slide/p.skid)
      const distance=p.speed*(t*(1-.14*t/p.hit)+(this.hard ? .44 : .18)*drift)
      const arc=age<p.hit
        ? p.rise+t*(p.vy-.5*gravity*t)
        : age<p.hit+p.hop
          ? .5*gravity*hop*(p.hop-hop)
          : .5*gravity*hop2*(p.hop2-hop2)
      const roll=p.spin*(t-p.hit+.14*(hop-p.hop)+.06*(hop2-p.hop2))
      const yaw=p.yaw+p.twist*(t+.42*drift)
      // All moulds rest flat along local X. Bound the tipped end against
      // the floor during contact, then settle exactly onto the lowest face.
      const support=p.size*(this.floor*Math.abs(Math.cos(roll))+this.halfLength*Math.abs(Math.sin(roll)))
      pose.position.set(p.x+p.dx*distance,Math.max(support,p.floor+arc),p.z+p.dz*distance)
      pose.position.y+=t>p.hit*.6
        ? MathUtils.lerp(p.ground,surfaceHeightAt(pose.position.x,pose.position.z),MathUtils.smoothstep(t,p.hit*.6,p.hit))
        : p.ground
      pose.rotation.set(0,yaw,roll,'YXZ')
      pose.scale.setScalar(p.size)
      pose.updateMatrix()
      mesh.setMatrixAt(count,pose.matrix)
      this.fade.setX(count++,1-MathUtils.smoothstep(age,p.end-.72,p.end))
    }
    mesh.count=count
    mesh.visible=count>0
    if(count) mesh.instanceMatrix.needsUpdate=this.fade.needsUpdate=true
    else if(this.pieces.length && this.pieces.every(p=>time>=p.born+p.end)) this.reset()
  }
  reset() {
    this.pieces.length=this.cursor=this.mesh.count=0
    this.mesh.visible=false
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.dispose()
  }
}

export class Fragments {
  batches=new Map()
  constructor(scene) {
    this.scene=scene
    this.surface=new MeshStandardMaterial({vertexColors:true,roughness:.63,alphaHash:true})
    this.depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking,alphaHash:true})
    this.surface.onBeforeCompile=this.depth.onBeforeCompile=coverage
  }
  ensureBatches() {
    for (const style of Object.keys(recipes)) {
      if (!this.batches.has(style)) {
        this.batches.set(style, recipes[style]().map(part => new PartBatch(this.scene, part, this.surface, this.depth)))
      }
    }
  }
  emit(style,point,scale,height,time,next,ground=0,rounds=1,spread=0,waveInterval=0) {
    if(!Object.hasOwn(recipes,style)) return
    let parts=this.batches.get(style)
    if(!parts) {
      parts=recipes[style]().map(part=>new PartBatch(this.scene,part,this.surface,this.depth))
      this.batches.set(style,parts)
    }
    const waves=Math.max(1,rounds|0)
    for(let w=0;w<waves;w++) {
      const phase=next()*tau, step=(next()<.5?-1:1)*tau/parts.length
      const delay=w*waveInterval+next()*.025
      const sizeMul=w===0 ? 1 : Math.max(.65, .92-w*.08)
      for(let i=0;i<parts.length;i++) {
        parts[i].throwPart(point,scale,height,time,phase+(i+.52*next())*step,next,ground,spread,delay,sizeMul)
      }
    }
  }
  draw(time,surfaceHeightAt) {
    for(const parts of this.batches.values()) for(const batch of parts) batch.draw(time,surfaceHeightAt)
  }
  reset() {
    for(const parts of this.batches.values()) for(const batch of parts) batch.reset()
  }
  dispose() {
    for(const parts of this.batches.values()) for(const batch of parts) batch.dispose()
    this.batches.clear()
    this.surface.dispose()
    this.depth.dispose()
  }
}
