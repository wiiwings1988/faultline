// PLACEHOLDER_SC2. Send the three static poses directly to the Blender desk.
// Only the newly authored skin is drawn. The shot is 11/60 s into Attack.
import {readFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Quaternion,Vector3} from 'three'
import {localRig} from './local-rig.mjs'
import {units} from '../../../showcase/catalog.mjs'
import {Marine12Stage,Marine12Motion} from '../../../showcase/units/marine12.mjs'
import {referenceClips} from '../../../showcase/units/reference-motion.mjs'

const reference=await localRig()
const path=units.marine12.models.high
const raw=await readFile(path)
const gltf=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'')
const stage=new Marine12Stage(gltf),motion=new Marine12Motion(stage,reference)
const poses=[]
for(const [clip,time] of [[0,1.3],[1,.15],[2,11/60]]){
  reference.sample(clip,time)
  motion.sample(referenceClips[clip].key,time,false)
  const pose={}
  for(const joint of stage.meshes[0].skeleton.bones){
    const matrix=joint.name==='Root'?joint.matrixWorld:joint.matrix
    const p=new Vector3(),q=new Quaternion(),s=new Vector3()
    matrix.decompose(p,q,s)
    pose[joint.name]={translation:p.toArray(),rotation:q.toArray(),scale:s.toArray()}
  }
  poses.push(pose)
}
process.stdout.write(JSON.stringify({path,poses}))
