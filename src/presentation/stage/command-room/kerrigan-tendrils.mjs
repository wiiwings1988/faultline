// Secondary locks for the lobby close-up. The main braids are still driven
// by the T1 rig. Centre lines below use the neutral room's Y-up coordinates.
// The third coordinate keeps the loose locks behind the neck and scapulae.
import * as T from 'three'
import {lockWeights} from './kerrigan-hair-rig.mjs'
import {createHairWind} from './kerrigan-hair-wind.mjs'
import {createFlyaways} from './kerrigan-flyaways.mjs'

const {sin,cos,PI}=Math
// Small nested arcs follow the scalp before turning down the back. The
// staggered hairline covers the gaps between the original thick strands.
const crownCount=16
function crown(){
  return Array.from({length:crownCount},(_,i)=>{
    const s=(i-7.5)/7.5,d=Math.abs(s),w=.046*sin(i*4.25)
    const sweep=.14+.075*cos(i*2.2)
    return [.091+.019*cos(i*2.4),
      [.7*s,22.89-.21*d,.16-.23*d],
      [.89*s+sweep,23.38-.34*d+w,.27-.21*d],
      [1.11*s+sweep*1.6,23.87-.45*d+w,-.36],
      [1.22*s+sweep,23.78-.56*d,-1.2],
      [1.36*s-.06,22.75-.53*d,-2.13+.67*d],
      [1.36*s-.06,21.19-.51*d,-2.13+.67*d]]
  })
}
// Only the part touching the scalp is authored. Each entry specifies
// radius, strand length, root, parting and the point where the lock hangs.
// No tip position or pre-curled section is stored in the free length.
const locks=[
  [0.11,7.36,[-0.11,23.18,0.21],[-0.37,23.65,-0.1],[-1.28,22.78,-1.24]],
  [0.116,7.3,[0.02,23.09,0.12],[0.23,23.54,-0.04],[1.19,22.71,-1.33]],
  [0.09,5.85,[0.14,23.07,0.13],[0.52,23.55,-0.13],[1.29,22.46,-0.94]],
  [0.123,6.25,[-0.27,23.03,0.02],[-0.85,23.4,-0.17],[-1.43,22.41,-0.92]],
  [0.105,6.41,[-0.25,23.46,-0.5],[-1.46,23.05,-1.07],[-1.77,22.37,-1.41]],
  [0.136,12.32,[-0.36,23.11,-0.68],[-1.25,22.48,-1.09],[-1.56,21.65,-1.54]],
  [0.109,14.5,[-0.51,22.75,-0.83],[-1.68,21.53,-1.45],[-1.94,20.7,-1.89]],
  [0.14,10.55,[-0.31,23.34,-0.88],[-1.63,22.17,-1.6],[-1.94,21.34,-2.3]],
  [0.155,12.6,[-0.12,22.5,-0.94],[-1.28,22.25,-1.23],[-1.59,21.42,-1.93]],
  [0.125,11.76,[-0.27,23.56,-0.65],[-1.56,22.51,-1.42],[-1.87,21.68,-2.12]],
  [0.119,8.07,[-0.12,23.56,-0.46],[-1.03,23.38,-1.1],[-1.34,22.55,-1.69]],
  [0.072,9.22,[0.08,23.49,-0.51],[-1.53,23.14,-1.12],[-1.84,22.31,-1.82]],
  [0.187,10.85,[-0.36,23.28,-0.71],[-1.73,22.25,-1.36],[-1.94,21.42,-2.06]],
  [0.128,11.61,[-0.36,23.09,-0.65],[-1.52,22.08,-1.68],[-1.83,21.25,-2.38]],
  [0.163,13.35,[-0.21,23.41,-0.45],[-1.3,22.64,-0.91],[-1.61,21.81,-1.61]],
  [0.09,11.26,[-0.61,23.09,-0.94],[-1.85,21.56,-1.64],[-1.94,20.73,-2.34]],
  [0.186,13.37,[-0.32,23.21,-0.86],[-1.58,21.75,-1.37],[-1.89,20.92,-2.07]],
  [0.158,14.25,[-0.38,23.35,-0.72],[-1.15,21.41,-1.2],[-1.46,20.58,-1.63]],
  [0.11,14.47,[-0.26,23.62,-0.52],[-1.23,22.42,-1.32],[-1.54,21.59,-2.02]],
  [0.135,14.49,[0.03,23.56,-0.64],[-0.91,22,-1.74],[-1.22,21.17,-2.42]],
  [0.136,7.04,[0.03,23.55,-0.33],[1.22,23.29,-0.78],[1.53,22.46,-1.43]],
  [0.1,7.85,[0.13,23.29,-0.42],[1.35,22.79,-1.23],[1.66,21.96,-1.93]],
  [0.165,10.31,[0.32,23.47,-0.49],[1.54,22.46,-1.42],[1.85,21.63,-2.12]],
  [0.145,10.74,[0.32,23.19,-0.71],[1.26,22.21,-1.1],[1.57,21.38,-1.8]],
]
const loose=[
  [0.054,5.16,[-0.46,23.26,-0.31],[-1.08,23.45,-0.49],[-1.39,23.01,-1.11]],
  [0.068,6.27,[-0.79,22.85,-0.69],[-1.34,22.41,-1.01],[-1.65,21.62,-1.4]],
  [0.046,8.58,[-0.68,22.68,-0.91],[-1.51,21.69,-1.53],[-1.82,20.86,-1.98]],
  [0.06,4.87,[0.49,23.11,-0.31],[1.07,23.19,-0.63],[1.38,22.79,-0.97]],
  [0.046,5.5,[0.73,22.84,-0.56],[1.32,22.44,-1.16],[1.63,21.7,-1.75]],
  [0.069,7.02,[0.65,22.74,-0.87],[1.42,21.94,-1.51],[1.73,21.11,-2.21]],
  [0.054,8.88,[0.49,22.81,-1.03],[1.06,21.38,-1.7],[1.37,20.55,-2.26]],
]

