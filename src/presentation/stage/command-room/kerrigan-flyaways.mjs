// The moonwell ponytail has a second silhouette of loose strands around its
// moving guide. Here each lock has its own guide, length and release point.
import * as T from 'three'
import {sampleHairWind} from './kerrigan-hair-wind.mjs'

const {sin,cos,PI}=Math
const {smoothstep}=T.MathUtils
const vec=()=>new T.Vector3()

export function createFlyaways(parent,locks){
  const steps=28,sides=5,indices=[],colors=[]
  let serial=0
  const groups=locks.map(({joints,tip,side,fine})=>{
    const knots=Array.from({length:joints.length+1},vec)
    const curve=new T.CatmullRomCurve3(knots)
    const strands=[]
    const count=fine||side<0 ? 2 : 3
    for(let i=0;i<count;i++){
      const seed=(++serial)*2.39996
      const bias=(i===0?-1:i===1?1:.12)*(.43+.14*cos(seed*1.76))
      const width=(fine ? .034 : .042)*(1+.19*cos(seed*.88))
      const start=colors.length/4
      for(let j=0;j<=steps;j++){
        for(let k=0;k<sides;k++){
          const v=(.85+.29*cos(seed+k*2*PI/sides))*(1-.34*j/steps)
          const alpha=(fine ? .72 : .82)*(1-smoothstep(j/steps,.52,1))
          colors.push(.068*v,.031*v,.062*v,alpha)
          if(j<steps){
            const a=start+j*sides+k,b=a-k+(k+1)%sides
            indices.push(a,b,a+sides,b,b+sides,a+sides)
          }
        }
      }
      strands.push({seed,bias,width,reach:.91+.08*sin(1.57*seed),release:.19+.11*cos(seed)})
    }
    return {knots,curve,joints,tip,side,strands}
  })
  const geometry=new T.BufferGeometry()
  const pos=new T.Float32BufferAttribute(colors.length/4*3,3).setUsage(T.DynamicDrawUsage)
  geometry.setIndex(indices)
  geometry.setAttribute('position',pos)
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  const material=new T.MeshStandardMaterial({
    vertexColors:true,metalness:.14,roughness:.43,transparent:true,depthWrite:false,
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Kerrigan • loose ends'
  mesh.frustumCulled=false
  mesh.receiveShadow=true
  parent.add(mesh)

  const wind={}
  const forward=vec(),right=vec(),up=vec(),p=vec(),guide=vec(),prev=vec(),tangent=vec(),perp=vec()
  const normal=vec(),binormal=vec(),vertex=vec(),local=new T.Matrix4()
  return (t,camera,order,calm)=>{
    camera.getWorldDirection(forward)
    right.setFromMatrixColumn(camera.matrixWorld,0).normalize()
    up.setFromMatrixColumn(camera.matrixWorld,1).normalize()
    local.copy(parent.matrixWorld).invert()
    let index=0
    for(const {knots,curve,joints,tip,side,strands} of groups){
      for(let j=0;j<joints.length;j++)knots[j].setFromMatrixPosition(joints[j].matrixWorld)
      knots.at(-1).copy(tip).applyMatrix4(joints.at(-1).matrixWorld)
      for(const {seed,bias,width,reach,release} of strands){
        // Anchor inside the braid, then integrate tangents of fixed length.
        // Waves propagate independently and curl in different depth planes.
        const start=.155
        curve.getPoint(start,p)
        prev.copy(p)
        for(let j=0;j<=steps;j++){
          const u=j/steps,age=t-.57*u+.095*cos(seed)
          curve.getPoint(start+(reach-start)*Math.max(1,j)/steps,guide)
          tangent.subVectors(guide,prev)
          const length=tangent.length()
          tangent.normalize()
          // The guide already moves in the gust. Limit the additional
          // separation smoothly so the free ends cannot fold back on it.
          sampleHairWind(wind,age,order,calm,side,u)
          const free=smoothstep(u,release,.74)*wind.pressure/Math.sqrt(1+.115*wind.pressure**2)
          const wave=calm ? 0 : .56*sin(4.49*age+seed-6.3*u)+.17*cos(6.78*age+.81*seed-9.1*u)
          perp.crossVectors(forward,tangent).multiplyScalar(-side)
          tangent.addScaledVector(perp,free*(.91*bias+.86*wave))
            .addScaledVector(forward,free*(.24+.19*cos(seed)))
            .addScaledVector(right,.46*free*wind.across)
            .addScaledVector(up,free*(.16+.52*wind.lift)).normalize()
          if(j){
            p.addScaledVector(tangent,length)
            prev.copy(guide)
            normal.addScaledVector(tangent,-normal.dot(tangent)).normalize()
          }else normal.copy(perp).normalize()
          binormal.crossVectors(tangent,normal)
          // Fade before going subpixel. A thin opaque triangle otherwise
          // flickers on and off against the bright sky at normal lobby size.
          const radius=Math.max(.026,width*(1-.63*u**1.85))
          for(let k=0;k<sides;k++){
            const a=2*PI*k/sides+.6*u
            vertex.copy(p).addScaledVector(normal,radius*cos(a))
              .addScaledVector(binormal,.74*radius*sin(a)).applyMatrix4(local)
            pos.setXYZ(index++,vertex.x,vertex.y,vertex.z)
          }
        }
      }
    }
    pos.needsUpdate=true
    geometry.computeVertexNormals()
  }
}
