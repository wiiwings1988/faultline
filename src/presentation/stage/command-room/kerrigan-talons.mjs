import * as T from 'three'
import {Shell,shellFinish,spine} from './kerrigan-shell.mjs'

const {sin,cos,PI}=Math
const {smoothstep}=T.MathUtils
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

// These are the long forward scythes in the painting. The roots are driven
// by the actual two wing knuckles. Their tips reach well in front of the
// hands, so the inner edge occludes different parts of the set on orbit.
function talons(root,rig,side,materials,threads){
  const s=side==='R'?-1:1
  const anchor=rig.getObjectByName('KRI_wing_03_'+side+'_SkinPoint')
  anchor.updateWorldMatrix(true,false)
  const pivot=anchor.getWorldPosition(V())
  const start=anchor.getWorldQuaternion(new T.Quaternion()).invert()
  const carrier=new T.Group(), cluster=new T.Group()
  carrier.name='Queen • forward sickles '+side
  carrier.position.copy(pivot)
  root.add(carrier)
  cluster.position.copy(pivot).negate()
  carrier.add(cluster)
  const bone=new Shell(),rim=new Shell(),pulse=new Shell(),film=new Shell()
  const path=rows=>spine(rows.map(([x,y,z])=>[x*s,y,z]))
  const arm=path([[pivot.x*s,pivot.y,pivot.z],[13.1,28.7,6.2],[15.32,23.1,7.1],
    [14.42,19.7,7.4],[13.54,17.1,7.96]])
  const width=t=>.57+.49*sin(PI*t)+.14*cos(21*t)
  bone.add(arm,width,.84,[.61,.31,.72],48,14,.15,1)
  for(let i=0;i<5;i++){
    const u=.34+i*.118
    const a=arm.getPointAt(u),b=arm.getPointAt(u+.044),c=arm.getPointAt(u+.14)
    const joint=new T.CatmullRomCurve3([a,b,c])
    bone.add(joint,t=>width(u)*(.57+.8*sin(PI*t**.68)**.76),.96,[.89,.54,1.14],16,12,.15,-.52)
  }
  const main=path([[13.81,18.22,7.6],[13.28,16.84,8.02],[11.72,15.26,8.63],
    ...(s<0?[[9.31,13.7,9.5],[7.3,10.21,10.05],[4.94,5.47,10.51]]:
      [[9.94,12.18,9.65],[7.47,10.23,10.25],[4.79,8.78,10.78]])])
  const lower=path([[14.48,20.3,7.15],[15.23,16.78,7.59],[14.08,12.88,8.55],
    [11.72,9.82,9.84],[8.78,7.6,10.46],[s<0?5.07:4.6,s<0?4.14:4.5,11.34]])
  const top=path([[15.05,23.1,7.15],[15.18,20.67,8.3],[14.24,18.5,9.37],
    [12.44,17.3,10.1],[10.06,16.9,10.45]])
  for(const [i,blade] of [main,lower,top].entries()){
    const k=[1,.81,.57][i]
    const w=t=>k*(.009+(1-t)**.93*(.97+.2*sin(PI*t)+.08*sin(t*PI*4))*(.3+.7*smoothstep(t,0,.105)))
    bone.add(blade,w,.68,[.59,.27,.93],51,20,.156,.42)
    // Run a honed edge and recessed violet channels down the blade, with
    // the grooves ending before the point rather than converging to a dot.
    const rail=(offset,lift,end)=>new T.CatmullRomCurve3(Array.from({length:22},(_,j)=>{
      const t=end*j/21,p=blade.getPointAt(t),a=blade.getTangentAt(t)
      p.x+=s*a.y*w(t)*offset
      p.y-=s*a.x*w(t)*offset
      p.z+=w(t)*lift
      return p
    }))
    rim.add(rail(-.88,.15,.999),t=>.005+.049*k*(1-t),.82,[.97,.94,1],36,6,.07,0)
    pulse.add(rail(.14,.665,.83),t=>.007+.05*k*(1-t)*(.56+.44*cos(36*t)),1,[.42,.08,1],43,6,.04,0)
    film.add(rail(-.67,.47,.97),t=>.012+.09*(1-t)*(.67+.28*sin(38*t)),.86,[.85,1,1],42,8,.06,0)
  }
  bone.mount(cluster,materials.shell,true)
  rim.mount(cluster,materials.edge)
  pulse.mount(cluster,materials.channel)
  film.mount(cluster,materials.wet)
  // Mark points on the blade surface itself, in its native neutral frame.
  // Start a little inside the shell. Its depth surface trims the wide
  // meniscus, so the attachment wraps around the blade at grazing angles.
  const on=(curve,t,dy,dz)=>curve.getPointAt(t).add(V(0,dy*.5,dz*.38))
  threads.push(
    {cluster,a:on(top,.54,-.13,.14),b:on(main,.138,.24,.56),sag:.43},
    {cluster,a:on(top,.73,-.09,.1),b:on(main,.224,.26,.44),sag:.22},
    {cluster,a:on(main,.41,-.32,.24),b:on(lower,.48,.28,.26),sag:.51},
    {cluster,a:on(main,.44,-.31,.26),b:on(lower,.5,.32,.22),sag:.29},
    {cluster,a:on(main,.67,-.14,.15),b:on(lower,.72,.16,.19),sag:.39},
    {cluster,a:on(main,.73,-.13,.12),b:on(lower,.73,.18,.15),sag:.31},
    {cluster,a:on(main,.86,-.064,.058),length:s<0?1.53:2.18},
    {cluster,a:on(main,.79,-.09,.076),length:s<0?.84:1.19},
    {cluster,a:on(main,.55,-.28,.2),length:.89},
    {cluster,a:on(top,.91,-.03,.03),length:1.45},
    {cluster,a:on(lower,.69,-.16,.11),length:1.2},
  )
  const relative=new T.Quaternion()
  return (t,order)=>{
    anchor.updateWorldMatrix(true,false)
    anchor.getWorldPosition(carrier.position)
    anchor.getWorldQuaternion(relative).multiply(start)
    // A secondary elbow damps the motion transferred from the long lever.
    carrier.quaternion.identity().slerp(relative,.17)
    carrier.rotateZ(s*(.008*sin(1.26*t+s*.55)+.032*order))
    carrier.updateMatrixWorld(true)
  }
}

