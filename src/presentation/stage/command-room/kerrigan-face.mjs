// PLACEHOLDER_SC2. Portrait detail belongs to the private T1 facial mesh.
// The reference and the neutral rig have different eye, nose and lip spacing.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {abs as magnitude,attribute,mix,positionGeometry,smoothstep as fade,texture,vec3,vec4} from 'three/tsl'
import {safeMaterialColor} from '../../models/tsl-node-material.mjs'

const {abs}=Math
const {lerp,smoothstep}=T.MathUtils
// Correspondences measured in the 3172 x 1984 master view and the 256px
// detail atlas. Do not bake the teeth, nostrils or pupils onto moving lips.
const rows=[[145,3],[201,48],[217,66],[236,87],[249,101],[264,115],
  [274,125],[284,134],[292,145],[302,156],[324,182],[351,216]]

function row(y){
  for(let i=1;i<rows.length;i++){
    const [a,u]=rows[i-1], [b,v]=rows[i]
    if(y<=b)return lerp(u,v,(y-a)/(b-a))
  }
  return 216
}

function enamel(mesh){
  // The original mouth submesh also contains tongue, gums and lower teeth.
  // Shade individual crowns by their distance from the lips. Molars stay
  // inside the mouth instead of forming a full-width row of bright dots.
  const geometry=mesh.geometry.clone(),a=geometry.attributes
  const crowns=[], p=new T.Vector3()
  for(let i=0;i<a.position.count;i++){
    p.fromBufferAttribute(a.position,i)
    const joint=mesh.skeleton.bones[a.skinIndex.getX(i)]
    const upper=joint.name.includes('upperTeeth')
    crowns.push(upper?1:0)
    if(upper){
      geometry.attributes.position.setX(i,p.x*1.06)
      geometry.attributes.position.setY(i,p.y+.00052)
    }
  }
  geometry.setAttribute('enamel',new T.Float32BufferAttribute(crowns,1))
  mesh.geometry=geometry
  const m=new MeshStandardNodeMaterial({roughness:.71,envMapIntensity:.08})
  const x=magnitude(positionGeometry.x)
  const front=fade(.005,.0069,x).oneMinus().mul(attribute('enamel','float'))
    .mul(fade(.033,.038,positionGeometry.z))
  const gaps=fade(.00006,.00058,x).mul(fade(.00011,.00061,magnitude(x.sub(.00355))))
  const edge=fade(.70897,.70965,positionGeometry.y).mul(fade(.7101,.7118,positionGeometry.y).oneMinus())
  const ivory=front.mul(gaps.mul(.83).add(.17)).mul(edge.mul(.82).add(.18))
  m.colorNode=vec4(mix(vec3(.009,.002,.006),vec3(.168,.195,.262),ivory),1)
  m.emissiveNode=vec3(.048,.067,.11).mul(ivory)
  return m
}

export function queenFace(mesh,atlas,light){
  // The teeth and the skin share a source material but have separate rigs.
  const skinIndices=mesh.geometry.attributes.skinIndex
  for(let i=0;i<skinIndices.count;i++){
    if(mesh.skeleton.bones[skinIndices.getX(i)].name.includes('upperTeeth'))return enamel(mesh)
  }
  const base=mesh.material, g=mesh.geometry.clone(), p=new T.Vector3()
  mesh.geometry=g
  const cam=new T.PerspectiveCamera(2*Math.atan(21.3/136)*180/Math.PI,1586/992,10,232)
  cam.position.set(0,4.8,68)
  cam.lookAt(0,14.22,0)
  cam.updateMatrixWorld(true)
  const uvw=[], ridge=[]
  for(let i=0;i<g.attributes.position.count;i++){
    const bind=p.fromBufferAttribute(g.attributes.position,i)
    const z=bind.z, x=abs(bind.x), h=bind.y
    mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).project(cam)
    const y=(1-p.y)*992
    const dx=(p.x+1)*1586-(1593.6+.05*(y-283))
    const u=130+dx*lerp(1.14,1.03,smoothstep(y,247,285))
    const v=row(y+.021*dx)
    const side=abs(u-130)
    const face=smoothstep(z,.012,.034)*(1-smoothstep(side,67,86))*
      smoothstep(v,27,48)*(1-smoothstep(v,174,211))
    const lids=Math.hypot((side-42)/23,(v-87)/8)
    const nostril=Math.hypot((side-13)/9,(v-110)/6)
    const mouth=Math.hypot(side/32,(v-140)/7.5)
    const mask=face*smoothstep(lids,.78,1.17)*smoothstep(nostril,.54,1.03)*smoothstep(mouth,.8,1.18)
    uvw.push(u/256,1-v/256,mask)
    // Sharpen the cupid's bow and roll the lower lip towards the light.
    const lip=smoothstep(z,.039,.043)*(1-smoothstep(x,.005,.012))
    const upper=Math.exp(-((h-.711)**2)/.000006)
    const lower=Math.exp(-((h-.704)**2)/.000004)
    const peak=Math.exp(-((x-.0031)**2)/.000004)
    g.attributes.position.setY(i,h+lip*upper*(peak*.00105-.00019)+lip*lower*.00026)
    g.attributes.position.setZ(i,z+lip*(upper*.00082+lower*.00146))
    ridge.push(face*Math.exp(-((side-43)**2/422+(v-87)**2/48)))
  }
  g.setAttribute('queenDetail',new T.Float32BufferAttribute(uvw,3))
  g.setAttribute('queenOrbit',new T.Float32BufferAttribute(ridge,1))
  g.computeVertexNormals()
  const m=new MeshStandardNodeMaterial({
    name:base.name,side:base.side,map:base.map,normalMap:base.normalMap,
    aoMap:base.aoMap,aoMapIntensity:.44,roughness:.7,envMapIntensity:.16,
  })
  m.normalScale.setScalar(.55)
  const at=attribute('queenDetail','vec3'), skin=safeMaterialColor()
  const detail=texture(atlas,at.xy).rgb
  const live=skin.rgb.mul(vec3(.36,.49,1.02))
  const lip=magnitude(positionGeometry.y.sub(.7045)).div(.0018).pow2()
    .add(positionGeometry.x.div(.0078).pow2()).negate().exp().mul(fade(.038,.043,positionGeometry.z))
  m.colorNode=vec4(mix(live,detail.mul(vec3(.6,.61,.55)),at.z.mul(.89)),skin.a)
  m.emissiveNode=detail.mul(at.z.mul(.105)).add(vec3(.028,.004,.065).mul(attribute('queenOrbit','float')).mul(light))
    .add(vec3(.046,.03,.043).mul(lip))
  return m
}
