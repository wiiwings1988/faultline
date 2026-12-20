// Reference measurements only. Do not export meshes or create a game unit.
import {Box3,Vector3} from 'three'
import {mkdir,writeFile} from 'node:fs/promises'
import {frame,indices,bindPivots,durations,nodeCount} from './source.mjs'
const folder=new URL('../../../../output/Reaper-01/',import.meta.url)
await mkdir(folder,{recursive:true})
const n=x=>Number(x.toFixed(4))
const span=(a,b)=>n(bindPivots.get(a).distanceTo(bindPivots.get(b)))
const xyz=box=>box.getSize(new Vector3()).toArray().map(n)
const low=frame('Stand')
const lengths={pods:span('Pod_R','Pod_L')}
for(const s of ['R','L']){
  const link=(a,b)=>span('Bone_'+a+'_'+s,'Bone_'+b+'_'+s)
  lengths[s]={upperArm:link('Arm','4arm'),elbowToHand:link('4arm','Hand'),thigh:link('Leg','Shin'),shin:link('Shin','Foot')}
}
const boxFor=(state,pattern)=>new Box3().setFromPoints(state.vertices.filter(p=>pattern.test(p.bone)).map(v=>v.point))
const equipment={}
for(const [key,test] of Object.entries({pack:/Fin_|Pod_|Bone_Back/,handR:/Hand_R/,handL:/Hand_L/,shinR:/Shin_R/,shinL:/Shin_L/,footR:/Foot_R/,footL:/Foot_L/})){
  equipment[key]=xyz(boxFor(low,test))
}
// Intersect a plane perpendicular to the bone. Measure only faces where
// at least two vertices belong to that segment by dominant skin weight.
function section(a,b,t){
  const dir=low.joints.get(b).clone().sub(low.joints.get(a)).normalize()
  const origin=low.joints.get(a).clone().lerp(low.joints.get(b),t)
  const lateral=new Vector3(1,0,0).addScaledVector(dir,-dir.x).normalize()
  const depth=dir.clone().cross(lateral)
  const cuts=new Box3()
  for(let i=0;i<indices.length;i+=3){
    const tri=[0,1,2].map(j=>low.vertices[indices[i+j]])
    if(tri.filter(item=>item.bone===a).length<2)continue
    const pos=tri.map(v=>v.point.clone().sub(origin))
    for(let j=0;j<3;j++){
      const s=pos[j],e=pos[(j+1)%3],u=s.dot(dir),v=e.dot(dir)
      if(u*v>0||u===v)continue
      const x=s.clone().lerp(e,u/(u-v))
      cuts.expandByPoint(new Vector3(x.dot(lateral),0,x.dot(depth)))
    }
  }
  if(cuts.isEmpty())return null
  const sz=cuts.getSize(new Vector3())
  return [n(sz.x),n(sz.z)]
}
const stations=[.25,.5,.75],sections={}
for(const [a,b] of [['Arm','4arm'],['Leg','Shin'],['Shin','Foot']]){
  for(const side of ['L','R']){
    const start='Bone_'+a+'_'+side, end='Bone_'+b+'_'+side
    sections[start]=stations.map(t=>section(start,end,t))
  }
}
const poses=[]
for(const [clip,t] of [['Stand',0],['Walk',.333],['Attack',0],['Attack',.175],['Spell',.198],['Jump Start',.401],['Jump',.2],['Jump End',.524],['Death Silentkill',1.3]]){
  const state=frame(clip,t)
  poses.push({clip,t,extent:xyz(state.box),packWidth:xyz(boxFor(state,/Fin_|Pod_|Bone_Back/))[0],
    verticalSeparation:n(state.joints.get('Ref_Weapon_Right').y-state.joints.get('Ref_Weapon_Left').y)})
}
const data={source:'PLACEHOLDER_SC2 / reaper.glb',axes:'X width, Y up, +Z forward',vertexCount:low.vertices.length,
  triangles:indices.length/3,skinJoints:nodeCount,durations,bindLengths:lengths,standGroups:equipment,stations,sections,poses}
await writeFile(new URL('dimensions.json',folder),JSON.stringify(data,null,2)+'\n')
console.log(JSON.stringify(sections))