function hangingLock([radius,length,...scalp]){
  const points=scalp.map(p=>new T.Vector3(...p))
  const end=points.at(-1)
  // A short vertical lead-out makes the supported curve tangent to the
  // straight tail. Integrate the remainder at its original arc length.
  const lead=end.clone()
  lead.y-=.34
  const supported=new T.CatmullRomCurve3([...points,lead])
  const tail=lead.clone()
  tail.y-=length-supported.getLength()
  return [radius,...points.map(p=>p.toArray()),lead.toArray(),tail.toArray()]
}

export function createTendrils(parent,head,hair,source){
  const guides=[]
  const wind=createHairWind(hair,source)
  head.updateWorldMatrix(true,false)
  const local=head.matrixWorld.clone().invert()
  const geo=new T.BufferGeometry(),pos=[],colors=[],joints=[],weights=[],indices=[]
  const material=new T.MeshStandardMaterial({
    vertexColors:true,metalness:.14,roughness:.46,envMapIntensity:.26,side:T.FrontSide,
  })
  const mesh=new T.SkinnedMesh(geo,material),bones=[]
  mesh.name='Kerrigan • swept braids'
  mesh.frustumCulled=false
  mesh.castShadow=mesh.receiveShadow=true
  head.add(mesh)

  // Give shoulder-length locks seven links. The first span is fixed and
  // each subsequent joint controls a visible section of the silhouette.
  const rings=32,sides=8
  const paths=[...crown(),...locks.map(hangingLock),...loose.map(hangingLock)]
  for(const [index,[radius,...points]] of paths.entries()){
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    const {normals,binormals}=curve.computeFrenetFrames(rings,false)
    const base=bones.length
    const fine=index>=crownCount+locks.length,scalp=index<crownCount
    const count=scalp?4:7
    // The first moving joint sits at the end of the scalp guide, even
    // when the free tail is much longer than the section around the head.
    const release=scalp?1/count:1-(points.at(-2)[1]-points.at(-1)[1])/curve.getLength()
    let previous=new T.Vector3()
    for(let j=0;j<count;j++){
      const t=j===0?0:release+(1-release)*(j-1)/(count-1)
      const bone=new T.Bone(),pivot=curve.getPointAt(t).applyMatrix4(local)
      bone.position.subVectors(pivot,previous)
      const anchor=j?bones[base+j-1]:mesh
      anchor.add(bone)
      bones.push(bone)
      previous=pivot
    }
    const tip=curve.getPointAt(1).applyMatrix4(local).sub(previous)
    const side=Math.sign(points.at(-1)[0])
    const flex=scalp ? .72 : fine ? 1.24 : T.MathUtils.clamp(.14/radius,.69,1.1)
    const chain=bones.slice(base)
    wind.addLock(head,chain,tip,side,flex,scalp)
    if(!scalp&&(fine||radius>=.136))guides.push({joints:chain,tip,side,fine})
    for(let i=0;i<=rings;i++){
      const t=i/rings,center=curve.getPointAt(t)
      // Keep the lifted mid-lengths legible against the storm clouds.
      const taper=(1-t**(fine?2.35:1.8))**.79
      const r=radius*(fine?1.31:1)*(.018+.982*taper)*(.96+.04*cos(t*78+index))
      const ids=[],blend=[]
      const span=t<release?t/release:1+(count-1)*(t-release)/(1-release)
      lockWeights(span-.5,count,(j,w)=>{
        ids.push(base+j)
        blend.push(w)
      })
      const row=pos.length/3
      for(let k=0;k<sides;k++){
        const a=k*2*PI/sides+t*.81
        const ridge=1+.086*cos(3*a+t*12)
        const p=center.clone().addScaledVector(normals[i],r*ridge*cos(a))
          .addScaledVector(binormals[i],r*.83*ridge*sin(a)).applyMatrix4(local)
        pos.push(p.x,p.y,p.z)
        const v=(.72+.24*cos(3*a+t*5)+.1*sin(16*t+index))*(1-.27*t)*(scalp ? .55 : fine ? 1.23 : 1)
        colors.push(.058*v,.026*v,.046*v)
        joints.push(...ids)
        weights.push(...blend)
        if(i){
          const x=row+k,y=row+(k+1)%sides
          indices.push(x-sides,y-sides,x,x,y-sides,y)
        }
      }
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4))
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  mesh.bind(new T.Skeleton(bones))
  const flyaways=createFlyaways(parent,guides)
  return (t,camera,order,calm)=>{
    wind.update(t,camera,order,calm)
    mesh.updateWorldMatrix(false,true)
    flyaways(t,camera,order,calm)
  }
}
