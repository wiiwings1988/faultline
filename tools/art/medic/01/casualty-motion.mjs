// PLACEHOLDER_SC2. After exporting Medic-01C-Low.glb, run from the project root with
// node tools/art/medic/01/casualty-motion.mjs --write
// The campaign medic has no dedicated blast or severance take. Sample just
// the flight of the existing infantry debris, without packing another model.
import {readFile,writeFile} from 'node:fs/promises'
import {AnimationMixer,Box3,LoopOnce,Quaternion,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const hz=40,frames=100,precision=10000
const loader=new GLTFLoader().register(parser=>({name:'MedicCarriers',beforeRoot(){
  for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
}}))

// A boot, a hose or the long shield may already be down while the torso is
// still falling. Time the heavy thud to the shell, and include every visible
// piece when finding its support plane. The same data drives a silent fall.
async function landingData(){
  const bytes=await readFile('assets/units/medic/01/Medic-01C-Low.glb')
  const {scene,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
  const meshes=[],joints=[]
  scene.traverse(o=>{
    if(o.isMesh)meshes.push({o,core:/^(Chest|Head|Pelvis|Pack_|Shoulder_)/.test(o.parent.name)})
    else joints.push(o)
  })
  const result={}
  for(const name of ['Death','Death Silentkill']){
    const clip=animations.find(c=>c.name===name)
    if(!clip)throw Error('Missing low model take '+name)
    const mixer=new AnimationMixer(scene)
    const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
    action.clampWhenFinished=true
    const rows=[],p=new Vector3()
    for(let i=0;i<=Math.round(clip.duration*hz);i++){
      action.time=i/hz
      mixer.update(0)
      scene.updateMatrixWorld(true)
      let floor=Infinity,body=Infinity
      const contact=new Vector3()
      for(const {o,core} of meshes){
        const pos=o.geometry.attributes.position
        for(let k=0;k<pos.count;k++){
          p.fromBufferAttribute(pos,k).applyMatrix4(o.matrixWorld)
          floor=Math.min(floor,p.y)
          if(core&&p.y<body){
            body=p.y
            contact.copy(p)
          }
        }
      }
      contact.y=.055
      rows.push({floor,height:body-floor,contact,pose:joints.flatMap(o=>o.matrixWorld.elements)})
    }
    const last=rows.at(-1)
    const impact=rows.findIndex(row=>row.height<=Math.min(.25,last.height)+.045)
    if(impact<1)throw Error('Cannot locate shell contact in '+name)
    let settled=rows.length-1
    while(settled>impact&&rows[settled-1].pose.every((x,j)=>Math.abs(x-last.pose[j])<.035))settled--
    result[name]={impact:impact/hz,endPoseTime:settled/hz,
      contact:rows[impact].contact.toArray().map(x=>Math.round(x*precision)/precision),
      lift:rows.map(row=>Math.round(-row.floor*precision))}
    mixer.stopAllAction()
    mixer.uncacheRoot(scene)
  }
  return result
}

// Use the centre of the visible piece rather than its authored pivot. In
// particular the Object02 pivot can sink below ground during its roll.
function carrier(scene,node,turn){
  const root=scene.getObjectByName(node)
  const axis=scene.getObjectByName(turn??node)
  const relatives=new Set()
  root.traverse(b=>relatives.add(b))
  const sets=[]
  scene.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const {skinIndex,position}=o.geometry.attributes,indices=[]
    for(let i=0;i<position.count;i++){
      if(relatives.has(o.skeleton.bones[skinIndex.getX(i)]))indices.push(i)
    }
    if(indices.length)sets.push({mesh:o,position,indices})
  })
  if(!sets.length)throw Error('Missing fragment '+node)
  const p=new Vector3(),q=new Quaternion(),box=new Box3()
  const start=new Vector3(),inv=axis.getWorldQuaternion(new Quaternion()).invert()
  const rows=[]
  return {
    sample(){
      box.makeEmpty()
      for(const {mesh,position,indices} of sets)for(const i of indices){
        p.fromBufferAttribute(position,i)
        mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld)
        box.expandByPoint(p)
      }
      box.getCenter(p)
      if(!rows.length)start.copy(p)
      p.sub(start)
      axis.getWorldQuaternion(q).multiply(inv).normalize()
      rows.push([p.x,p.y,p.z,q.x,q.y,q.z,q.w,box.min.y])
    },
    finish(){
      let apex=0
      const floor=rows[frames][7]
      for(const [i,row] of rows.entries()){
        if(row[1]>rows[apex][1])apex=i
        row[7]=Math.max(0,row[7]-floor-.004)
      }
      let hit=apex+1
      while(hit<frames&&rows[hit][7]>.02)hit++
      return {apex,hit,data:rows.flat().map(v=>Math.round(v*precision))}
    }
  }
}

async function series(reference,names,mounts){
  const bytes=await readFile('assets/placeholder-sc2/terran/models/'+reference+'.glb')
  const {scene,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
  const takes=names.map(name=>{
    const mixer=new AnimationMixer(scene)
    const clip=animations.find(c=>c.name===name)
    if(!clip)throw Error('Missing '+reference+' / '+name)
    const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
    action.clampWhenFinished=true
    function pose(i){
      action.time=i/hz
      mixer.update(0)
      scene.updateMatrixWorld(true)
    }
    pose(0)
    const pieces=Object.entries(mounts).map(([key,source])=>[key,carrier(scene,...source)])
    for(let i=0;i<=frames;i++){
      pose(i)
      for(const [,piece] of pieces)piece.sample()
    }
    mixer.stopAllAction()
    mixer.uncacheRoot(scene)
    return {name,tracks:Object.fromEntries(pieces.map(([key,piece])=>[key,piece.finish()]))}
  })
  return {reference,mounts,takes}
}

const blast=await series('marine_death_blast',['Death','Death 01','Death 02'],{
  Chest:['SpinBody'],RescueShield:['Object02'],Pelvis:['Object11']
})
const eviscerate=await series('marine_death_eviscerate',['Death','Death 01'],{
  Chest:['Box01','BoneSpine02'],Pelvis:['Root','BoneWaist']
})
const landing=await landingData()
const json=JSON.stringify({source:'PLACEHOLDER_SC2',hz,frames,precision,blast,eviscerate,landing})+'\n'
if(process.argv.includes('--write')){
  await writeFile('assets/units/medic/01/Medic-01C-Death.json',json)
  console.log('Medic 01C ·',blast.takes.length,'blast /',eviscerate.takes.length,'sever ·',json.length,'bytes')
  for(const [name,row] of Object.entries(landing))console.log(name,'impact',row.impact,'s, settle',row.endPoseTime,'s')
}else process.stdout.write(json)
