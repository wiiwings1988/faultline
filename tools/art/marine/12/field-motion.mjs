// PLACEHOLDER_SC2. Asset export only. Serialize the two native rest
// hierarchies and original tracks. Normal game builds use the saved asset
// and never need the private reference directory.
import {writeFile} from 'node:fs/promises'
import {AnimationClip,Matrix4,Vector3} from 'three'
import {localRig} from './local-rig.mjs'
import {referenceClips} from '../../../showcase/units/reference-motion.mjs'

const reference=await localRig()
reference.root.updateMatrixWorld(true)

function profile(source,death){
  const root=source.root.getObjectByName('Root')
  const joints=[]
  const names=new Set()
  root.traverse(bone=>{
    if(bone!==root&&!bone.name.startsWith('Bone')&&bone.name!=='Ref_Weapon')return
    const parent=bone===root?null:bone.parent.name
    if(parent&&!names.has(parent))throw Error('Missing joint parent '+parent)
    names.add(bone.name)
    joints.push({name:bone.name,parent,position:bone.position.toArray(),
      quaternion:bone.quaternion.toArray(),scale:bone.scale.toArray()})
  })
  const clips=referenceClips.filter(c=>(c.key==='Death')===death).map(({key,duration})=>{
    const original=AnimationClip.findByName(source.animations,key)
    if(!original)throw Error('Missing local SC2 animation '+key)
    // A few FX-only channels outlive the actual Stand/Walk/Attack sequence.
    // Retain all keys for the body; its loop uses the showcase SEQS window.
    const tracks=original.tracks.filter(track=>names.has(track.name.split('.')[0]))
    if(!tracks.length)throw Error('Missing SC2 body tracks for '+key)
    return {name:key,duration:death?original.duration:duration,
      tracks:tracks.map(track=>track.constructor.toJSON(track))}
  })
  return {parent:root.parent.matrixWorld.toArray(),joints,clips}
}

// Weather contacts use +Y-up metre offsets. The foot bone itself has a
// different orientation and scale, which must remain intact for skinning.
function bootFrames(source){
  let skin
  source.root.traverse(o=>{if(o.isSkinnedMesh)skin??=o.skeleton})
  return ['R','L'].map(side=>{
    const i=skin.bones.findIndex(b=>b.name==='BoneFoot'+side)
    const bind=source.root.matrixWorld.clone().multiply(skin.boneInverses[i].clone().invert())
    const ankle=new Vector3().setFromMatrixPosition(bind)
    return {side,frame:bind.invert().multiply(new Matrix4().makeTranslation(ankle)).toArray(),
      sole:[ankle.y-.0203,-.192,.457,.35]}
  })
}
const payload={motionSource:'PLACEHOLDER_SC2',live:profile(reference.live,false),
  fall:profile(reference.fall,true),boots:bootFrames(reference.live)}
reference.dispose()
const serialized=JSON.stringify(payload)
if(process.argv.includes('--write')){
  const path='assets/units/marine/12/Marine-12-B2-Motion.json'
  await writeFile(path,serialized+'\n')
  console.log(path,payload.motionSource,[...payload.live.clips,...payload.fall.clips]
    .map(c=>c.name+' '+c.duration+'s').join(' / '))
}else process.stdout.write(serialized)
