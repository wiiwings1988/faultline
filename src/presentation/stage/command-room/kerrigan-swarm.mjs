// PLACEHOLDER_SC2. Independent instances of the battle packs. There is no
// world, pathfinding or simulation in this presentation-only formation.
import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {smoothstep as ramp,texture,uniform,uv,vec3} from 'three/tsl'
import {createLightning} from './kerrigan-lightning.mjs'
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js'

const {sin,cos,PI,hypot}=Math
const {smoothstep}=T.MathUtils

// The sole distant painting contains clouds and light only. The cylinder
// surrounds the whole orbit; foreground silhouettes are all scene geometry.
function horizon(root,sky,radius,radiance){
  const g=new T.PlaneGeometry(1,1,156,10),{position,uv:coords}=g.attributes
  for(let i=0;i<position.count;i++){
    const a=position.getX(i)*3.92,y=position.getY(i)
    position.setXYZ(i,radius*sin(a),30+85*y,-radius*cos(a))
    coords.setXY(i,.5+a/1.66,.5+y*1.24)
  }
  sky.wrapS=sky.wrapT=T.MirroredRepeatWrapping
  sky.needsUpdate=true
  const m=new MeshBasicNodeMaterial({map:sky,fog:false,side:T.DoubleSide})
  const light=uniform(1)
  const skyColor=texture(sky)
  const glow=ramp(.02,.42,uv().y).oneMinus().mul(light)
  const silver=skyColor.rgb.mul(.85).add(vec3(.21,.31,.65)).mul(radiance)
  m.colorNode=skyColor.rgb.mul(.66).add(vec3(.92,.39,.076).mul(glow)).add(silver)
  const wall=new T.Mesh(g,m)
  wall.renderOrder=-10
  root.add(wall)
  return t=>{light.value=.87+.08*sin(2.84*t)+.05*sin(6.21*t)}
}

function ridgeHeight(x,z){
  const r=hypot(x,z)
  const shelf=smoothstep(r,5,14)*(1-smoothstep(z,-7,4))
  return -1.6+shelf*(5.8+.27*sin(x*.7+z*.24)+.21*sin(.55*z-.38*x)+.13*cos(1.8*x+.57*z))
}

// One basalt shelf with a radial drop at the back, not a horizon plane.
function ridge(root,map){
  const g=new T.PlaneGeometry(76,54,164,108)
  const {position,uv}=g.attributes, rgb=[]
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=-position.getY(i)-12
    const rough=.13*sin(4.8*x+3.6*z)*cos(1.25*z-1.3*x)+.071*cos(9*x+z)
    const r=hypot(x,z)
    const y=ridgeHeight(x,z)+rough-6*smoothstep(r,31,39)
    position.setXYZ(i,x,y,z)
    uv.setXY(i,x*.115,z*.11)
    const value=.25+.37*(.5+.5*sin(.52*x+1.45*z))+.11*sin(7*x-3*z)
    rgb.push(value*.54,value*.22,value*.24)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  const shelf=new T.Mesh(g,new T.MeshStandardMaterial({map,vertexColors:true,metalness:.88,roughness:.93,envMapIntensity:.06}))
  shelf.receiveShadow=true
  root.add(shelf)
  const rocks=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({
    map,color:0x5c3225,metalness:.82,roughness:.98,envMapIntensity:.06}),184)
  const dummy=new T.Object3D()
  const seed=i=>T.MathUtils.euclideanModulo(sin(i*141.27+13)*42562,1)
  for(let i=0;i<rocks.count;i++){
    const r=11+seed(i)*20,a=(seed(i+192)-.5)*PI*1.17
    const x=sin(a)*r,z=-cos(a)*r,k=.17+.87*seed(i+410)**3
    dummy.position.set(x,ridgeHeight(x,z)-.15,z)
    dummy.scale.set(1.26*k,.32*k+.18,k)
    dummy.rotation.set(.13,i*1.2,.36*cos(i))
    dummy.updateMatrix()
    rocks.setMatrixAt(i,dummy.matrix)
  }
  rocks.receiveShadow=true
  root.add(rocks)
}

// Compute scale and ground from a live rig once per species. Do not use the
// bind box for the folded hydralisk tail or for the elevated flight root.
function species(asset,air){
  const source=cloneRig(asset.scene)
  const idle=T.AnimationClip.findByName(asset.animations,'Stand')
  const variation=T.AnimationClip.findByName(asset.animations,'Stand 01')??T.AnimationClip.findByName(asset.animations,'Stand 02')
  const measure=new T.AnimationMixer(source)
  measure.clipAction(idle).play()
  measure.update(0)
  source.updateMatrixWorld(true)
  const bounds=new T.Box3(),v=new T.Vector3()
  source.traverse(mesh=>{
    if(!mesh.isMesh)return
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      bounds.expandByPoint(mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld))
    }
    const m=mesh.material=mesh.material.clone()
    m.metalness=.03
    m.roughness=.88
    m.envMapIntensity=.085
    m.emissiveIntensity=.23
    m.color.setRGB(air?.12:.2,.115,.14)
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=!air
  })
  const center=bounds.getCenter(new T.Vector3())
  const size=bounds.getSize(new T.Vector3())
  const extent=air?size.x:size.y
  const pivot=new T.Vector3(center.x,air?center.y:bounds.min.y,center.z)
  measure.stopAllAction()
  measure.uncacheRoot(source)
  return {source,pivot,extent,idle,variation}
}

