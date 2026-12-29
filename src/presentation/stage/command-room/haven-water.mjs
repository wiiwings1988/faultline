// Continuous water optics from the trough through the face and rolling fingers.
// The tile stores two slope components, cell borders and sea turbulence.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  abs,attribute,clamp,dot,float,length,mix,normalMap,normalViewGeometry,normalize,
  positionGeometry,positionView,reflect,refract,smoothstep,texture,uv,vec2,vec3,
} from 'three/tsl'

const {floor,cos,PI,sqrt}=Math
const {lerp}=T.MathUtils
const fract=x=>x-floor(x)
const hash=(x,y)=>fract(Math.sin(x*127.1+y*311.7+26.4)*43758.5453)

function field(u,v,n) {
  const x=u*n,y=v*n,i=floor(x),j=floor(y)
  const s=.5-.5*cos(PI*fract(x)),t=.5-.5*cos(PI*fract(y))
  const a=(i+n)%n,b=(j+n)%n,c=(a+1)%n,d=(b+1)%n
  return lerp(lerp(hash(a,b),hash(c,b),s),lerp(hash(a,d),hash(c,d),s),t)
}

function cells(u,v) {
  // The two closest distances yield branching foam veins, with the cell
  // centres left dark. Match across borders so flow can advect indefinitely.
  const n=17,x=u*n,y=v*n
  let first=10,second=10
  for(let j=floor(y)-1;j<=floor(y)+1;j++)for(let i=floor(x)-1;i<=floor(x)+1;i++){
    const a=(i+n)%n,b=(j+n)%n
    const d=(i+.1+.8*hash(a,b)-x)**2+(j+.1+.8*hash(b,a+13)-y)**2
    if(d<first){second=first;first=d}
    else if(d<second)second=d
  }
  return 1-T.MathUtils.smoothstep(sqrt(second)-sqrt(first),.015,.19)
}

