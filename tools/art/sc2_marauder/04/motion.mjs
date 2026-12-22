// PLACEHOLDER_SC2. Measure scalar timing in the supplied development clips.
// Only the fractional motion of each control is transferred to the 04A rig.
// No donor mesh, image or whole extra skeleton is needed in a battle.
import {readFile} from 'node:fs/promises'
import {AnimationMixer,Vector3,MathUtils} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const path=new URL('../../../../assets/placeholder-sc2/terran/models/',import.meta.url)
const round=v=>Number(v.toFixed(6))
async function rig(unit,names){
  const b=await readFile(new URL(unit+'.glb',path))
  const {scene,animations}=await new GLTFLoader().register(p=>({name:'TracksOnly',beforeRoot(){
    for(const node of p.json.nodes)delete node.mesh
    p.json.animations=p.json.animations.filter(c=>names.includes(c.name))
  }})).parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')
  const mixer=new AnimationMixer(scene)
  return {
    joint(name){
      const node=scene.getObjectByName(name)
      if(!node)throw Error(unit+' missing joint '+name)
      return node
    },
    sample(name,from,to,n,read){
      mixer.stopAllAction()
      const clip=animations.find(c=>c.name===name)
      if(!clip||to>clip.duration+.001)throw Error(unit+' missing segment '+name)
      const a=mixer.clipAction(clip).reset().play()
      return Array.from({length:n+1},(_,i)=>{
        a.time=Math.min(clip.duration-1e-6,MathUtils.lerp(from,to,i/n))
        mixer.update(0)
        scene.updateMatrixWorld(true)
        return read()
      })
    },
  }
}
const progress=values=>values.map(v=>round(MathUtils.clamp((v-values[0])/(values.at(-1)-values[0]),0,1)))
export async function controls(){
  const thor=await rig('thor',['Spell A'])
  const pivot=thor.joint('Unit_Terran_Thor_MissilePod07')
  let home
  const pitch=progress(thor.sample('Spell A',.833,1.266,26,()=>{
    const q=pivot.quaternion.clone().normalize()
    home??=q
    return home.angleTo(q)
  }))
  const ghost=await rig('ghost',['Fidget Superior','Spell B'])
  const hand=ghost.joint('Bone_Hand_R'),face=ghost.joint('Ref_Head')
  const height=()=>hand.getWorldPosition(new Vector3()).y
  const raise=progress(ghost.sample('Fidget Superior',0,.35,21,height))
  const lower=progress(ghost.sample('Fidget Superior',.733,1.30,34,height))
  // Keep the breathing, discard the sniper's absolute crouch and gun grip.
  const held=ghost.sample('Spell B',0,1.666,50,()=>{
    const p=face.getWorldPosition(new Vector3()),q=hand.getWorldPosition(new Vector3())
    return [p.y,q.y-p.y,q.z-p.z]
  })
  const breathe=held.map(row=>row.map((x,i)=>round(x-held[0][i])))
  breathe[breathe.length-1]=breathe[0]
  // MercCommander, MissilePodDoor_005. Normalised angular keys, from
  // Cover Start and Cover End. Closed hold frames are deliberately omitted.
  const lidOpen=[0,4.59,16.71,33.83,53.46,73.09,90.22,102.33,106.93]
  const lidClose=[0,1.20,4.59,9.87,16.71,24.80,33.83,43.49,53.46,63.43,73.09,82.13,90.22,97.06,102.33,105.72,106.93]
  return {pitch,raise,lower,breathe,lidOpen:progress(lidOpen),lidClose:progress(lidClose)}
}
