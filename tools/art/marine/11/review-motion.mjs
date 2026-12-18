// PLACEHOLDER_SC2 — local producer review only. Capture the *same* 11
// skeleton that the right side of UnitShowcase plays. Do not package either
// source GLB, its mesh, textures or its unadapted skeleton with the match.
import {readFile} from 'node:fs/promises'
import {contactReader,attachments} from '../../../showcase/units/marine11-rig.mjs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {PLACEHOLDER_SC2} from '../../../showcase/units/sc2-reference.mjs'
import {ReferenceMotion,referenceClips} from '../../../showcase/units/reference-motion.mjs'
import {Marine11Stage} from '../../../showcase/units/marine11.mjs'
import {Marine11Motion} from '../../../showcase/units/marine11-motion.mjs'
import {units} from '../../../showcase/catalog.mjs'

const names={Stand:'Idle',Walk:'Walk',Attack:'Basic',Death:'Fall'}
const frequency=60

async function poseSource(path){
  // Node has no image decoder. Keep positions for the actual foot, shield
  // and rifle contact calculations; skip the unrelated material references.
  const bytes=await readFile(path)
  const loader=new GLTFLoader().register(parser=>({
    name:'MarineReviewGeometry',
    beforeRoot(){
      for(const mesh of parser.json.meshes)for(const primitive of mesh.primitives){
        delete primitive.material
      }
    }
  }))
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
}

function sample(reference,motion,index){
  const {key,duration}=referenceClips[index]
  if(!names[key])throw Error('未知的机枪兵审阅动作 '+key)
  const times=Array.from({length:Math.ceil(duration*frequency)},(_,i)=>i/frequency)
  times.push(duration)
  // Include root rotation, hip translations and the sliding shoulder seats.
  // All four clips write the same properties so a blend never inherits a
  // joint transform from an earlier action.
  const tracks=Object.keys(motion.b).flatMap(name=>[
    {name,path:'rotation',values:[]},{name,path:'translation',values:[]}
  ])
  for(const time of times){
    reference.sample(index,time)
    motion.sample(key,time,false)
    for(const {name,path,values} of tracks){
      const bone=motion.b[name]
      const rotation=path==='rotation'
      const v=(rotation?bone.quaternion:bone.position).toArray()
      const last=values.at(-1)
      const flip=rotation&&last&&v.reduce((dot,x,i)=>dot+x*last[i],0)<0
      values.push(v.map(x=>Math.fround(flip?-x:x)))
    }
  }
  return {name:names[key],source:key,times,tracks}
}

// The field exporter has already merged the armour into per-joint
// primitives. Only read the rest-local vertices for the ground solver.
// The embedded original field animations are deliberately not sampled.
async function fieldFit(profile){
  const spec=JSON.parse(await readFile('src/units/marine.spec.json','utf8'))
  const {scene}=await poseSource(spec.model.lods.Low.path)
  const aliases={BoneSpine02:'Chassis',BoneHead:'Helmet',BoneFootL:'Boot_L',BoneFootR:'Boot_R'}
  const contacts=new Map()
  for(const name of Object.keys(attachments)){
    const joint=scene.getObjectByName(aliases[name]??name)
    const chunks=joint?.children.filter(mesh=>mesh.isMesh).map(mesh=>mesh.geometry.attributes.position.array)
    if(!chunks?.length)throw Error('战场低模缺少关节网格 '+name)
    contacts.set(profile.bones[name],[{part:joint,chunks}])
  }
  return {...profile,root:profile.bones.Root,bottom:contactReader(contacts),
    bare(value){if(value)throw Error('战场低模的盾牌已合并到左臂')},
    dispose(){scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})}
  }
}

export async function reviewMotion(lowProfile){
  const [live,fall,target]=await Promise.all([
    poseSource(PLACEHOLDER_SC2.live),poseSource(PLACEHOLDER_SC2.fall),
    lowProfile?fieldFit(lowProfile):poseSource(units.marine11.models.high)
  ])
  const reference=new ReferenceMotion(live,fall)
  const stage=lowProfile?null:new Marine11Stage(target)
  const motion=new Marine11Motion(stage,reference,lowProfile?target:undefined)
  try{
    const clips=referenceClips.map((_,index)=>sample(reference,motion,index))
    for(const key of Object.keys(names)){
      if(!clips.some(clip=>clip.source===key))throw Error('缺少 SC2 片段 '+key)
    }
    console.error('PLACEHOLDER_SC2 · Marine 11 '+(lowProfile?'Low':'High')+' · '+clips.map(c=>c.source+' '+c.times.at(-1)+'s').join(' / '))
    return clips
  }finally{
    motion.dispose()
    stage?.dispose()
    reference.dispose()
  }
}