// One dynamic tube mesh for both sides. Surface tension thickens the ends;
// threads sag along gravity. Free drops retain their release point and the
// blade's velocity at detachment, never the subsequent motion of the parent.
function mucus(root,threads,material){
  const rings=24,n=8,count=threads.length*(rings+1)*n
  const g=new T.BufferGeometry(),idx=[]
  const pos=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  const rgb=new T.BufferAttribute(new Float32Array(count*3),3)
  for(let i=0;i<threads.length;i++){
    const link=threads[i]
    link.last=V();link.origin=V();link.velocity=V()
    for(let j=0;j<=rings;j++)for(let k=0;k<n;k++){
      const row=(i*(rings+1)+j)*n, x=row+k,y=row+(k+1)%n
      rgb.setXYZ(x,.72,.97,1)
      if(j)idx.push(x-n,y-n,x,x,y-n,y)
    }
  }
  g.setAttribute('position',pos);g.setAttribute('color',rgb);g.setIndex(idx)
  const mesh=new T.Mesh(g,material)
  mesh.name='Mucus • suspended threads'
  mesh.frustumCulled=false
  mesh.renderOrder=5
  const bead=new T.InstancedMesh(new T.SphereGeometry(1,10,8),material.clone(),threads.length*2)
  bead.count=threads.length
  bead.material.vertexColors=false
  bead.frustumCulled=false
  bead.renderOrder=6
  root.add(mesh,bead)
  const point=V(),first=V(),end=V(),normal=V(),binormal=V(),tangent=V(),q=V(),dummy=new T.Object3D()
  let previous
  return t=>{
    const dt=t-previous
    const continuous=dt>0&&dt<.15
    previous=t
    let falling=threads.length
    for(let i=0;i<threads.length;i++){
      const link=threads[i],m=link.cluster.matrixWorld
      first.copy(link.a).applyMatrix4(m)
      const cycle=2.7+.33*(i%5),phase=(t+i*1.419)%cycle
      const stretch=smoothstep(phase,.02,cycle-.14)
      const release=phase>=cycle-.14
      const retract=smoothstep(phase,cycle-.14,cycle)
      if(link.b)end.copy(link.b).applyMatrix4(m)
      else end.copy(first).add(q.set(.09*sin(t*2+i),-link.length*(.28+.72*(stretch-retract)),.078*cos(t+i)))
      const sag=link.sag??0
      const sw=.055*sin(t*1.7+i)
      for(let j=0;j<=rings;j++){
        const u=j/rings,f=4*u*(1-u)
        point.lerpVectors(first,end,u)
        point.x+=sw*f;point.y-=sag*f
        tangent.subVectors(end,first)
        tangent.y-=4*sag*(1-2*u)
        tangent.x+=4*sw*(1-2*u)
        tangent.normalize()
        normal.set(tangent.y,-tangent.x,0).normalize()
        binormal.crossVectors(tangent,normal)
        const radius=link.b?.016+.149*(1-f)**2.8+.009*(1+sin(12*u+i)):
          .018+.113*(1-u)**5+.048*(stretch-retract)*smoothstep(u,.79,1)
        for(let k=0;k<n;k++){
          const a=2*PI*k/n
          q.copy(point).addScaledVector(normal,radius*cos(a)).addScaledVector(binormal,radius*sin(a))
          pos.setXYZ((i*(rings+1)+j)*n+k,q.x,q.y,q.z)
        }
      }
      // A hanging bead necks down, separates and accelerates.
      if(link.b){
        dummy.position.lerpVectors(first,end,.5)
        dummy.position.y-=sag
        dummy.position.x+=sw
        dummy.scale.set(.044,.079,.044)
      }else{
        if(!continuous)link.released=undefined
        if(continuous&&release&&!link.inNeck){
          link.origin.copy(link.last)
          link.velocity.subVectors(first,link.lastAnchor).divideScalar(dt).clampLength(0,2)
          link.released=t
        }
        const age=t-link.released
        if(age>=0&&age<1.35){
          dummy.position.copy(link.origin).addScaledVector(link.velocity,age)
          dummy.position.y-=12.5*age*age
          dummy.scale.set(.089,.16+.068*age,.089)
          dummy.updateMatrix()
          bead.setMatrixAt(falling++,dummy.matrix)
        }
        dummy.position.copy(end)
        const k=.034+.066*(stretch-retract)
        dummy.scale.set(k,k*(1.31+.49*(stretch-retract)),k)
        link.last.copy(end)
        link.lastAnchor??=V()
        link.lastAnchor.copy(first)
        link.inNeck=release
      }
      dummy.updateMatrix()
      bead.setMatrixAt(i,dummy.matrix)
    }
    bead.count=falling
    pos.needsUpdate=true
    g.computeVertexNormals()
    bead.instanceMatrix.needsUpdate=true
  }
}

export function createTalons(root,rig,map){
  const shell=shellFinish(map)
  shell.clearcoat=.37
  shell.clearcoatRoughness=.21
  shell.roughness=.4
  const materials={
    shell,
    edge:new T.MeshStandardMaterial({color:0x74677a,metalness:.53,roughness:.28,vertexColors:true}),
    channel:new T.MeshBasicMaterial({vertexColors:true}),
    wet:new T.MeshPhysicalMaterial({color:0x8da5a7,vertexColors:true,transparent:true,
      opacity:.48,depthWrite:false,side:T.DoubleSide,roughness:.15,metalness:.25,ior:1.38,
      envMapIntensity:.86,clearcoat:1,clearcoatRoughness:.095,emissive:0x163331,emissiveIntensity:.38}),
  }
  const links=[]
  const arms=['R','L'].map(s=>talons(root,rig,s,materials,links))
  const update=mucus(root,links,materials.wet)
  return (t,order)=>{
    for(const move of arms)move(t,order)
    materials.channel.color.setScalar(.43+.18*sin(2.22*t)+.4*order)
    update(t)
  }
}
