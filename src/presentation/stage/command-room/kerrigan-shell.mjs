import * as T from 'three'

const {sin,cos,PI}=Math
const V=(x,y,z)=>new T.Vector3(x,y,z)
export const spine=points=>new T.CatmullRomCurve3(points.map(p=>V(...p)))

// Swept shells use parallel-transport cross sections. Share one draw per
// material, but keep independent volume, taper and ridge lines for each part.
export class Shell {
  points=[];colors=[];uv=[];indices=[]
  add(curve,width,depth,tint,steps=30,sides=12,flute=.075,twist=.35){
    const start=this.points.length/3
    let x=V(0,0,1)
    const len=curve.getLength()
    for(let i=0;i<=steps;i++){
      const t=i/steps,c=curve.getPointAt(t),axis=curve.getTangentAt(t)
      if(Math.abs(x.dot(axis))>.995)x=V(1,0,0)
      x=x.clone().addScaledVector(axis,-x.dot(axis)).normalize()
      const y=axis.clone().cross(x)
      const radius=width(t)
      for(let j=0;j<=sides;j++){
        const a=2*PI*j/sides
        const ridge=1+flute*cos(4*a+t*twist)+.034*cos(7*a-t*3)
        const angle=a+t*twist
        const p=c.clone().addScaledVector(x,depth*radius*ridge*cos(angle))
          .addScaledVector(y,radius*ridge*sin(angle))
        this.points.push(p.x,p.y,p.z)
        const v=(.79+.21*cos(4*a+t*twist))*(1+.11*cos(t*25))
        this.colors.push(tint[0]*v,tint[1]*v,tint[2]*v)
        this.uv.push(2*j/sides+.09*sin(t*4),t*len/7+start*.003)
        const k=start+i*(sides+1)+j
        if(i&&j)this.indices.push(k-sides-2,k-sides-1,k-1,k-1,k-sides-1,k)
      }
    }
    const last=start+steps*(sides+1)
    for(let j=1;j<sides-1;j++){
      this.indices.push(start,start+j+1,start+j,last,last+j,last+j+1)
    }
  }
  mount(parent,material,cast=false){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    const mesh=new T.Mesh(g,material)
    mesh.castShadow=cast
    mesh.receiveShadow=true
    parent.add(mesh)
    return mesh
  }
}

export function shellFinish(map){
  return new T.MeshPhysicalMaterial({
    map,vertexColors:true,metalness:.58,roughness:.6,clearcoat:.12,clearcoatRoughness:.41,
    bumpMap:map,bumpScale:.09,envMapIntensity:.12,side:T.FrontSide,
  })
}
