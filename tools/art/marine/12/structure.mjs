// Local, developer-only PLACEHOLDER_SC2 study. Emit posed coordinates on
// stdout for the plate renderer, never an asset to load in a match.
import {Vector3,Quaternion} from 'three'
import {localRig} from './local-rig.mjs'

const rig=await localRig()
rig.sample(0,1.3)
rig.root.updateMatrixWorld(true)
// Only read the articulated body in fitting mode. The two armatures have
// the same body joints below Root but different parents above it.
if(process.argv.includes('--fit')){
  const joints=[]
  const source=rig.live.root
  let skin
  source.traverse(o=>{if(o.isSkinnedMesh)skin??=o.skeleton})
  for(const [i,bone] of skin.bones.entries()){
    const name=bone.name
    if(name!=='Root'&&!name.startsWith('Bone'))continue
    const p=new Vector3(),q=new Quaternion(),s=new Vector3()
    const local=name==='Root'?bone.matrixWorld:bone.matrix
    local.decompose(p,q,s)
    const bind=source.matrixWorld.clone().multiply(skin.boneInverses[i].clone().invert())
    joints.push({name,parent:name==='Root'?null:bone.parent.name,
      translation:p.toArray(),rotation:q.toArray(),scale:s.toArray(),
      bind:bind.toArray(),stand:bone.matrixWorld.toArray()})
  }
  const muzzle=source.getObjectByName('Ref_Weapon').getWorldPosition(new Vector3()).toArray()
  process.stdout.write(JSON.stringify({joints,muzzle}))
}else{
  const bones={},parts=[]
  rig.live.root.traverse(mesh=>{
    if(mesh.isBone)bones[mesh.name]=mesh.getWorldPosition(new Vector3()).toArray()
    if(!mesh.isMesh)return
    const {geometry:g}=mesh,points=[],region=[]
    const v=new Vector3(),skin=g.attributes.skinIndex,w=g.attributes.skinWeight
    for(let i=0;i<g.attributes.position.count;i++){
      points.push(mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).toArray())
      const weights=[w.getX(i),w.getY(i),w.getZ(i),w.getW(i)]
      const index=skin.getComponent(i,weights.indexOf(Math.max(...weights)))
      region.push(mesh.skeleton.bones[index].name)
    }
    const faces=Array.from({length:g.index.count/3},(_,i)=>Array.from(g.index.array.subarray(3*i,3*i+3)))
    parts.push({points,region,faces})
  })
  process.stdout.write(JSON.stringify({bones,parts}))
}
