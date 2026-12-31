import * as T from 'three'

const {sin,cos,PI}=Math
const vec=()=>new T.Vector3()

// Tapered flyaways follow the skinned ponytail's actual joint positions.
// The free ends follow the gust later than the thicker locks underneath.
export function flyaways(scene,tail,tip,flowX=1,extension=2.15,size=1){
  const steps=24,sides=5,count=Math.ceil(16*size)
  const positions=new T.BufferAttribute(new Float32Array((steps+1)*sides*count*3),3)
    .setUsage(T.DynamicDrawUsage)
  const indices=[],colors=[]
  const strands=Array.from({length:count},(_,i)=>{
    const phase=i*2.39996
    const color=new T.Color([0x20192f,0x100f20,0x2b243d,0x191624][i%4])
    for(let j=0;j<=steps;j++)for(let k=0;k<sides;k++){
      const a=(i*(steps+1)+j)*sides+k,b=a-k+(k+1)%sides
      colors.push(color.r,color.g,color.b)
      if(j<steps)indices.push(a,b,a+sides,b,b+sides,a+sides)
    }
    return {phase,width:i%4===0 ? .092 : .034+.019*cos(i),reach:.77+.22*sin(phase*1.47)}
  })
  const geometry=new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position',positions)
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({
    vertexColors:true,roughness:.48,side:T.DoubleSide,
  }))
  mesh.castShadow=mesh.receiveShadow=true
  mesh.frustumCulled=false
  scene.add(mesh)
  const points=Array.from({length:tail.length+1},vec)
  const curve=new T.CatmullRomCurve3(points)
  const centre=vec(),direction=vec(),side=vec(),normal=vec()
  const front=new T.Vector3(0,0,1)
  return t=>{
    // Start within the bound hair, just past its fixed root.
    for(let i=1;i<tail.length;i++)tail[i].getWorldPosition(points[i-1])
    tail[tail.length-1].localToWorld(points[tail.length-1].copy(tip))
    points[tail.length].copy(points[tail.length-1]).addScaledVector(
      direction.set(flowX,.11+.21*sin(2.62*t),-.07).normalize(),extension)
    let index=0
    for(const {phase,width,reach} of strands){
      for(let j=0;j<=steps;j++){
        const u=j/steps,age=t-.68*u,spread=T.MathUtils.smoothstep(u,0,.39)
        curve.getPoint(u*reach,centre)
        curve.getTangent(u*reach,direction)
        side.crossVectors(front,direction).normalize()
        normal.crossVectors(direction,side)
        const fan=size*spread*(.45+1.03*u)
        centre.addScaledVector(side,fan*(sin(phase)+.39*sin(4.2*age+phase-3.8*u)))
          .addScaledVector(normal,fan*.68*cos(phase+.45*sin(age*3.1-4*u)))
        const r=size*width*(1-u**1.65)
        for(let k=0;k<sides;k++){
          const a=2*PI*k/sides+.31*phase
          const dy=r*cos(a),dz=r*.69*sin(a)
          positions.setXYZ(index++,centre.x+dy*side.x+dz*normal.x,
            centre.y+dy*side.y+dz*normal.y,centre.z+dy*side.z+dz*normal.z)
        }
      }
    }
    positions.needsUpdate=true
    geometry.computeVertexNormals()
  }
}
