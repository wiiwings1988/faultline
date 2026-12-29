// PLACEHOLDER_WC3. The original water elemental supplies the silhouette,
// face, arms and fingers. Only the surrounding breaker is procedural.
import * as T from 'three'
import {waveVolume} from './haven-volume.mjs'

const {sin,cos,atan2,hypot}=Math
const {smoothstep}=T.MathUtils
const attribute=(count,size)=>new T.BufferAttribute(new Float32Array(count*size),size)

// The same spiral flow coordinates run from the foot of the swell up
// over the shoulder. On the rig they're bound in the opening pose.
function current(uv,i,x,y,z){
  const angle=atan2(y-15,x+.3),radius=hypot(x+.3,y-15)
  uv.setXY(i,angle*1.63-z*.033,radius*.135-z*.092)
}

function swell(scene,finish){
  const {sweep,mesh}=waveVolume()
  sweep(2.4,[-9,-5,-31,2.35],[5,-3,-31,5.4],[14,2,-31,7.7],[16.5,11,-31,8.8])
  sweep(3.3,[16.5,10,-31,8.6],[16.7,18,-31,7.8],[14.4,23.6,-30,6.7],
    [10.3,27.7,-28.5,5.5],[5.3,29.8,-27,4.1],[.25,30.2,-25,3.03],[-3.6,29,-24,2.25],
    [-6.1,26.6,-24.7,1.1],[-6.3,24.3,-25.5,.18])
  sweep(1.52,[10.1,25.4,-29,3.4],[4.1,27.2,-26,2.3],[-.6,27.17,-24.8,1.44],[-3.4,25.5,-24.3,.27])
  sweep(1.7,[17,22,-30,4.5],[11,30.6,-29,2.7],[5,33.7,-28,1.15],[1,33.8,-27,.16])
  // Return current wraps around the lower vortex, beneath the forward arm.
  sweep(2.3,[-6,-4.5,-22,2.33],[3,-2.8,-21,3.65],[12,1,-22,4.62],[16,9,-24,5.2],[17,15,-26,5.4])
  sweep(1.4,[2,-2,-23,1.7],[10,3.45,-21,2.11],[12.4,7.1,-21.4,3.45],[15.8,12,-24,4.2])
  sweep(.94,[-5,-3.62,-21.44,1.39],[4.68,.32,-20.68,1.76],[7.24,2.33,-21.82,1.36],
    [7.42,4.63,-22,.9],[6.38,6.41,-22.18,.56],[4.72,7.11,-22.16,.15])
  const geometry=mesh()
  geometry.computeVertexNormals()
  const {position,normal}=geometry.attributes
  const n=position.count,uv=attribute(n,2),air=attribute(n,1)
  const deltas=[attribute(n,3),attribute(n,3),attribute(n,3)]
  const [surge,rollA,rollB]=deltas
  const crests=[]
  for(let i=0;i<n;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i)
    const upper=smoothstep(y,16,30)
    const lip=upper*(1-smoothstep(x,-4,9))
    const crown=smoothstep(y,25.9,32.6)*smoothstep(ny,-.24,.72)
    const foam=.055+.77*crown+.38*lip+.54*(1-smoothstep(y,-2,2))+.45*smoothstep(ny,.46,.99)
    air.setX(i,Math.min(1.12,foam))
    if((crown>.57&&x<12)||(lip>.57&&ny<.15))crests.push(i)
    current(uv,i,x,y,z)
    surge.setXYZ(i,-1.33*upper-.56*lip,.79*upper-.98*lip,1.49*upper)
    const phase=atan2(y-15,x+.3)*17+z*.68+hypot(x+.3,y-15)*1.52+.56*sin(2.1*x-.74*y+z)
    const amp=.14+.11*upper+.065*cos(y*1.6-z)
    const s=sin(phase)*amp,c=cos(phase)*amp
    rollA.setXYZ(i,nx*s,ny*s,nz*s)
    rollB.setXYZ(i,nx*c,ny*c,nz*c)
  }
  geometry.setAttribute('uv',uv)
  geometry.setAttribute('aeration',air)
  geometry.morphTargetsRelative=true
  geometry.morphAttributes.position=deltas
  const scratch=new T.BufferGeometry().setIndex(geometry.index)
  const moved=attribute(n,3)
  scratch.setAttribute('position',moved)
  geometry.morphAttributes.normal=deltas.map(delta=>{
    for(let i=0;i<moved.array.length;i++)moved.array[i]=position.array[i]+delta.array[i]
    scratch.computeVertexNormals()
    const normals=scratch.attributes.normal.clone()
    for(let i=0;i<normals.array.length;i++)normals.array[i]-=normal.array[i]
    return normals
  })
  const wave=new T.Mesh(geometry,finish('wave'))
  wave.frustumCulled=false
  wave.receiveShadow=true
  scene.add(wave)
  return {
    sample(u,out){return wave.getVertexPosition(crests[Math.floor(u*crests.length)],out)},
    update(t,lift){
      const blend=wave.morphTargetInfluences
      blend[0]=.48*sin(.91*t)+.78*lift-.28
      blend[1]=cos(t*2.65)
      blend[2]=-sin(t*2.65)
    },
  }
}