function flowTile(){
  const n=256,pixels=new Uint8Array(n*n*4),height=new Float32Array(n*n)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=i/n,v=j/n,k=j*n+i
    const a=field(u,v,4),b=field(v,u+.16,6)
    const x=u+.083*b,y=v+.081*a
    const c=field(x,y,13),d=field(y,x,32),e=field(x,y,75)
    height[k]=.3*a+.26*b+.24*c+.13*d+.07*e
    pixels[k*4+2]=255*cells(x+.021*d,y+.034*c)
    pixels[k*4+3]=255*height[k]
  }
  const slope=d=>Math.round(128+123*Math.tanh(6.2*d))
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=(j*n+i)*4
    pixels[k]=slope(height[j*n+(i+n-1)%n]-height[j*n+(i+1)%n])
    pixels[k+1]=slope(height[((j+n-1)%n)*n+i]-height[((j+1)%n)*n+i])
  }
  const map=new T.DataTexture(pixels,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

export function tidalSurface(resources,sky,time,power){
  const flow=flowTile()
  resources.owned.add(flow)
  return kind=>{
    const shore=kind==='shore'
    const mat=new MeshStandardNodeMaterial({side:shore?T.DoubleSide:T.FrontSide,metalness:0})
    const st=shore ? uv().mul(vec2(4.7,4.7)) : uv()
    const broad=texture(flow,st.mul(vec2(.62,1.18)).sub(vec2(time.mul(.13),time.mul(.022))))
    const eddy=st.add(broad.rg.sub(.5).mul(.15))
    const fine=texture(flow,eddy.mul(vec2(1.42,2.5)).sub(vec2(time.mul(.22),time.mul(.09))))
    const swirl=texture(flow,eddy.yx.mul(3.3).add(vec2(time.mul(.086),time.mul(-.43))))
    const slope=broad.rg.sub(.5).mul(.66).add(fine.rg.sub(.5).mul(.37)).add(swirl.gr.sub(.5).mul(.21))
    const n=normalize(normalViewGeometry.add(vec3(slope.mul(.74),0)))
    const ray=normalize(positionView)
    const edge=float(1).sub(clamp(abs(dot(ray,n)),0,1))
    const turbulent=broad.a.mul(.58).add(fine.a.mul(.29)).add(swirl.a.mul(.13))
    const lace=fine.b.mul(.51).add(broad.b.mul(.32)).add(swirl.b.mul(.17))
    const pressure=attribute('aeration','float')
    const white=smoothstep(.84,1.26,pressure.mul(.76).add(turbulent.mul(.74)).add(lace.mul(.43)))
    let foam=clamp(white.add(lace.mul(pressure).mul(.42)),0,1)
    // Distort the sky reflection and the blue transmitted light separately.
    // This is an environment lookup, never a read of the current draw target.
    const refl=reflect(ray,n),through=refract(ray,n,1/1.333)
    const light=texture(sky,clamp(vec2(.5,.36).add(refl.xy.mul(.46)),.02,.98)).rgb
    const scatter=texture(sky,clamp(vec2(.52,.46).add(through.xy.mul(.38)),.02,.98)).rgb
    const density=smoothstep(.24,.86,turbulent.add(edge.mul(.14)))
    const sea=mix(vec3(.002,.016,.037),vec3(.008,.205,.205),density)
    const fresnel=edge.pow(3).mul(.42).add(.043)
    let pigment=mix(sea,light.mul(vec3(.31,.68,.77)),fresnel)
    const transmission=length(through.xy).mul(.07).add(density.mul(.19))
    let glow=scatter.mul(vec3(.016,.45,.61)).mul(transmission)
      .add(vec3(.001,.09,.13).mul(foam)).add(vec3(.02,.16,.2).mul(lace).mul(edge))
    let strength=float(.77)
    if(kind==='wave'){
      const wall=smoothstep(14,21,positionGeometry.y)
        .mul(float(1).sub(smoothstep(-26,-20,positionGeometry.z)))
      pigment=pigment.mul(float(1).sub(wall.mul(.51)))
    }
    if(kind==='elemental'){
      const detail=attribute('spirit','vec4')
      const face=detail.z,hand=detail.w
      const glint=smoothstep(.18,.87,normalViewGeometry.y).add(edge.mul(.65))
      const ridges=clamp(glint.mul(hand.add(face.mul(.69))),0,1)
      pigment=pigment.add(vec3(.004,.068,.079).mul(hand)).add(vec3(.015,.12,.13).mul(ridges))
      glow=glow.add(vec3(.013,.24,.29).mul(ridges).mul(turbulent.add(.32)))

      // Keep the dark orbital recess visible through the foam. The bright
      // centre narrows into swept points under the overhanging brow.
      const across=abs(detail.x).sub(3.26)
      const along=detail.y.sub(across.mul(.45))
      const slit=abs(across.div(2.38)).pow(1.53).add(along.div(.73).pow2())
      const socket=float(1).sub(smoothstep(1.04,5.24,slit)).mul(face)
      const eye=float(1).sub(smoothstep(.24,1.06,slit)).mul(face)
      const halo=float(1).sub(smoothstep(.38,3.45,slit)).mul(face)
      const core=float(1).sub(smoothstep(.12,.57,slit)).mul(face)
      strength=strength.mul(float(1).sub(face.mul(.63)).sub(hand.mul(.22)))
      pigment=pigment.mul(float(1).sub(socket.mul(.95)))
      foam=foam.mul(float(1).sub(face.mul(.91)))
      glow=glow.mul(float(1).sub(socket.mul(.85)))
        .add(vec3(.004,.19,.96).mul(halo))
        .add(vec3(.09,1.62,3.96).mul(eye).mul(power))
        .add(vec3(.92,1.47,1.4).mul(core))
    }
    mat.colorNode=mix(pigment,vec3(.59,.79,.84),foam)
    mat.roughnessNode=mix(float(.273),float(.79),foam)
    mat.normalNode=normalMap(vec3(slope.add(.5),1),vec2(strength))
    mat.emissiveNode=glow
    return mat
  }
}
