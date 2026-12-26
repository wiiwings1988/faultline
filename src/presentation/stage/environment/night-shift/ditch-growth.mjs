import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {Fn, attribute, float, mix, modelWorldMatrix, positionLocal, vec3, vec4} from 'three/tsl'
import {createWindTsl} from '../weather/wind-shader.mjs'
import {seeded} from '../terrain/surface.ts'
import {terrainLab} from '../../../../domain/shared.ts'

// Pockets of hardy sedge growing through the outwash, not the paving or the
// hoist. A dried ochre outer skirt around a live, dark, folded centre.
export function buildDitchGrowth(height,wind,rain){
  const rng=seeded(8131),pts=[],colors=[],roots=[],indices=[]
  const tint=new T.Color()
  function blade(x,y,z,a,h,reach,w,dry){
    const c=Math.cos(a),s=Math.sin(a),offset=(rng()-.5)*reach
    const i=pts.length/3
    tint.setHex(dry?(rng()<.7?0x9e7940:0x73502b):(rng()<.64?0x5c6932:0x8f8245))
    for(let row=0;row<4;row++){
      const t=row/3, r=reach*t**1.6
      const lift=h*(t-(dry ? .63 : .32)*t**3)
      const width=w*(1-.92*t*t), curve=offset*t*t
      for(const sign of [-1,0,1]){
        const lateral=curve+width*sign
        const gain=(.23+1.03*t)*(sign===0?1.13:.83)
        pts.push(x+c*r-s*lateral, y+lift+(sign===0 ? .35*width : 0), z+s*r+c*lateral)
        colors.push(tint.r*gain,tint.g*gain,tint.b*gain)
        roots.push(x,y,z,t*t)
      }
      if(row)for(let k=0;k<2;k++){
        const n=i+3*row+k
        indices.push(n-3,n,n+1,n-3,n+1,n-2)
      }
    }
  }
  for(const [x,z,spread,n,scale] of [
    [-87,47,8,22,1.13],[-70,59,4,12,.95],[-58,62,5,13,.75],[-52,77,5,19,.92],
    [-40,92,5,10,1.14],[-41,106,3,6,.75],[-46,-91,7,24,1.1],
    [43,-89,8,21,1.21],[51,-50,4,8,1.11],[57,-35,5,18,.88],[75,-35,4,7,1.2],
    [47,26,5,14,.93],[49,45,5,18,.88],[62,55,5,21,1.15],[46,68,7,25,1.03],
    [55,79,5,14,.85],[87,57,7,16,1.22],[40,103,3,7,1.1],
  ]){
    for(let i=0;i<n;i++){
      const r=spread*Math.sqrt(rng()), theta=rng()*Math.PI*2
      const u=x+r*.83*Math.cos(theta),v=z+r*Math.sin(theta)
      if(Math.abs(u)<38.3||u>51.3&&v>=-32.3&&v<=52.3)continue
      const y=height(u,v)
      if(y< -2.56)continue
      const growth=scale*(1.26-r*.68/spread)*(.58+.76*rng())
      for(let k=0;k<9;k++){
        const dry=k<4
        const a=theta+2.39996*k
        blade(u,y-.14,v,a,(3+3*rng())*growth,(dry?2.3:.71)*(.75+rng())*growth,(.1+rng()*.18)*growth,dry)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('tuft',new T.Float32BufferAttribute(roots,4))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mat=new MeshStandardNodeMaterial({vertexColors:true,side:T.DoubleSide})
  const {envBase,envSpring,envWind}=createWindTsl(wind)
  const {angle}=terrainLab.road,c=Math.cos(angle),s=Math.sin(angle)
  const root=attribute('tuft','vec4')
  mat.positionNode=Fn(()=>{
    const p=modelWorldMatrix.mul(vec4(root.xyz,1)).xz
    const movement=envWind.xy.mul(envBase(p).mul(.68)).add(envSpring(p,float(.22)).mul(1.76))
    const dx=movement.x.mul(c).add(movement.y.mul(s))
    const dz=movement.y.mul(c).sub(movement.x.mul(s))
    return positionLocal.add(vec3(dx,0,dz).mul(root.w))
  })()
  mat.roughnessNode=mix(.82,.43,rain)
  const mesh=new T.Mesh(geo,mat)
  mesh.name='night-shift.outwash-sedges'
  mesh.castShadow=mesh.receiveShadow=true
  return {root:mesh,dispose(){mesh.removeFromParent();geo.dispose();mat.dispose()}}
}
