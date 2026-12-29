// The cloud panorama spans only the distant sky. Wave crests sample that
// same sky in reflection space, anchored to the world even in cinema mode.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn,cameraPosition,positionWorld,positionLocal,uniform,texture,
  vec2,vec3,sin,cos,normalize,reflect,dot,max,mix,clamp,
} from 'three/tsl'

export const waterline=-3.4

export function harbourSea(scene,sky) {
  scene.background=new T.Color(0x607d91)
  scene.fog=new T.Fog(0x53788e,114,214)
  sky.wrapS=T.MirroredRepeatWrapping
  const canopy=new T.PlaneGeometry(1,1,96,16)
  const {position,uv}=canopy.attributes
  for(let i=0;i<position.count;i++){
    const a=(uv.getX(i)-.5)*2.64, b=(uv.getY(i)-.5)*.81
    position.setXYZ(i,211*Math.sin(a)*Math.cos(b),15+211*Math.sin(b),82-211*Math.cos(a)*Math.cos(b))
    uv.setXY(i,.565+a/.68,T.MathUtils.clamp(.257+b/.34,0,1))
  }
  const skyMesh=new T.Mesh(canopy,new T.MeshBasicMaterial({
    map:sky,color:0x8bb6d1,fog:false,depthWrite:false,side:T.DoubleSide,
  }))
  skyMesh.renderOrder=-3
  scene.add(skyMesh)

  const time=uniform(0)
  const mat=new MeshBasicNodeMaterial({fog:false})
  const swell=(x,z)=>sin(z.mul(.85).add(x.mul(.22)).add(time.mul(1.28))).mul(.096)
    .add(sin(x.mul(.81).sub(z.mul(.37)).sub(time.mul(1.13))).mul(.043))
  mat.positionNode=positionLocal.add(vec3(0,swell(positionLocal.x,positionLocal.z),0))
  mat.colorNode=Fn(()=>{
    const x=positionWorld.x, z=positionWorld.z
    const warp=sin(x.mul(.39).add(z.mul(.18)).add(time.mul(.77))).mul(1.8)
    const band=cos(z.mul(2.7).add(x.mul(.58)).add(warp).add(time.mul(2.25)))
    const chop=sin(x.mul(3.4).sub(z.mul(5.1)).add(warp.mul(3)).sub(time.mul(2.94)))
    const side=cos(x.mul(.81).sub(z.mul(.37)).sub(time.mul(1.13)))
    const front=cos(z.add(72).mul(.85).add(x.mul(.22)).add(time.mul(1.28)))
    const n=normalize(vec3(side.mul(.035).add(chop.mul(.038)).add(band.mul(.017)),1,
      front.mul(.08).add(band.mul(.072)).add(chop.mul(.031))))
    const ray=normalize(positionWorld.sub(cameraPosition))
    const r=reflect(ray,n)
    const skyUV=vec2(r.x.mul(1/.68).add(.565),clamp(r.y.mul(2.9).add(.257),.04,.96))
    const glitter=max(dot(r,normalize(vec3(.116,.082,-1))),0).pow(720)
    const base=mix(vec3(.018,.063,.145),vec3(.24,.32,.43),clamp(z.negate().div(165),0,1))
    const surface=mix(base,texture(sky,skyUV).rgb.mul(vec3(.34,.64,.85)),.37)
    return surface.add(vec3(.67,.9,1).mul(glitter).mul(1.26))
  })()
  const sea=new T.Mesh(new T.PlaneGeometry(250,122,162,112).rotateX(-Math.PI/2),mat)
  sea.position.set(0,waterline,-72)
  scene.add(sea)
  return t=>{time.value=t}
}
