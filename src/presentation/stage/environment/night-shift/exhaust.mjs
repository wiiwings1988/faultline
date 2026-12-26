import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, attribute, clamp, dot, normalWorldGeometry, positionWorld, smoothstep, vec2, vec3, vec4,
} from 'three/tsl'
const eye=new T.Vector3(0,Math.sin(.7),Math.cos(.7))
// Exhaust outlet, relief valve under the loading arm and two low steam leaks.
// Ejection axes, radii and advection are measured in the model's own frame.
const yardVents=[
  [-77.3,58.2,19.4, 0,7.7,0, 2.3,4.1,.135,0xa7b2ab],
  [4.2,16.7,-70.45, .3,-4.4,.4, 1.05,2.1,.18,0xacc8bd],
  [-63.6,5.8,-59, 6.8,1.7,-.6, .81,2.4,.17,0xe1b58b],
  [-63,6.98,-15.47, 1.52,-5.34,-3.03,.55,1.9,.19,0xe2c19e],
  [76,-4,21.8, 1.8,4,1, 1.35,3.2,.115,0x9ebec4],
]
const count=13
const matrix=new T.Matrix4()
const color=new T.Color()
export function buildExhaust(road,surface,wind,{standalone=false}={}){
  const vents=standalone?[yardVents[0],yardVents[2],yardVents[3]]:yardVents
  road.updateWorldMatrix(true,false)
  const mount=road.matrixWorld
  const inverse=mount.clone().invert().elements
  const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false})
  const noise=p=>surface.noiseMap.sample(p.div(256)).level(0).r
  // True volume-shaped meshes. Fade the tangential edge and erode the
  // interior with advected density, not a quad facing the display.
  mat.colorNode=Fn(()=>{
    const p=positionWorld
    const q=vec2(p.x.add(p.y.mul(.37)),p.z.sub(p.y.mul(.48)))
    const v=q.mul(.069).sub(surface.filmDrift.mul(.26)).add(surface.terrainTime.mul(.12))
    const density=noise(v).mul(.6).add(noise(v.mul(2.6).add(.35)).mul(.29)).add(noise(q.mul(.54)).mul(.11))
    const facing=clamp(dot(normalWorldGeometry,vec3(eye.x,eye.y,eye.z)),0,1)
    const scatter=smoothstep(.24,.84,density).mul(smoothstep(.16,.96,facing))
    return vec4(vec3(1),scatter)
  })()
  const mesh=new T.InstancedMesh(new T.SphereGeometry(1,12,9),mat,vents.length*count)
  mesh.name='night.pressure-relief'
  mesh.frustumCulled=false
  mesh.renderOrder=20
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const sources=vents.map(([x,y,z])=>new T.Vector3(x,y,z).applyMatrix4(mount))
  // Alpha varies with age. A four-component instance colour is not supported
  // by all backends, so opacity travels in a dedicated instanced attribute.
  const data=new T.InstancedBufferAttribute(new Float32Array(mesh.count),1)
  data.setUsage(T.DynamicDrawUsage)
  mesh.geometry.setAttribute('vaporWeight',data)
  mat.opacityNode=attribute('vaporWeight','float')
  function update(time,flash){
    for(let i=0;i<vents.length;i++){
      const [x,y,z,vx,vy,vz,radius,life,gain,tint]=vents[i]
      const origin=sources[i], pos=[origin.x,origin.z]
      for(let j=0;j<count;j++){
        const k=i*count+j
        const f=(time/life+j/count+i*.34)%1
        const age=f*life,born=time-age
        const air=wind.sample(born,pos)
        const surge=wind.particle(time,pos,Math.max(0,origin.y),born,'dust')
        const drift=age*age/(age+.84)*12*air.baseGust
        const dx=air.x*drift+surge.x, dz=air.z*drift+surge.z
        const t=born*3.83+i*6.17
        const dist=age/(1+age*.22)
        const r=radius+f*(7+2*Math.sin(t))
        matrix.makeScale(1.23*r,r*.89,r)
        matrix.setPosition(x+vx*dist+inverse[0]*dx+inverse[8]*dz+Math.sin(t)*f*3.4,
          y+vy*dist+age*age*.87,
          z+vz*dist+inverse[2]*dx+inverse[10]*dz+Math.cos(t*1.31)*f*3)
        mesh.setMatrixAt(k,matrix)
        mesh.setColorAt(k,color.setHex(tint).multiplyScalar(.6+flash*.47))
        data.setX(k,gain*(1-f)**1.45*T.MathUtils.smoothstep(f,0,.1)*(.77+.22*Math.sin(born*3)))
      }
    }
    mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=data.needsUpdate=true
  }
  update(0,0)
  return {root:mesh,update,dispose(){
    mesh.removeFromParent()
    mesh.dispose()
    mesh.geometry.dispose()
    mat.dispose()
  }}
}
