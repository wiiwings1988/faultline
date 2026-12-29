import * as T from 'three'
import {seaWind} from './haven-motion.mjs'
const {sin,cos,PI}=Math
const up=new T.Vector3(0,1,0)

// Hjai's crystal joint is at the socket. Locate the outermost crystal vertex
// in that joint's own frame so frost never lags behind the rotating staff.
function crystalEnd(mesh,bone){
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes
  const joint=mesh.skeleton.bones.indexOf(bone)
  const tip=new T.Vector3(),p=new T.Vector3()
  for(let i=0;i<position.count;i++){
    for(let k=0;k<4;k++){
      if(skinIndex.getComponent(i,k)!==joint||skinWeight.getComponent(i,k)<.5)continue
      p.fromBufferAttribute(position,i).applyMatrix4(mesh.skeleton.boneInverses[joint])
      if(p.lengthSq()>tip.lengthSq())tip.copy(p)
    }
  }
  if(tip.lengthSq()<.01)throw Error('整备法杖缺少水晶顶点')
  return tip
}

function spiral(turns,offset,width) {
  const positions=[],colors=[],indices=[]
  for(let i=0;i<=68;i++){
    const f=i/68,a=offset+turns*PI*2*f
    const r=(.8+.48*sin(f*PI))*(1-.63*f**3)
    const band=width*sin(PI*f)**.88
    for(let k=0;k<3;k++){
      positions.push(cos(a)*r,f*5.9-.46+(k-1)*band,sin(a)*r)
      colors.push(...(k===1?[.41,1.85,2.75]:[0,.062,.18]))
      const j=i*3+k
      if(k<2 && i<68) indices.push(j,j+1,j+3,j+1,j+4,j+3)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,
    depthWrite:false,transparent:true,opacity:.67,blending:T.AdditiveBlending}))
}

export function frostCrown(scene,rig,map) {
  const crystal=rig.root.getObjectByName('weapon_01_crystal_bind_jnt')
  const staff=rig.meshes.find(n=>n.name.includes('weapon_geo'))
  if(!crystal||!staff) throw Error('吉安娜整备模型缺少法杖水晶挂点')
  const end=crystalEnd(staff,crystal)
  const socket=new T.Group(),tip=new T.Vector3(),axis=new T.Vector3()
  const light=new T.PointLight(0x46dfff,40,13,1.82)
  const ribbons=[spiral(1.12,0,.105),spiral(1.34,PI,.067)]
  const ice=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshStandardMaterial({
    color:0x6de4ff,metalness:.08,roughness:.19,flatShading:true,emissive:0x1476a7,
  }),13)
  const obj=new T.Object3D()
  for(let i=0;i<ice.count;i++){
    const a=i*2.4
    const size=.54+.48*(.5+.5*sin(i*4.51))
    obj.position.set(.76*cos(a),size*.56-.19,.76*sin(a))
    obj.scale.set(.13+.075*cos(a*2),size,.17)
    obj.rotation.set(.49*sin(a),a,-.49*cos(a))
    obj.updateMatrix()
    ice.setMatrixAt(i,obj.matrix)
  }
  socket.add(ice,...ribbons)
  scene.add(socket,light)
  const glow=[]
  for(let i=0;i<4;i++){
    const halo=new T.Sprite(new T.SpriteMaterial({map,color:i===3?0x6cefff:0x18bbff,
      depthWrite:false,blending:T.AdditiveBlending,transparent:true,fog:false}))
    halo.position.y=i*1.48
    halo.renderOrder=6
    socket.add(halo)
    glow.push(halo)
  }
  const mist=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map,color:0xa9f4ff,transparent:true,opacity:.25,depthWrite:false,blending:T.AdditiveBlending,
  }),74)
  const flecks=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({
    color:0xc7fbff,transparent:true,opacity:.91,depthWrite:false,blending:T.AdditiveBlending,
  }),76)
  for(const layer of [mist,flecks]){
    layer.frustumCulled=false
    layer.renderOrder=5
    layer.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(layer)
  }
  return (t,{open})=>{
    crystal.getWorldPosition(socket.position)
    crystal.localToWorld(tip.copy(end))
    axis.subVectors(tip,socket.position)
    socket.scale.y=axis.length()/4.5
    socket.quaternion.setFromUnitVectors(up,axis.normalize())
    const beat=.5+.5*sin(t*3.36)
    light.position.lerpVectors(socket.position,tip,.56)
    light.intensity=36+open*17+beat*11
    staff.material.emissiveIntensity=2.75+beat*.85+open*.47
    ribbons[0].rotation.y=-1.78*t
    ribbons[1].rotation.y=-1.39*t
    for(let i=0;i<glow.length;i++){
      glow[i].scale.setScalar((i===3?3.5:5.3)+beat*.63)
      glow[i].material.opacity=.46+.15*open
    }
    // Rime slips down from the ferrule. Fine spray lifts off the point and
    // is advected across the harbour instead of spinning with the pedestal.
    for(const layer of [mist,flecks]){
      const fog=layer===mist
      for(let i=0;i<layer.count;i++){
        const q=(i*.618+t*(.45+.071*(i%7)))%1
        const spill=i%3===0,phase=i*2.399+q*4.2
        const w=seaWind(t-q*.65)
        const radius=.24+q*(fog?1.07:1.65)
        obj.position.lerpVectors(socket.position,tip,spill ? .05:(i*.371)%1)
        obj.position.x+=radius*cos(phase)+q*q*w.x*(fog?2.84:1.96)
        obj.position.y+=spill?-q*(2.6+i%4):q*(1.5+.41*(i%6))
        obj.position.z+=radius*sin(phase)+q*w.z
        const r=sin(q*PI)*(fog?1.15+1.48*q:.032+.011*(i%6))
        obj.rotation.set(fog?0:phase,fog?0:i,(spill?-1:1)*(.19+.36*q))
        obj.scale.set(r,r*(fog?1.74:2.5),r)
        obj.updateMatrix()
        layer.setMatrixAt(i,obj.matrix)
      }
      layer.instanceMatrix.needsUpdate=true
    }
  }
}
