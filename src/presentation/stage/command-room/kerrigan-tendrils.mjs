// Secondary locks for the lobby close-up. The main braids are still driven
// by the T1 rig. Centre lines below use the neutral room's Y-up coordinates.
// The third coordinate keeps the loose locks behind the neck and scapulae.
import * as T from 'three'

const {sin,cos,PI}=Math
// Small nested arcs follow the scalp before turning down the back. The
// staggered hairline covers the gaps between the original thick strands.
function crown(){
  return Array.from({length:16},(_,i)=>{
    const s=(i-7.5)/7.5,d=Math.abs(s),w=.046*sin(i*4.25)
    const sweep=.14+.075*cos(i*2.2)
    return [.091+.019*cos(i*2.4),
      [.7*s,22.89-.21*d,.16-.23*d],
      [.89*s+sweep,23.38-.34*d+w,.27-.21*d],
      [1.11*s+sweep*1.6,23.87-.45*d+w,-.36],
      [1.22*s+sweep,23.78-.56*d,-1.2],
      [1.36*s-.06,22.75-.53*d,-2.13+.67*d],
      [1.76*s-.48,21.19-.51*d,-2.29+.5*d]]
  })
}
const paths=[
  ...crown(),
  [.11,[-.11,23.18,.21],[-.37,23.65,-.1],[-1.03,23.59,-.6],[-1.94,22.62,-1.38],[-2.75,21.13,-1.56],[-4.92,20.13,-2.73]],
  [.116,[.02,23.09,.12],[.23,23.54,-.04],[.75,23.67,-.6],[1.52,22.94,-1.27],[2.24,21.26,-1.66],[2.75,18.53,-2.43]],
  [.09,[.14,23.07,.13],[.52,23.55,-.13],[1.27,23.13,-.36],[1.96,21.89,-.62],[2.26,20.96,-.75],[2.91,19.38,-1.5]],
  [.123,[-.27,23.03,.02],[-.85,23.4,-.17],[-1.6,22.79,-.35],[-2.5,21.86,-.58],[-3.63,21.39,-1.07],[-5.18,21.95,-2.05]],
  [.105,[-.25,23.46,-.5],[-1.46,23.05,-1.07],[-2.43,22.37,-1.41],[-3.38,21.52,-1.78],[-4.43,21.9,-2.3],[-5.58,21.62,-2.6]],
  [.136,[-.36,23.11,-.68],[-1.25,22.48,-1.09],[-2.34,20.18,-1.54],[-3.26,17.74,-2.2],[-6.91,15.37,-2.42],[-7.52,13.97,-2.38]],
  [.109,[-.51,22.75,-.83],[-1.68,21.53,-1.45],[-1.94,18.92,-1.89],[-2.82,16.13,-2.09],[-4.3,14.04,-2.78],[-7.63,11.08,-2.61]],
  [.14,[-.31,23.34,-.88],[-1.63,22.17,-1.6],[-2.74,20.12,-2.34],[-3.64,19.11,-2.58],[-5.83,18.33,-2.88],[-7.55,16.57,-3.18]],
  [.155,[-.12,22.5,-.94],[-1.28,22.25,-1.23],[-2.12,20.98,-2.05],[-2.44,18.14,-2.11],[-3.26,15.51,-2.22],[-4.74,11.76,-2.25]],
  [.125,[-.27,23.56,-.65],[-1.56,22.51,-1.42],[-2.63,19.73,-2.19],[-3.75,17.86,-2.39],[-5.74,15.84,-2.32],[-7.36,15.81,-3.15]],
  [.119,[-.12,23.56,-.46],[-1.03,23.38,-1.1],[-2.1,22.04,-1.69],[-3.45,21.38,-2.15],[-5.25,21.94,-2.43],[-6.8,21.43,-2.18]],
  [.072,[.08,23.49,-.51],[-1.53,23.14,-1.12],[-2.57,22.03,-2],[-4.17,22.16,-2.67],[-5.74,22.97,-2.94],[-7.42,21.61,-2.67]],
  [.187,[-.36,23.28,-.71],[-1.73,22.25,-1.36],[-2.64,20.18,-2.25],[-4.17,19.48,-2.98],[-6.4,18.81,-3.2],[-8.42,17.54,-3.58]],
  [.128,[-.36,23.09,-.65],[-1.52,22.08,-1.68],[-2.8,20.05,-2.44],[-5.07,18.28,-2.56],[-7.33,17.57,-2.89],[-8.67,16.18,-3.26]],
  [.163,[-.21,23.41,-.45],[-1.3,22.64,-.91],[-2.06,20.08,-1.91],[-3.92,17.51,-2.17],[-6.56,16.04,-2.38],[-8.54,13.98,-2.04]],
  [.09,[-.61,23.09,-.94],[-1.85,21.56,-1.64],[-2.88,19.32,-2.64],[-4.13,18.06,-3.05],[-6.93,16.95,-3.77],[-8.39,16.46,-3.36]],
  [.186,[-.32,23.21,-.86],[-1.58,21.75,-1.37],[-2.53,18.92,-2.15],[-4.04,16.49,-2.73],[-6.45,14.16,-3.06],[-8.34,13.53,-2.9]],
  [.158,[-.38,23.35,-.72],[-1.15,21.41,-1.2],[-1.97,18.51,-1.63],[-3.12,15.37,-1.97],[-5.63,12.91,-2.41],[-6.78,11.09,-2.58]],
  [.11,[-.26,23.62,-.52],[-1.23,22.42,-1.32],[-1.85,19.29,-2.43],[-3.21,16.74,-3.12],[-4.42,13.22,-2.87],[-6.58,11.7,-3.14]],
  [.135,[.03,23.56,-.64],[-.91,22,-1.74],[-1.18,19,-2.42],[-2.3,16.44,-2.75],[-3.04,13.3,-3.2],[-4.9,10.85,-2.3]],
  [.136,[.03,23.55,-.33],[1.22,23.29,-.78],[2,22.16,-1.43],[2.83,21.15,-2.29],[3.83,20.37,-2.72],[4.34,19.19,-3]],
  [.1,[.13,23.29,-.42],[1.35,22.79,-1.23],[2.28,21.61,-1.95],[3.32,20.7,-2.29],[4.24,19.13,-2.76],[4.18,17.88,-3.21]],
  [.165,[.32,23.47,-.49],[1.54,22.46,-1.42],[2.38,20.45,-2.24],[3.18,18.25,-3.22],[3.23,16.42,-3.16],[3.72,15.27,-3.07]],
  [.145,[.32,23.19,-.71],[1.26,22.21,-1.1],[1.91,19.84,-1.91],[2.76,17.85,-2.13],[2.65,15.65,-2.53],[2.33,13.78,-2.84]],
]

