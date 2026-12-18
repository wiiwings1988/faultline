// PLACEHOLDER_SC2. The acid model's two takes are named Death Fire / 02.
// Retain the SC2 reaction in chest space; no rifle, shield or mesh is baked.
// The heavy rig controls support, hand fittings, shoulder width and descent.
import {readFile} from 'node:fs/promises'
import {AnimationMixer,Matrix4,Quaternion,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

export async function acidArms(){
  const file='assets/placeholder-sc2/terran/models/marine_death_acid.glb'
  const raw=await readFile(file)
  const loader=new GLTFLoader().register(parser=>({name:'Armature',beforeRoot(){
    for(const mesh of parser.json.meshes)for(const part of mesh.primitives)delete part.material
  }}))
  const {scene,animations}=await loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'')
  const skin=scene.getObjectByProperty('isSkinnedMesh',true).skeleton
  const by=name=>scene.getObjectByName(name)
  const spine=by('BoneSpine02'),mixer=new AnimationMixer(scene)
  const hz=30,takes=[]
  const point=name=>new Vector3().setFromMatrixPosition(by(name).matrixWorld)
  for(const clip of animations.filter(c=>c.name.startsWith('Death Fire'))){
    const action=mixer.clipAction(clip).play(),frames=[]
    for(let i=0;i<=hz*1.2;i++){
      action.time=i/hz
      mixer.update(0)
      scene.updateMatrixWorld(true)
      const inverse=new Quaternion()
      new Matrix4().multiplyMatrices(spine.matrixWorld,skin.boneInverses[skin.bones.indexOf(spine)])
        .decompose(new Vector3(),inverse,new Vector3())
      inverse.normalize().invert()
      const frame=[]
      for(const side of ['R','L']){
        const elbow=point('BoneForeArm'+side)
        const axes=[elbow.clone().sub(point('BoneArm'+side)),point('BoneHand'+side).sub(elbow)]
        for(const axis of axes)frame.push(...axis.normalize().applyQuaternion(inverse).toArray().map(v=>+v.toFixed(5)))
      }
      frames.push(frame)
    }
    takes.push({name:clip.name,frames})
    action.stop()
  }
  if(!takes.length)throw Error('缺少 SC2 酸蚀动作')
  return {file,hz,takes}
}