function formation(root,library,mixers){
  const kinds={
    z:species(library.zergling,false),h:species(library.hydralisk,false),
    m:species(library.mutalisk,true),
  }
  const moves=[]
  function place(id,x,z,size,yaw,altitude){
    const {source,pivot,extent,idle,variation}=kinds[id]
    const model=cloneRig(source), mount=new T.Group()
    const scale=size/extent
    mount.name='Swarm • '+({z:'Zergling',h:'Hydralisk',m:'Mutalisk'})[id]
    mount.add(model)
    root.add(mount)
    mount.scale.setScalar(scale)
    model.position.copy(pivot).negate()
    mount.rotation.y=yaw
    const air=altitude!==undefined
    mount.position.set(x,air?altitude:ridgeHeight(x,z)-.105,z)
    const phase=moves.length*2.39996
    const mixer=new T.AnimationMixer(model)
    mixers.push(mixer)
    const clip=variation&&moves.length%3===1&&!air?variation:idle
    const action=mixer.clipAction(clip).play()
    moves.push(t=>{
      action.time=(t*(.83+.13*sin(phase))+phase)%clip.duration
      mixer.update(0)
      if(air){
        mount.position.set(x+.94*sin(.53*t+phase),altitude+.48*sin(1.41*t+phase),z+1.55*cos(.53*t+phase))
        mount.rotation.set(.035*cos(1.41*t+phase),yaw+.21*cos(.53*t+phase),.13*sin(t*.8+phase))
      }
    })
  }
  // Leave the middle lane below the queen open. The outer ranks come
  // into view during a drag instead of sliding along with the camera.
  for(const [id,x,z,h,yaw] of [
    ['z',-4.65,-13.8,3.32,.51],['z',4.67,-13.5,3.45,-.78],
    ['h',-7.8,-17.4,5.28,.48],['h',8.15,-18.8,5.95,-.67],
    ['z',-3.45,-20.2,2.18,.26],['z',4,-21,2.45,-.43],
    ['z',-7.5,-24.6,2.61,.2],['z',7.7,-26.6,2.73,-.1],
    ['h',-14.5,-21,5.45,.79],['h',14.4,-20.8,5.2,-.72],
    ['z',-14,-12,3.12,.71],['z',14.9,-12.2,2.91,-.94],
    ['z',-19,-15.4,2.68,.89],['z',18.8,-15.3,3.4,-1.13],
  ])place(id,x,z,h,yaw)
  place('m',6.46,-25,3.58,-.47,30.35)
  place('m',4.36,-36,2.28,-.14,30.35)
  place('m',-24.5,-34,4.5,.72,28.3)
  place('m',25,-28,4.1,-.88,25.8)
  // Materials are shared by all instances. Only the per-instance
  // skeletons of the visible formation need a bone texture.
  return t=>{for(const move of moves)move(t)}
}

// Hot fragments in the volume between the far ridge and the gate. A single
// instanced draw, with independent lift, crosswind and cooling per fragment.
function ash(root){
  const n=210,seed=i=>T.MathUtils.euclideanModulo(sin(i*173.75+12.42)*49382,1)
  const g=new T.OctahedronGeometry(1)
  const m=new T.MeshBasicMaterial({blending:T.AdditiveBlending,depthWrite:false,transparent:true})
  const cloud=new T.InstancedMesh(g,m,n),dummy=new T.Object3D(),color=new T.Color()
  cloud.frustumCulled=false
  cloud.renderOrder=2
  root.add(cloud)
  const points=Array.from({length:n},(_,i)=>({
    x:(seed(i)-.5)*48,z:-8-seed(i+251)*27,start:seed(i+516),rate:.17+seed(i+798)*.26,
    height:4+seed(i+1017)**2*13,size:.009+.022*seed(i+1253),
  }))
  return t=>{
    for(let i=0;i<n;i++){
      const {x,z,start,rate,height,size}=points[i]
      const age=(start+t*rate)%1
      dummy.position.set(x-3*age+.66*sin(5*age+i),3.6+height*age,z+.92*age)
      dummy.rotation.z=.39+.42*sin(i+age*4)
      dummy.scale.set(size,size*(1.7+height*.11),size)
      dummy.updateMatrix()
      cloud.setMatrixAt(i,dummy.matrix)
      color.setRGB(2.45,.74+.14*sin(i),.19).multiplyScalar(sin(age*PI)**.7)
      cloud.setColorAt(i,color)
    }
    cloud.instanceMatrix.needsUpdate=cloud.instanceColor.needsUpdate=true
  }
}

export function createSwarm(root,sky,library,mixers){
  const radius=101
  const storm=createLightning(root,ridgeHeight,radius)
  const fire=horizon(root,sky,radius,storm.radiance),embers=ash(root)
  ridge(root,library.chitin)
  const animate=formation(root,library,mixers)
  const flare=new T.PointLight(0xffad52,440,45,1.6)
  flare.position.set(0,7,-29)
  root.add(flare)
  return (t,order,camera)=>{
    storm.update(t,camera)
    animate(t)
    fire(t)
    embers(t)
    flare.intensity=440+38*sin(t*3.2)+24*cos(t*8.1)+130*order
  }
}