export function createTendrils(head){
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

  // Four control joints per lock. Blend adjacent joints continuously so the
  // roots stay attached and only the free ends lag behind the head.
  const rings=32,sides=8
  for(const [index,[radius,...points]] of paths.entries()){
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    const {normals,binormals}=curve.computeFrenetFrames(rings,false)
    const base=bones.length
    let previous=new T.Vector3()
    for(let j=0;j<4;j++){
      const bone=new T.Bone(),pivot=curve.getPointAt(.26*j).applyMatrix4(local)
      bone.position.subVectors(pivot,previous)
      const parent=j?bones[base+j-1]:mesh
      parent.add(bone)
      bones.push(bone)
      previous=pivot
    }
    for(let i=0;i<=rings;i++){
      const t=i/rings,center=curve.getPointAt(t)
      const r=radius*(.018+.982*(1-t**1.8)**.79)*(.96+.04*cos(t*78+index))
      const segment=Math.min(3,t/.26),j=Math.min(2,Math.floor(segment)),f=segment-j
      const row=pos.length/3
      for(let k=0;k<sides;k++){
        const a=k*2*PI/sides+t*.81
        const ridge=1+.086*cos(3*a+t*12)
        const p=center.clone().addScaledVector(normals[i],r*ridge*cos(a))
          .addScaledVector(binormals[i],r*.83*ridge*sin(a)).applyMatrix4(local)
        pos.push(p.x,p.y,p.z)
        const v=(.72+.24*cos(3*a+t*5)+.1*sin(16*t+index))*(1-.27*t)*(index<16?.55:1)
        colors.push(.058*v,.026*v,.046*v)
        joints.push(base+j,base+j+1,0,0)
        weights.push(1-f,f,0,0)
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
  return (t,order)=>{
    for(let i=0;i<bones.length;i++){
      const j=i%4
      if(!j)continue
      const wave=t*1.37+Math.floor(i/4)*.74-j*.75
      bones[i].rotation.set(.026*sin(wave*.83),(.012+.005*j)*sin(wave)-.014*order,.018*cos(wave))
    }
  }
}
