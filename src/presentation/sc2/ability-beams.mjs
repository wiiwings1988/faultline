// PLACEHOLDER_SC2. RIB_ layer textures use the same atlas as PAR_ emitters.
// A camera-facing strip follows the actual visible endpoints of a channel.
import * as T from 'three'
import {RENDER_ORDER} from '../render-order.mjs'

const view=new T.Vector3(),axis=new T.Vector3(),side=new T.Vector3(),tint=new T.Color()
const count=384
function strip(scene,map,additive){
  const geometry=new T.BufferGeometry()
  const indices=[]
  for(let i=0;i<count*4;i+=4)indices.push(i,i+1,i+2,i+2,i+3,i)
  geometry.setIndex(indices)
  const attrs=[]
  for(const [key,n] of [['position',3],['color',4],['uv',2]]){
    const a=new T.BufferAttribute(new Float32Array(count*4*n),n).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(key,a)
    attrs.push(a)
  }
  const [pos,color,uv]=attrs
  const mat=new T.MeshBasicMaterial({
    transparent:true,vertexColors:true,depthWrite:false,map,toneMapped:false,side:T.DoubleSide,
    blending:additive?T.AdditiveBlending:T.NormalBlending,
  })
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geometry,mat)
  mesh.name='sc2.ability.ribbons'
  mesh.renderOrder=RENDER_ORDER.VFX_PROJECTILE
  mesh.frustumCulled=mesh.visible=false
  mesh.raycast=()=>{}
  scene.add(mesh)
  let i=0
  return {mesh,draw(a,b,width,hex,opacity,rect,size){
    if(i>=4*count || !rect || opacity<.005)return
    axis.subVectors(b,a)
    if(axis.lengthSq()<.01)return
    side.crossVectors(axis,view)
    if(side.lengthSq()<.001)side.set(1,0,0)
    side.setLength(width*.5)
    tint.setHex(hex)
    for(let n=0;n<4;n++){
      const end=n===1||n===2,q=end?b:a,k=n>=2?1:-1
      pos.setXYZ(i,q.x+side.x*k,q.y+side.y*k,q.z+side.z*k)
      color.setXYZW(i,tint.r,tint.g,tint.b,opacity)
      uv.setXY(i,(rect.x+(end?rect.w-.5:.5))/size,(rect.y+(n>=2?rect.h-.5:.5))/size)
      i++
    }
  },flush(){
    mesh.visible=i>0
    if(!i)return
    geometry.setDrawRange(0,i*1.5)
    for(const a of attrs){
      a.clearUpdateRanges()
      a.addUpdateRange(0,i*a.itemSize)
      a.needsUpdate=true
    }
    i=0
  },dispose(){mesh.removeFromParent();geometry.dispose();mat.dispose()}}
}

export function abilityBeams(scene,map,data){
  const alpha=strip(scene,map,false),add=strip(scene,map,true)
  return {
    meshes:[alpha.mesh,add.mesh],
    begin(camera){
      if(camera)view.setFromMatrixColumn(camera.matrixWorld,2).normalize()
      else view.set(0,.643,.766)
    },
    draw(key,a,b,width,hex,opacity=1){
      const rect=data.atlas.rects[data.models[key]?.beam]
      const channel=key==='YoinkTentacle'?alpha:add
      channel.draw(a,b,width,hex,opacity,rect,data.atlas.size)
    },
    flush(){alpha.flush();add.flush()},
    dispose(){alpha.dispose();add.dispose()},
  }
}
