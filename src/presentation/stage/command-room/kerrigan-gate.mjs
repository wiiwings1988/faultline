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

// Split gate, in world space. The inner edges are staggered in depth so
// the right palm faces the near cheek while the left reaches the far cheek.
export function createGate(root,map){
  const plates=new Shell(),cables=new Shell(),lights=new Shell()
  const graphite=[.64,.73,.85],edge=[1.15,1.24,1.39],dark=[.33,.37,.54]
  for(const s of [-1,1]){
    const z=s<0?-.27:-5.22
    const points=rows=>spine(rows.map(([x,y,d])=>[s*(x+(s<0?.46:.85)),y,z+d]))
    const cheek=points([[15,-6,-4],[13.4,4,-2],[11.8,12,-.86],[11,19,0],[10.6,23,-.04],[13.4,32,-.9],[21.5,46,-1]])
    plates.add(cheek,t=>2.25+.35*sin(t*5.3)+.17*cos(t*16),.81,graphite,70,22,.071,.16)
    // Overlapping armour pods behind the jamb and the inset vent cavity.
    for(let j=0;j<4;j++){
      const x=12.6+4.1*j
      const path=points([[x+4,-8,-3],[x+2,5,-2],[x+.8,12,-2.4],[x,19,-3.8],[x+1,29,-3],[x+6,41,-3.9]])
      plates.add(path,t=>3.82+.8*sin(t*6+j),.88,j%2?dark:graphite,42,14,.17,-.3)
    }
    for(let j=0;j<5;j++){
      const y=j*7.4-4.3, x=11.1+.009*(y-18)**2
      const blade=points([[x+1.8,y,-.1],[x+.48,y+2,.9],[x-.85,y+5,1.2],[x-.48,y+8,.89],[x+1.65,y+11,-.9]])
      plates.add(blade,t=>.025+1.69*sin(PI*t)**.72*(1-.5*t),.77,j%2?graphite:edge,24,12,.135,.84)
    }
    const inner=points([[13,-4,0],[10.9,5,.2],[9.5,11,.48],[8.87,16,1],[8.75,19,1.28],[8.33,22.2,1.25],[9.24,25,.83],[12.5,34,-.47]])
    plates.add(inner,t=>.29+.27*sin(PI*t)+.062*sin(t*54),.87,edge,78,12,.07,.14)
    for(let j=0;j<3;j++){
      const x=13.6+1.1*j
      const pipe=points([[x+1,-2,.67],[x-.85,8,2.08],[x-1.36,13,2.4],[x-.47,18,2.34],[x-1.58,24,1.67],[x+1,35,1]])
      cables.add(pipe,t=>.27+.042*cos(t*190),.78,j===1?edge:dark,78,8,.1)
    }
    // Deep cowl around each blue vent. Bars recede into the housing.
    for(const y of [9.4,16.05,24.9]){
      const x=11.32+.007*(y-17)**2
      plates.add(points([[x+1.8,y-1.4,1.9],[x+1.6,y+.93,1.83],[x+.87,y+2,1.62],[x-1.2,y+2.16,1.41]]),
        t=>.13+.43*sin(t*PI),.8,graphite,16,9)
      for(let i=0;i<5;i++){
        const h=y+(i-2)*.38
        const arc=points([[x-.98,h-.24,1.54],[x-.14,h,1.98],[x+.98,h+.16,2.12]])
        plates.add(arc,t=>.142+.044*sin(PI*t),.91,dark,10,6)
        lights.add(points([[x-.92,h-.21,1.73],[x-.14,h+.025,2.18],[x+.78,h+.15,2.27]]),
          t=>.013+(.029+.014*cos(i*1.31))*sin(PI*t),1,[.026,.5,1.04],10,5)
      }
    }
  }
  plates.mount(root,shellFinish(map),true).name='Breach • overlapping carapace'
  cables.mount(root,new T.MeshStandardMaterial({color:0x36435d,map,metalness:.57,roughness:.36,vertexColors:true}))
  const glow=new T.MeshBasicMaterial({vertexColors:true})
  lights.mount(root,glow)
  const cold=[]
  for(const s of [-1,1]){
    const lamp=new T.PointLight(0x43afff,24,11,1.75)
    lamp.position.set(10.78*s,14.83,s<0?5.6:1.35)
    cold.push(lamp);root.add(lamp)
  }
  return (t,order)=>{
    const w=.73+.1*sin(1.38*t)+.04*cos(t*4.78)+.32*order
    glow.color.setScalar(w)
    for(const lamp of cold)lamp.intensity=17*w
  }
}
