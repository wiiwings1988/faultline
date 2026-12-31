import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {Fn, cameraProjectionMatrix, modelViewMatrix, normalLocal, normalViewGeometry,
  positionLocal, vec4, float, max, length, uniform} from 'three/tsl'
import {RENDER_ORDER} from '../../render-order.mjs'

// Both passes follow the original skin. Keep them out of the body subtree:
// they must not enter the hull used by health bars, sockets or death poses.
export class HeroRim {
  constructor(scene,style,tier) {
    this.scene=scene
    this.parts=new Map()
    // B and C share the same shaders and skin proxies. Selection changes
    // only these uniforms and the material opacity.
    this.width=uniform(tier.width)
    this.falloff=uniform(tier.falloff)
    this.sheenLevel=uniform(tier.sheen)
    const shared={transparent:true,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,
      toneMapped:false,fog:false}
    // Hair, straps and the glaives contain overlapping facets. Blend the
    // outer edge normally and recess it slightly behind the original skin.
    this.edge=new MeshBasicNodeMaterial({...shared,side:T.BackSide,blending:T.NormalBlending,
      color:style.light,opacity:tier.edge})
    this.edge.vertexNode=Fn(()=>{
      const v=modelViewMatrix.mul(vec4(positionLocal,1))
      const n=modelViewMatrix.mul(vec4(normalLocal,0)).xyz.normalize()
      const shift=n.xy.mul(this.width).div(max(length(n.xy),.45))
      return cameraProjectionMatrix.mul(vec4(v.xy.add(shift),v.z.sub(3.2),1))
    })()
    this.sheen=new MeshBasicNodeMaterial({...shared,color:style.color})
    this.sheen.opacityNode=float(1).sub(normalViewGeometry.z.abs().clamp(0,1)).pow(this.falloff).mul(this.sheenLevel)
  }
  setTier(tier){
    this.width.value=tier.width
    this.edge.opacity=tier.edge
    this.sheenLevel.value=tier.sheen
    this.falloff.value=tier.falloff
  }
  copy(source,material){
    const mesh=source.isSkinnedMesh?new T.SkinnedMesh(source.geometry,material):new T.Mesh(source.geometry,material)
    mesh.name='hero.recognition.rim'
    if(source.isSkinnedMesh){
      mesh.bindMode=source.bindMode
      mesh.skeleton=source.skeleton
      mesh.bindMatrix.copy(source.bindMatrix)
    }
    mesh.matrixAutoUpdate=false
    mesh.matrixWorldAutoUpdate=false
    mesh.renderOrder=RENDER_ORDER.MODEL_TRANSPARENT
    mesh.frustumCulled=false
    this.scene.add(mesh)
    return mesh
  }
  update(root,visible){
    // A cloaked owner still sees the hero bar and ground marker. Do not
    // reconstruct the opaque silhouette from a fading or hidden mesh.
    for(const p of this.parts.values()){
      for(const proxy of p.meshes)proxy.visible=visible
      p.seen=false
    }
    if(!visible)return
    root.traverseVisible(m=>{
      if(!m.isMesh || !m.geometry?.attributes.normal || !m.material?.visible ||
         (m.material.transparent&&!m.material.alphaTest) || m.material.opacity===0 ||
         m.geometry.attributes.position.count<12 || m.isInstancedMesh)return
      let p=this.parts.get(m)
      if(p && (p.meshes[0].geometry!==m.geometry || p.meshes[0].skeleton!==m.skeleton)){
        for(const proxy of p.meshes)proxy.removeFromParent()
        p=null
      }
      if(!p){
        p={seen:true,meshes:[this.copy(m,this.edge),this.copy(m,this.sheen)]}
        this.parts.set(m,p)
      }
      p.seen=true
    })
    for(const [m,p] of this.parts){
      if(p.seen)continue
      for(const proxy of p.meshes)proxy.removeFromParent()
      this.parts.delete(m)
    }
  }
  syncPose(){
    for(const [m,p] of this.parts)for(const proxy of p.meshes){
      if(!proxy.visible)continue
      proxy.matrixWorld.copy(m.matrixWorld)
      if(m.isSkinnedMesh)proxy.bindMatrixInverse.copy(m.bindMatrixInverse)
    }
  }
  dispose(){
    for(const p of this.parts.values())for(const proxy of p.meshes)proxy.removeFromParent()
    this.parts.clear()
    // Geometry, bones and the actor's own materials belong to its factory.
    this.edge.dispose()
    this.sheen.dispose()
  }
}