// The exported arm drivers are siblings, while the fingers are children
// of each hand. Rotate the drivers as a group about the real joint pivots.
function arm(root,side){
  const joint=name=>root.getObjectByName(side+'_'+name+'_bind_jnt')
  const bones=[joint('upr_arm'),joint('upr_arm_02'),joint('lwr_arm'),
    joint('lwr_arm_twist_01'),joint('lwr_arm_twist_02'),joint('bracelet'),
    root.getObjectByName(side==='R'?'bone_hand_right':'bone_hand_left')]
  const rest=bones.map(b=>({p:b.position.clone(),q:b.quaternion.clone()}))
  const rotation=new T.Quaternion(),angles=new T.Euler(0,0,0,'YXZ')
  function bend(start,pitch,yaw){
    const pivot=bones[start].position
    rotation.setFromEuler(angles.set(pitch,yaw,0,'YXZ'))
    for(let i=start;i<bones.length;i++){
      const b=bones[i]
      if(i!==start)b.position.sub(pivot).applyQuaternion(rotation).add(pivot)
      b.quaternion.premultiply(rotation)
    }
  }
  return {
    restore(){
      bones.forEach((b,i)=>{
        b.position.copy(rest[i].p)
        b.quaternion.copy(rest[i].q)
      })
    },
    pose(reach){
      bones.forEach((b,i)=>{
        rest[i].p.copy(b.position)
        rest[i].q.copy(b.quaternion)
      })
      if(side==='R')bend(0,-.47-.083*reach,-.36-.043*reach)
      else {
        bend(2,.22,-.76-.06*reach)
        bend(0,.45-.075*reach,-.28)
      }
    },
  }
}

function waterSkin(root,finish,resources){
  const point=new T.Vector3(),tips=[]
  let body
  root.traverse(node=>{
    if(!node.isMesh)return
    // The model's second transparent pass would cover the procedural
    // water with its original glossy shell. Keep the actual wrist meshes.
    if(node.name.includes('mainShell_geo')){
      node.visible=false
      return
    }
    const main=node.name.includes('main_geo')
    if(main)body=node
    const {position,normal}=node.geometry.attributes
    const n=position.count,uv=attribute(n,2),air=attribute(n,1),spirit=attribute(n,4)
    for(let i=0;i<n;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
      // The unit pack is authored at .375. Use bind-space coordinates for
      // the paired eye marks so they follow head turns and skinning.
      const across=Math.abs(x)
      const face=main?smoothstep(z,37.6,41.3)*smoothstep(y,62,66)*(1-smoothstep(y,71,76)):0
      const hand=smoothstep(across,33,52)
      const crest=smoothstep(y,78,98)
      const foam=.07+.64*crest+.28*hand+.42*smoothstep(normal.getY(i),.26,.94)+.56*(1-smoothstep(y,4,23))
      air.setX(i,Math.min(1.12,foam))
      spirit.setXYZW(i,x,y-67.88,face,hand)
      node.getVertexPosition(i,point).applyMatrix4(node.matrixWorld)
      current(uv,i,point.x,point.y,point.z)
      if(main&&((across>56&&point.y>19)||(crest>.6&&point.y>25)))tips.push(i)
    }
    node.geometry.setAttribute('uv',uv)
    node.geometry.setAttribute('aeration',air)
    node.geometry.setAttribute('spirit',spirit)
    const old=node.material
    for(const item of Object.values(old))if(item?.isTexture)resources.owned.add(item)
    resources.owned.add(old)
    node.material=finish('elemental')
    node.frustumCulled=false
    node.receiveShadow=true
  })
  if(!body)throw Error('整备水元素缺少主体网格')
  return (u,out)=>body.getVertexPosition(tips[Math.floor(u*tips.length)],out).applyMatrix4(body.matrixWorld)
}

export function createGuardian(scene,finish,gltf,resources){
  const root=gltf.scene,head=root.getObjectByName('hd_anim_bind_jnt')
  const clip=gltf.animations.find(c=>c.name==='Attack 1')
  if(!clip||!head)throw Error('整备水元素缺少施法动作或头骨')
  const mixer=new T.AnimationMixer(root)
  resources.mixers.push(mixer)
  mixer.clipAction(clip).play()
  root.scale.setScalar(.365)
  root.rotation.y=-.4
  scene.add(root)
  const high=arm(root,'R'),low=arm(root,'L'),focus=new T.Vector3()
  const sea=swell(scene,finish)
  function update(t,lift){
    const reach=.48*sin(.91*t-.86)+.55*lift
    high.restore()
    low.restore()
    // Hold the outstretched part of the clip, without replaying the hit.
    mixer.setTime(.742+.066*reach)
    high.pose(reach)
    low.pose(reach)
    root.position.set(0,0,0)
    head.localToWorld(focus.set(0,-1.12,9))
    root.position.set(7.6+.34*sin(.64*t),23.33+.78*lift+.42*sin(.91*t),-16+.88*reach).sub(focus)
    root.updateMatrixWorld(true)
    sea.update(t,lift)
  }
  update(0,1)
  const sampleBody=waterSkin(root,finish,resources)
  return {update,sample(u,v,out){
    return v<.41?sampleBody(u,out):sea.sample(u,out)
  }}
}
