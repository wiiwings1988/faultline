// PLACEHOLDER_SC2. The original Walk plays on a private transform tree.
// The factory shares the unedited clip and rest matrices, never a pose.
import {AnimationMixer,Matrix4,Object3D,Quaternion,Vector3} from 'three'

const sides=[
  {hip:'Bone_Leg_Upper_R',knee:'Bone_Leg_Lower_R',foot:'Unit_Terran_Thor_Foot13',
    arm:'Bone_Arm_Upper_R',gun:'Bone_Arm_Lower_R'},
  {hip:'Bone_Leg_Upper_L',knee:'Bone_Leg_Lower_L',foot:'Unit_Terran_Thor_Foot09',
    arm:'Bone_Arm_Upper_L',gun:'Bone_Arm_Lower_L'},
]
const mounts=['Bone_Pelvis','Bone_Torso',...sides.flatMap(Object.values)]

export async function prepareThorWalk(gltf){
  const clip=gltf?.animations?.find(c=>c.name==='Walk')
  if(!gltf?.scene||!clip||!(clip.duration>0))throw Error('02D requires the existing Thor Walk clip')
  const rig=await gltf.parser.getDependency('skin',0)
  const inverse=new Map()
  const animated=new Set(clip.tracks.map(track=>track.name.split('.')[0]))
  for(const name of mounts){
    const i=rig.bones.findIndex(b=>b.name===name)
    if(i<0||!animated.has(name))throw Error('02D: missing Thor Walk binding '+name)
    inverse.set(name,rig.boneInverses[i].clone())
  }
  // Copy transforms only, including Dummy02/03 and both independent feet.
  // Build once before cloning so the live Thor's meshes never enter a suit.
  function copy(node){
    const result=new Object3D()
    result.name=node.name
    result.position.copy(node.position)
    result.quaternion.copy(node.quaternion)
    result.scale.copy(node.scale)
    for(const child of node.children)if(!child.isMesh)result.add(copy(child))
    return result
  }
  return {clip,tree:copy(gltf.scene),inverse}
}

const matrix=new Matrix4(),rotation=new Matrix4()
class Mount {
  p=new Vector3()
  q=new Quaternion()
  constructor(node,inverse){
    this.node=node
    this.inverse=inverse
    this.rest=new Vector3().setFromMatrixPosition(matrix.copy(inverse).invert())
  }
  read(){
    const world=this.node.matrixWorld
    this.p.setFromMatrixPosition(world)
    // Cancel the right leg's reflection and the left pad's non-uniform
    // bind scale before extracting the model-space change of orientation.
    matrix.multiplyMatrices(world,this.inverse)
    this.q.setFromRotationMatrix(rotation.extractRotation(matrix)).normalize()
  }
}

// The custom roster supplies a speed relative to its own chassis. The
// original roster uses its normal moveRate, omitted at 1x.
function playbackRate(e){
  return e.marauderWalkRate??e.moveRate??(e.stimmed||e.stimTicks?1.5:1)
}

export class ThorWalk {
  #mixer
  #action
  #mounts=[]
  #still=0
  #x
  #z
  #blend=0
  driving=false
  weight=0

  constructor(scale,source){
    this.scale=scale
    this.root=source.tree.clone()
    const mount=name=>{
      const node=this.root.getObjectByName(name)
      if(!node)throw Error('02D: missing Thor transform '+name)
      const m=new Mount(node,source.inverse.get(name))
      this.#mounts.push(m)
      return m
    }
    this.pelvis=mount('Bone_Pelvis')
    this.torso=mount('Bone_Torso')
    this.sides=sides.map(side=>Object.fromEntries(Object.entries(side).map(([k,v])=>[k,mount(v)])))
    this.#mixer=new AnimationMixer(this.root)
    this.#action=this.#mixer.clipAction(source.clip).play()
    this.#play(0)
  }
  get phase(){return this.#action.time/this.#action.getClip().duration}
  #play(dt){
    this.#mixer.update(dt)
    this.root.updateMatrixWorld(true)
    for(const m of this.#mounts)m.read()
  }
  advance(entity,dt,moving){
    const valid=Number.isFinite(entity.x)&&Number.isFinite(entity.y)
    const distance=valid&&this.#x!==undefined?Math.hypot(entity.x-this.#x,entity.y-this.#z):null
    if(valid){this.#x=entity.x;this.#z=entity.y}
    if(entity.halted||dt<=0)return
    // Position detects a blocked order or relocation; it never sets the
    // playback cursor. A missed snapshot must not reset the clip.
    const blocked=distance!==null&&distance<.0001*this.scale
    this.#still=moving&&!blocked?0:this.#still+dt
    const coast=this.driving&&!entity.firing&&!entity.combatReady&&this.#still<.07
    this.driving=(moving&&this.#still<.095)||coast
    if(moving&&this.driving&&(distance===null||distance<1.2*this.scale)){
      this.#play(dt*playbackRate(entity))
    }
    // Cross-fade only on entry/exit. Never hold, seek or ease at a footfall.
    this.#blend=Math.min(1,Math.max(0,this.#blend+dt*(this.driving?6:-7)))
    this.weight=this.#blend*this.#blend*(3-2*this.#blend)
  }
  dispose(){
    this.#mixer.stopAllAction()
    this.#mixer.uncacheRoot(this.root)
  }
}
