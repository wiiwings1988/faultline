// PLACEHOLDER_SC2. From the project root:
// node tools/art/sc2_scv/01/blast.mjs --write
// Keep only the motion of the seven debris groups, no reference geometry.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {AnimationMixer,Box3,LoopOnce,Quaternion,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const bytes=await readFile('assets/placeholder-sc2/terran/models/scv_death.glb')
const loader=new GLTFLoader().register(parser=>({name:'SCVFragments',beforeRoot(){
  for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
}}))
const {scene,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
const mesh=scene.getObjectByProperty('isSkinnedMesh',true)
const {position,skinIndex}=mesh.geometry.attributes
const hz=60,frames=180,precision=10000
const names={
  clamp:'Object10',drill:'Object01',bridge:'Object05',left:'Object06',
  cab:'Cylinder01',pack:'Mesh01',right:'Mesh02'
}

// Use the physical centre instead of the pivot: several pivots are well
// outside their shells. Missing pieces have near-zero scale in this take.
function capture(name){
  const bone=scene.getObjectByName(name)
  const index=mesh.skeleton.bones.indexOf(bone)
  const points=[],box=new Box3(),inverse=bone.matrixWorld.clone().invert()
  for(let i=0;i<position.count;i++){
    if(skinIndex.getX(i)!==index)continue
    const p=mesh.applyBoneTransform(i,new Vector3().fromBufferAttribute(position,i)).applyMatrix4(mesh.matrixWorld)
    box.expandByPoint(p)
    points.push(p.applyMatrix4(inverse))
  }
  if(!points.length)throw Error('SCV 参考模型中缺少碎件 '+name)
  if(box.getSize(new Vector3()).length()<.10)return null
  const start=box.getCenter(new Vector3())
  const local=start.clone().applyMatrix4(inverse)
  const origin=bone.getWorldQuaternion(new Quaternion()).invert()
  const rows=[],p=new Vector3(),q=new Quaternion()
  return {
    record(){
      p.copy(local).applyMatrix4(bone.matrixWorld).sub(start)
      bone.getWorldQuaternion(q).multiply(origin).normalize()
      const m=bone.matrixWorld.elements
      let y=Infinity
      for(const pt of points)y=Math.min(y,m[1]*pt.x+m[5]*pt.y+m[9]*pt.z+m[13])
      rows.push([p.x,p.y,p.z,q.x,q.y,q.z,q.w,y])
    },
    finish(){
      let apex=0
      for(let i=1;i<rows.length;i++)if(rows[i][1]>rows[apex][1])apex=i
      const floor=rows[frames][7]
      for(const row of rows)row[7]=Math.max(0,row[7]-floor-.005)
      let hit=apex+1
      while(hit<frames&&rows[hit][7]>.025)hit++
      return {apex,hit,data:rows.flat().map(n=>Math.round(n*precision))}
    }
  }
}

function captureTake(name){
  const clip=animations.find(c=>c.name===name)
  if(!clip)throw Error('SCV 缺少分件动作 '+name)
  const mixer=new AnimationMixer(scene)
  const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
  action.clampWhenFinished=true
  function sample(frame){
    action.time=frame/hz
    mixer.update(0)
    scene.updateMatrixWorld(true)
  }
  sample(0)
  const tracks=Object.entries(names).map(([key,node])=>[key,capture(node)]).filter(([,part])=>part)
  for(let i=0;i<=frames;i++){
    sample(i)
    for(const [,part] of tracks)part.record()
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(scene)
  return {name,tracks:Object.fromEntries(tracks.map(([key,part])=>[key,part.finish()]))}
}

const clips=['Death 01','Death 02','Death 04'].map(captureTake)
const json=JSON.stringify({source:'PLACEHOLDER_SC2',reference:'scv_death',hz,frames,precision,names,clips})+'\n'
if(process.argv.includes('--write')){
  const dir='assets/units/sc2_scv/01'
  await mkdir(dir,{recursive:true})
  await writeFile(dir+'/SCV-01-Blast.json',json)
  console.log('SCV 01 ·',clips.map(c=>c.name+' × '+Object.keys(c.tracks).length).join(' / '),json.length,'bytes')
}else process.stdout.write(json)
