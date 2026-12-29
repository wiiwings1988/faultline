// The socket's +X axis follows the outside of the left bracer. All dimensions
// are in model units and all effects inherit the arm, including during a drag.
import * as T from 'three'

const {sin,cos,PI}=Math
const length=.211
const glow={transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,toneMapped:false}

export function softLight(parent,texture,color,w,h,opacity,order=6){
  const material=new T.SpriteMaterial({...glow,map:texture,color,opacity})
  const light=new T.Sprite(material)
  light.scale.set(w,h,1)
  light.renderOrder=order
  parent.add(light)
  return light
}

// A faceted, solid lance, widest immediately above the emitter. The outer
// arrises are blue, the spine and the very tip burn white even over the sky.
function lance(){
  const vertices=[],colors=[],faces=[]
  const side=[.002,.08,.84],core=[.54,2.4,4.8],back=[.025,.65,2.2]
  for(const [x,r] of [[-.021,.004],[.006,.017],[.034,.020],[.113,.011],[.169,.005],[length,.00012]]){
    const top=vertices.length/3
    for(const [y,z,c] of [[1,0,side],[.16,.48,core],[-.16,.48,core],[-1,0,side],[0,-.48,back]]){
      vertices.push(x,y*r,z*r)
      colors.push(...(x===length?core:c))
    }
    if(top)for(let j=0;j<5;j++){
      const a=top+j,b=top+(j+1)%5
      faces.push(a-5,b-5,a,a,b-5,b)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(faces)
  return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false,toneMapped:false}))
}

// Narrow, branching bands of charge travel from the cuff to the point.
// Use mesh strips instead of wide lines so width is consistent on WebGPU.
function filaments(socket){
  const steps=28,count=8,faces=[],colors=[]
  const pos=new T.BufferAttribute(new Float32Array(count*(steps+1)*6),3).setUsage(T.DynamicDrawUsage)
  for(let j=0;j<count;j++){
    const color=j<2?[.25,1.27,3.4]:j<5?[.025,.57,2.1]:[.045,.31,1.35]
    for(let i=0;i<=steps;i++){
      colors.push(...color,...color)
      const k=2*(j*(steps+1)+i)
      if(i)faces.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',pos)
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(faces)
  const m=new T.MeshBasicMaterial({...glow,vertexColors:true,side:T.DoubleSide,forceSinglePass:true})
  const arcs=new T.Mesh(g,m)
  arcs.frustumCulled=false
  arcs.renderOrder=7
  socket.add(arcs)
  return (t,charge)=>{
    let k=0
    for(let j=0;j<count;j++){
      const side=j%2?1:-1,twist=j*2.39+t*(1.36+.17*j)
      const start=j<4?-.026:.016*(1+sin(t*2+j))
      const end=length*(j<2?1:.72+.19*cos(t*2.1+j))
      for(let i=0;i<=steps;i++){
        const u=i/steps,phase=twist+u*10
        const pulse=sin(u*17-t*12+j)
        const edge=(1-u)*(.012+.012*sin(PI*Math.min(1,u*2+.1)))
        const ripple=.0027*sin(phase*3-t*11)+.0017*cos(phase*8-t*21)
        const radius=edge*(1.08+.22*pulse)+(1-u)*ripple
        const y=side*radius*(j<2?1:cos(phase))
        const z=.011*(1-u)+radius*(j<2?.15:sin(phase)*.53)
        const x=start+(end-start)*u
        const w=(.00068+.00041*pulse)*(1.1-u)*charge
        pos.setXYZ(k++,x,y+w,z)
        pos.setXYZ(k++,x,y-w,z)
      }
    }
    pos.needsUpdate=true
    m.opacity=.76*charge
  }
}

export function armBlade(socket,texture){
  const blade=lance()
  socket.add(blade)
  const arcs=filaments(socket)
  const glowLine=softLight(socket,texture,0x157dff,.31,.079,.65)
  glowLine.position.set(.085,0,.012)
  const flare=softLight(socket,texture,0x46caff,.092,.084,.7)
  flare.position.set(.015,.001,.014)
  const spill=new T.PointLight(0x188dff,1.3,5,2)
  spill.position.set(.038,.003,.02)
  socket.add(spill)
  const p=new T.Vector3(),q=new T.Vector3()
  return (t,order,camera)=>{
    const charge=.96+.07*sin(8*t)+.046*sin(19*t)+.34*order
    blade.scale.set(1,.91+.095*charge,1)
    blade.material.color.setScalar(charge)
    arcs(t,charge)
    flare.material.opacity=.84*charge
    spill.intensity=1.75*charge
    // Project the blade tangent, so the soft corona turns with the wrist.
    socket.updateWorldMatrix(true,false)
    p.setFromMatrixPosition(socket.matrixWorld).project(camera)
    q.set(length,0,0).applyMatrix4(socket.matrixWorld).project(camera)
    glowLine.material.rotation=Math.atan2(q.y-p.y,(q.x-p.x)*camera.aspect)
    glowLine.material.opacity=.69*charge
  }
}
