// PLACEHOLDER_SC2 / local joint measurements for retargeting the ground rig.
// Nothing from the reference mesh, materials or source tracks is serialized.
import {Vector3} from 'three'
import {frame,jointRotation,durations} from './source.mjs'

frame('Stand')
const neutral=new Map(['Bone_Foot_R','Bone_Foot_L','Bone_HEAD','Bone_Chest_Top','Bone_Hip'].map(k=>[k,jointRotation(k).invert()]))
const vec=p=>[-p.x,p.z,p.y].map(x=>+x.toFixed(6))
function sample(clip,t) {
  const {joints:j}=frame(clip,t)
  const sub=(a,b)=>j.get(a).clone().sub(j.get(b))
  const direction=(a,b)=>vec(sub(a,b).normalize())
  function delta(n){
    const q=jointRotation(n).multiply(neutral.get(n))
    return [q.w,-q.x,q.z,q.y]
  }
  const hips=j.get('Bone_Hip'),head=delta('Bone_HEAD')
  const pelvis=delta('Bone_Hip'), chest=delta('Bone_Chest_Top')
  const limbs=['R','L'].map((s,i)=>{
    const pos=name=>'Bone_'+name+'_'+s
    return {
      thigh:direction(pos('Shin'),pos('Leg')), shin:direction(pos('Foot'),pos('Shin')),
      ankle:delta(pos('Foot')),
      arm:direction(pos('4arm'),pos('Arm')), fore:direction(pos('Hand'),pos('4arm')),
      aim:direction('Ref_Weapon_'+(i?'Left':'Right'),pos('Hand')),
    }
  })
  return {pelvis,chest,head,hip:vec(hips),limbs}
}
const result={}
for(const [key,clips] of Object.entries({stand:['Stand'],walk:['Walk'],attack:['Attack'],spell:['Spell'],jump:['Jump Start','Jump','Jump End']})){
  const frames=[]
  let seconds=0
  for(const clip of clips){
    const d=durations[clip],n=Math.round(d*30)
    for(let i=0;i<=n;i++){
      if(i===0&&frames.length)continue
      frames.push({time:seconds+i*d/n,...sample(clip,i*d/n)})
    }
    seconds+=d
  }
  result[key]={seconds,frames}
}
process.stdout.write(JSON.stringify(result))
